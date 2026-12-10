// Contrato del almacén: las mismas aserciones contra memoria (siempre) y contra Postgres (solo si hay una base de
// prueba en DATABASE_URL_PRUEBA). Cada test de Postgres usa un esquema propio, que se borra al terminar.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Carga, ConjuntoDatos, CostoReferencia, EntradaAuditoria, EstadoCarga, Inmueble, ParametrosModelo, Plan, ZonasGeoJSON } from "@cauce/contrato";
import type { Almacen, RegistroFicha, RegistroNotificacion, Version } from "../src/database/almacen.js";
import { AlmacenMemoria } from "../src/database/almacen.memoria.js";
import { AlmacenPostgres } from "../src/database/postgres/almacen.postgres.js";
import { leerCsv, limpiarInmuebles, limpiarZonas } from "../src/cleaning/referencia.js";

const URL_PRUEBA = process.env.DATABASE_URL_PRUEBA;
const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");

function carga(id_carga: string, conjunto: ConjuntoDatos, estado: EstadoCarga = "lista", registros = 0): Carga {
  return {
    id_carga,
    fecha: "2026-12-09T15:00:00.000Z",
    usuario: "datos",
    conjunto,
    estado,
    registros,
    inmuebles: 0,
    hogares: 0,
    reporte: { archivo: `${conjunto}.csv`, filas_leidas: registros, filas_validas: registros, hallazgos: [] },
  };
}

const costos = (costo: number): CostoReferencia[] => [{ intervencion: "Muro de contención en ladera", unidad: "metro lineal", costo_referencia_cop: costo }];

const versionCostos = (id: string, costo: number): Version => ({ conjunto: "costos", carga: carga(id, "costos", "lista", 1), datos: costos(costo) });
const versionConErrores = (id: string, conjunto: ConjuntoDatos): Version => ({ conjunto, carga: carga(id, conjunto, "con_errores"), datos: null }) as Version;

const PARAMETROS: ParametrosModelo = { pesos: { wf: 0.6, ws: 0.4 }, cortes: { medio: 25, alto: 40, critico: 55 } };

function plan(id_plan: string): Plan {
  return {
    id_plan,
    id_carga: "carga-002",
    fecha: "2026-12-09T16:00:00.000Z",
    autor: "Planeación (demo)",
    estado: "borrador",
    aprobado_por: null,
    parametros: { presupuesto_cop: 1_000_000, modelo: PARAMETROS, efectos: { reubicar: { E: 0 }, mitigar_obra: { factorA: 0.5 }, mitigar_mejoramiento: { factorVf: 0.5 }, vigilar: { factorVf: 0.8 }, comunicar: { factorVs: 0.8 } } },
    zonas: [],
    meta: { criticos_antes: 3, criticos_despues: 1, inmuebles_bajan: 2, personas_bajan: 9, vulnerables_bajan: { menores_5: 1, adultos_mayores: 1, personas_discapacidad: 0 }, costo_total_cop: 900_000, zonas_atendidas: 1 },
  };
}

const entrada = (detalle: string, fecha = "2026-12-09T16:00:00.000Z"): EntradaAuditoria => ({ fecha, usuario: "Planeación (demo)", accion: "plan_guardado", detalle });

function aviso(id_notificacion: string, id_alerta: string | null = null): RegistroNotificacion {
  return {
    notificacion: {
      id_notificacion,
      tipo: "alerta_zona",
      canal: "sms",
      id_zona: "ZI-01",
      id_hogar: null,
      destino_enmascarado: "Toda la zona",
      mensaje: "Lluvia fuerte en San Isidro",
      estado: "borrador",
      fecha: "2026-09-16T13:00:00",
      origen: id_alerta ? "alerta_lluvia" : "manual",
      id_alerta,
      aprobada_por: null,
      fecha_aprobacion: null,
      fuente_texto: "plantilla",
    },
    descarte: null,
  };
}

/** Las aserciones que debe cumplir cualquier almacén. `abrir` entrega uno vacío para cada test. */
function contratoDeAlmacen(abrir: () => Promise<Almacen>): void {
  let almacen: Almacen;
  beforeEach(async () => {
    almacen = await abrir();
  });

  it("empieza vacío", async () => {
    expect(await almacen.cargas()).toEqual([]);
    expect(await almacen.totalCargas()).toBe(0);
    expect(await almacen.vigente("inmuebles")).toBeNull();
    expect(await almacen.parametros()).toBeNull();
  });

  it("lista las cargas de la más antigua a la más reciente y las cuenta", async () => {
    // Los ids van desordenados a propósito: el orden es el de llegada, no el alfabético.
    const versiones = [versionCostos("carga-003", 1), versionConErrores("carga-001", "hogares"), versionCostos("carga-002", 2)];
    for (const v of versiones) await almacen.guardarVersion(v);
    expect(await almacen.cargas()).toEqual(versiones.map((v) => v.carga));
    expect(await almacen.totalCargas()).toBe(3);
  });

  it("entrega una versión por su id, con sus datos, y null si no existe", async () => {
    const lista = versionCostos("carga-001", 3_200_000);
    const mala = versionConErrores("carga-002", "eventos");
    await almacen.guardarVersion(lista);
    await almacen.guardarVersion(mala);
    expect(await almacen.version("carga-001")).toEqual(lista);
    expect(await almacen.version("carga-002")).toEqual(mala);
    expect(await almacen.version("carga-999")).toBeNull();
  });

  it("la vigente es la última carga lista del conjunto e ignora las que quedaron con errores", async () => {
    await almacen.guardarVersion(versionCostos("carga-001", 1));
    await almacen.guardarVersion(versionCostos("carga-002", 2));
    await almacen.guardarVersion(versionConErrores("carga-003", "costos"));
    await almacen.guardarVersion(versionConErrores("carga-004", "hogares"));

    const vigente = await almacen.vigente("costos");
    expect(vigente?.carga.id_carga).toBe("carga-002");
    expect(vigente?.datos).toEqual(costos(2));
    // Un conjunto que solo tiene cargas con errores, o ninguna, no tiene versión vigente.
    expect(await almacen.vigente("hogares")).toBeNull();
    expect(await almacen.vigente("zonas")).toBeNull();
  });

  it("usar una versión anterior la deja vigente hasta que llegue otra lista", async () => {
    await almacen.guardarVersion(versionCostos("carga-001", 1));
    await almacen.guardarVersion(versionCostos("carga-002", 2));
    expect(await almacen.idsVigentes()).toEqual({ costos: "carga-002" });

    await almacen.usarVersion("costos", "carga-001");
    expect((await almacen.vigente("costos"))?.datos).toEqual(costos(1));
    expect(await almacen.idsVigentes()).toEqual({ costos: "carga-001" });

    // Una carga con errores no la mueve; una lista nueva, sí.
    await almacen.guardarVersion(versionConErrores("carga-003", "costos"));
    expect((await almacen.vigente("costos"))?.carga.id_carga).toBe("carga-001");
    await almacen.guardarVersion(versionCostos("carga-004", 4));
    expect((await almacen.vigente("costos"))?.carga.id_carga).toBe("carga-004");
  });

  it("guardar una versión nueva no cambia las anteriores", async () => {
    const primera = versionCostos("carga-001", 1);
    await almacen.guardarVersion(primera);
    await almacen.guardarVersion(versionCostos("carga-002", 2));
    expect(await almacen.version("carga-001")).toEqual(primera);
  });

  it("guarda los parámetros del modelo y entrega los últimos", async () => {
    await almacen.guardarParametros(PARAMETROS);
    expect(await almacen.parametros()).toEqual(PARAMETROS);
    const otros: ParametrosModelo = { pesos: { wf: 0.3, ws: 0.7 }, cortes: { medio: 20, alto: 35, critico: 50 } };
    await almacen.guardarParametros(otros);
    expect(await almacen.parametros()).toEqual(otros);
  });

  it("guarda planes, los lista en orden, los actualiza y no acepta un id repetido", async () => {
    expect(await almacen.planes()).toEqual([]);
    await almacen.guardarPlan(plan("plan-002"));
    await almacen.guardarPlan(plan("plan-001"));
    expect((await almacen.planes()).map((p) => p.id_plan)).toEqual(["plan-002", "plan-001"]);
    expect(await almacen.plan("plan-001")).toEqual(plan("plan-001"));
    expect(await almacen.plan("plan-999")).toBeNull();
    await expect(almacen.guardarPlan(plan("plan-001"))).rejects.toThrow();

    const aprobado: Plan = { ...plan("plan-001"), estado: "aprobado", aprobado_por: "Otra persona" };
    await almacen.actualizarPlan(aprobado);
    expect(await almacen.plan("plan-001")).toEqual(aprobado);
    expect(await almacen.plan("plan-002")).toEqual(plan("plan-002"));
    await expect(almacen.actualizarPlan(plan("plan-999"))).rejects.toThrow();
  });

  it("registra la auditoría y la entrega de la más reciente a la más antigua", async () => {
    expect(await almacen.auditoria()).toEqual([]);
    await almacen.registrarAuditoria(entrada("primera"));
    await almacen.registrarAuditoria({ ...entrada("segunda", "2026-12-09T16:05:00.000Z"), accion: "plan_aprobado", usuario: "Otra persona" });
    expect(await almacen.auditoria()).toEqual([
      { fecha: "2026-12-09T16:05:00.000Z", usuario: "Otra persona", accion: "plan_aprobado", detalle: "segunda" },
      entrada("primera"),
    ]);
  });

  it("guarda notificaciones en orden, las actualiza y no deja nada a medias si una ya existe", async () => {
    expect(await almacen.notificaciones()).toEqual([]);
    await almacen.guardarNotificaciones([aviso("NOT-00002", "ALR-1"), aviso("NOT-00001")]);
    expect((await almacen.notificaciones()).map((r) => r.notificacion.id_notificacion)).toEqual(["NOT-00002", "NOT-00001"]);
    await expect(almacen.guardarNotificaciones([aviso("NOT-00003"), aviso("NOT-00001")])).rejects.toThrow();
    expect(await almacen.notificaciones()).toHaveLength(2);

    const aprobada: RegistroNotificacion = { ...aviso("NOT-00001"), notificacion: { ...aviso("NOT-00001").notificacion, estado: "simulada", aprobada_por: "Planeación (demo)", fecha_aprobacion: "2026-12-09T17:00:00.000Z" } };
    await almacen.actualizarNotificacion(aprobada);
    const descartada: RegistroNotificacion = { ...aviso("NOT-00002", "ALR-1"), descarte: { por: "Planeación (demo)", fecha: "2026-12-09T17:05:00.000Z" } };
    await almacen.actualizarNotificacion(descartada);
    expect(await almacen.notificaciones()).toEqual([descartada, aprobada]);
    await expect(almacen.actualizarNotificacion(aviso("NOT-09999"))).rejects.toThrow();
  });

  it("guarda un código de ficha por vivienda y lo encuentra por código o por vivienda", async () => {
    const ficha: RegistroFicha = { codigo: "k3v9x2mq7a", id_inmueble: "INM-00001", creada_por: "Campo (demo)", fecha: "2026-12-09T18:00:00.000Z" };
    expect(await almacen.fichaPorCodigo(ficha.codigo)).toBeNull();
    await almacen.guardarFicha(ficha);
    expect(await almacen.fichaPorCodigo(ficha.codigo)).toEqual(ficha);
    expect(await almacen.fichaPorInmueble("INM-00001")).toEqual(ficha);
    expect(await almacen.fichaPorInmueble("INM-00002")).toBeNull();
    // Ni otro código para la misma vivienda ni el mismo código para otra.
    await expect(almacen.guardarFicha({ ...ficha, codigo: "otro000000" })).rejects.toThrow();
    await expect(almacen.guardarFicha({ ...ficha, id_inmueble: "INM-00002" })).rejects.toThrow();
  });

  it("guarda las visitas en orden y no acepta un id repetido", async () => {
    const visita = (id_visita: string, estado_estructural: "Bueno" | "Regular" | "Malo" | null) => ({ id_visita, id_inmueble: "INM-00002", funcionario: "Campo (demo)", fecha: "2026-12-09T18:00:00.000Z", estado_estructural, observaciones: "Grieta en el muro de la cocina" });
    expect(await almacen.visitas()).toEqual([]);
    await almacen.guardarVisita(visita("VIS-00002", "Malo"));
    await almacen.guardarVisita(visita("VIS-00001", null));
    expect(await almacen.visitas()).toEqual([visita("VIS-00002", "Malo"), visita("VIS-00001", null)]);
    await expect(almacen.guardarVisita(visita("VIS-00001", "Bueno"))).rejects.toThrow();
  });
}

describe("AlmacenMemoria", () => {
  contratoDeAlmacen(async () => new AlmacenMemoria());
});

describe("AlmacenPostgres sin base", () => {
  it("si no logra conectar, el error no trae la URL ni la clave", async () => {
    // Puerto 1 de este equipo: nadie escucha ahí. Sin espera, para que el test no tarde.
    const almacen = new AlmacenPostgres("postgres://usuario_oculto:clave-oculta@127.0.0.1:1/base_oculta", "public", 0);
    const error: unknown = await almacen.iniciar().then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(Error);
    const visible = `${(error as Error).message} ${JSON.stringify(error, Object.getOwnPropertyNames(error))}`;
    expect(visible).toContain("No se pudo conectar a la base de datos");
    for (const secreto of ["clave-oculta", "usuario_oculto", "base_oculta", "postgres://"]) expect(visible).not.toContain(secreto);
  }, 15_000);

  it("rechaza un nombre de esquema que no sea un identificador simple", () => {
    expect(() => new AlmacenPostgres("postgres://x@127.0.0.1:1/x", 'publico"; DROP TABLE cargas; --')).toThrow("Nombre de esquema no válido");
  });
});

describe.skipIf(!URL_PRUEBA)("AlmacenPostgres", () => {
  const url = URL_PRUEBA!;
  let esquema: string;
  let abiertos: AlmacenPostgres[];

  /** Un almacén sobre el esquema del test. Abrir dos veces el mismo esquema es como reiniciar la API. */
  const abrir = async (): Promise<AlmacenPostgres> => {
    const almacen = new AlmacenPostgres(url, esquema);
    abiertos.push(almacen);
    await almacen.iniciar();
    return almacen;
  };

  /** Consulta directa al esquema del test, para mirar lo que el almacén no expone. */
  const consultar = async <F extends pg.QueryResultRow>(sql: string, valores: unknown[] = []): Promise<F[]> => {
    const cliente = new pg.Client({ connectionString: url, options: `-c search_path=${esquema},public` });
    await cliente.connect();
    try {
      return (await cliente.query<F>(sql, valores)).rows;
    } finally {
      await cliente.end();
    }
  };

  beforeEach(() => {
    esquema = `prueba_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
    abiertos = [];
  });
  afterEach(async () => {
    for (const almacen of abiertos) await almacen.cerrar();
    await consultar(`DROP SCHEMA IF EXISTS ${esquema} CASCADE`);
  });

  contratoDeAlmacen(abrir);

  it("lo guardado sigue ahí al abrir otra instancia", async () => {
    const primera = await abrir();
    const version = versionCostos("carga-001", 3_200_000);
    await primera.guardarVersion(version);
    await primera.guardarVersion(versionConErrores("carga-002", "costos"));
    await primera.guardarParametros(PARAMETROS);
    await primera.cerrar();

    // Iniciar de nuevo sobre un esquema que ya existe no falla ni borra nada.
    const segunda = await abrir();
    expect(await segunda.totalCargas()).toBe(2);
    expect((await segunda.cargas()).map((c) => c.id_carga)).toEqual(["carga-001", "carga-002"]);
    expect(await segunda.version("carga-001")).toEqual(version);
    expect(await segunda.vigente("costos")).toEqual({ carga: version.carga, datos: version.datos });
    expect(await segunda.parametros()).toEqual(PARAMETROS);
  });

  it("las migraciones dejan la base igual a las entidades de TypeORM, y quedan registradas", async () => {
    const almacen = await abrir();
    // Si alguien cambia entidades.ts sin escribir la migración, aquí aparecen las consultas que faltan.
    expect(await almacen.diferenciasDeEsquema()).toEqual([]);
    const corridas = [{ name: "Inicial1765317600000" }, { name: "PlanesAuditoria1765321200000" }, { name: "Notificaciones1765324800000" }, { name: "FichasVisitas1765328400000" }, { name: "Vigentes1765332000000" }];
    expect(await consultar<{ name: string }>("SELECT name FROM migraciones ORDER BY id")).toEqual(corridas);
    // Abrirla otra vez no vuelve a correr nada.
    await abrir();
    expect(await consultar("SELECT name FROM migraciones")).toHaveLength(corridas.length);
  });

  it("la versión elegida sigue en uso al abrir otra instancia", async () => {
    const primera = await abrir();
    await primera.guardarVersion(versionCostos("carga-001", 1));
    await primera.guardarVersion(versionCostos("carga-002", 2));
    await primera.usarVersion("costos", "carga-001");
    await primera.cerrar();
    expect((await (await abrir()).vigente("costos"))?.carga.id_carga).toBe("carga-001");
  });

  it("al migrar una base que ya tenía cargas, cada conjunto queda con su última versión lista", async () => {
    const almacen = await abrir();
    await almacen.guardarVersion(versionCostos("carga-001", 1));
    await almacen.guardarVersion(versionCostos("carga-002", 2));
    await almacen.guardarVersion(versionConErrores("carga-003", "costos"));
    await almacen.guardarVersion(versionConErrores("carga-004", "hogares"));
    await almacen.cerrar();
    // Como estaba la base antes de esta migración.
    await consultar(`DROP TABLE vigentes; DELETE FROM migraciones WHERE name = 'Vigentes1765332000000'`);

    const migrada = await abrir();
    expect(await migrada.idsVigentes()).toEqual({ costos: "carga-002" });
  });

  it("no acepta dos cargas con el mismo id y no deja nada a medias", async () => {
    const almacen = await abrir();
    const inmueble = { id_inmueble: "INM-00001", id_zona: "ZI-01", latitud: 10.96, longitud: -74.78 } as Inmueble;
    await almacen.guardarVersion({ conjunto: "inmuebles", carga: carga("carga-001", "inmuebles", "lista", 1), datos: [inmueble] });
    await expect(almacen.guardarVersion({ conjunto: "inmuebles", carga: carga("carga-001", "inmuebles", "lista", 2), datos: [inmueble, { ...inmueble, id_inmueble: "INM-00002" }] })).rejects.toThrow();

    expect(await almacen.totalCargas()).toBe(1);
    expect((await almacen.vigente("inmuebles"))?.datos).toHaveLength(1);
    expect(await consultar("SELECT id_inmueble FROM inmuebles_geo")).toEqual([{ id_inmueble: "INM-00001" }]);
  });

  describe("geometrías en PostGIS", () => {
    const zonas: ZonasGeoJSON = limpiarZonas(readFileSync(join(SAMPLE, "zonas_amenaza.geojson"), "utf8")).datos;
    const inmuebles: Inmueble[] = limpiarInmuebles(leerCsv(readFileSync(join(SAMPLE, "inmuebles.csv"), "utf8")), zonas).inmuebles;

    it("materializa un punto por inmueble y una geometría por elemento de zona, válidas y en EPSG:4326", async () => {
      const almacen = await abrir();
      await almacen.guardarVersion({ conjunto: "zonas", carga: carga("carga-001", "zonas", "lista", zonas.features.length), datos: zonas });
      await almacen.guardarVersion({ conjunto: "inmuebles", carga: carga("carga-002", "inmuebles", "lista", inmuebles.length), datos: inmuebles });
      // Una carga con errores no trae datos: no deja geometrías.
      await almacen.guardarVersion(versionConErrores("carga-003", "inmuebles"));

      const [puntos] = await consultar<{ total: number; validos: number; srid: number; cargas: string[] }>(
        "SELECT count(*)::int AS total, count(*) FILTER (WHERE ST_IsValid(geom) AND GeometryType(geom) = 'POINT')::int AS validos, max(ST_SRID(geom)) AS srid, array_agg(DISTINCT id_carga) AS cargas FROM inmuebles_geo",
      );
      expect(puntos).toEqual({ total: inmuebles.length, validos: inmuebles.length, srid: 4326, cargas: ["carga-002"] });

      const elementos = await consultar<{ elemento: string; nivel_amenaza: string | null; tipo: string; total: number; validos: number; srid: number }>(
        "SELECT elemento, nivel_amenaza, GeometryType(geom) AS tipo, count(*)::int AS total, count(*) FILTER (WHERE ST_IsValid(geom))::int AS validos, max(ST_SRID(geom)) AS srid FROM zonas_geo GROUP BY 1, 2, 3 ORDER BY 1, 2",
      );
      const cuantos = (elemento: string, nivel: string | null) => zonas.features.filter((f) => f.properties.elemento === elemento && f.properties.nivel_amenaza === nivel).length;
      expect(elementos).toEqual([
        { elemento: "cauce", nivel_amenaza: null, tipo: "LINESTRING", total: cuantos("cauce", null), validos: cuantos("cauce", null), srid: 4326 },
        { elemento: "zona", nivel_amenaza: "alta", tipo: "POLYGON", total: cuantos("zona", "alta"), validos: cuantos("zona", "alta"), srid: 4326 },
        { elemento: "zona", nivel_amenaza: "media", tipo: "POLYGON", total: cuantos("zona", "media"), validos: cuantos("zona", "media"), srid: 4326 },
      ]);
    });

    it("responde una consulta espacial: los inmuebles de amenaza alta o media caen en el polígono medio de su zona", async () => {
      const almacen = await abrir();
      await almacen.guardarVersion({ conjunto: "zonas", carga: carga("carga-001", "zonas", "lista", zonas.features.length), datos: zonas });
      await almacen.guardarVersion({ conjunto: "inmuebles", carga: carga("carga-002", "inmuebles", "lista", inmuebles.length), datos: inmuebles });

      /** De esos inmuebles, cuántos quedan dentro del polígono medio de su zona y cuántos a menos de un metro. */
      const enZonaMedia = async (ids: string[]) => {
        const filas = await consultar<{ dentro: number; a_un_metro: number }>(
          `SELECT count(*) FILTER (WHERE ST_Contains(z.geom, i.geom))::int AS dentro,
                  count(*) FILTER (WHERE ST_DWithin(z.geom::geography, i.geom::geography, 1))::int AS a_un_metro
           FROM inmuebles_geo i
           JOIN zonas_geo z ON z.id_zona = i.id_zona AND z.elemento = 'zona' AND z.nivel_amenaza = 'media'
           WHERE i.id_inmueble = ANY($1)`,
          [ids],
        );
        return filas[0];
      };

      const ids = (expuesto: boolean) => inmuebles.filter((i) => (i.nivel_amenaza !== "baja") === expuesto).map((i) => i.id_inmueble);
      const expuestos = ids(true);
      expect(expuestos).toHaveLength(759);
      // En el sample, dos inmuebles de nivel medio quedan justo en el borde de su polígono (a menos de 30 cm por fuera).
      expect(await enZonaMedia(expuestos)).toEqual({ dentro: 757, a_un_metro: 759 });
      // Los de amenaza baja están en su zona, pero fuera del polígono medio.
      expect(await enZonaMedia(ids(false))).toEqual({ dentro: 0, a_un_metro: 0 });
    });
  });
});
