import { setTimeout as esperar } from "node:timers/promises";
import { Logger } from "@nestjs/common";
import type { DataSource, EntityManager } from "typeorm";
import type { Carga, ConjuntoDatos, EntradaAuditoria, Inmueble, ParametrosModelo, Plan, Visita, ZonasGeoJSON } from "@cauce/contrato";
import type { ProgramadaGuardada } from "../almacen.js";
import type { Almacen, DatosConjunto, RegistroFicha, RegistroNotificacion, Version } from "../almacen.js";
import { AuditoriaEntidad, CargaEntidad, FichaEntidad, InmuebleGeoEntidad, NotificacionEntidad, ParametrosEntidad, PlanEntidad, ProgramadaEntidad, VigenteEntidad, VisitaEntidad, ZonaGeoEntidad } from "./entidades.js";
import { crearFuente, ESQUEMA_VALIDO } from "./fuente.js";
import type { FilaFicha, FilaZonaGeo, NuevaZonaGeo, NuevoInmuebleGeo } from "./postgres.tipos.js";

const PAUSA_ENTRE_INTENTOS_MS = 1000;
/** Errores que no se arreglan esperando: clave o usuario incorrectos, base inexistente o URL mal escrita. */
const SIN_REINTENTO = new Set(["28P01", "28000", "3D000", "ERR_INVALID_URL"]);
/** Candado para que dos procesos que arrancan a la vez no corran las migraciones al mismo tiempo. */
const CANDADO_MIGRACIONES = 20261209;
/** Filas por INSERT al guardar geometrías: lejos del límite de parámetros de Postgres. */
const POR_LOTE = 1000;

/**
 * Código del error (de Postgres o de red). Es lo único del error que se deja salir al conectar: el mensaje o el
 * objeto podrían traer la URL de conexión.
 */
function codigoDe(error: unknown): string {
  const codigo = (error as { code?: unknown } | null)?.code;
  return typeof codigo === "string" && /^[A-Z0-9_]{1,40}$/.test(codigo) ? codigo : "sin código";
}

/** Almacén en Postgres con PostGIS, con TypeORM: lo que se guarda sobrevive a un reinicio. */
export class AlmacenPostgres implements Almacen {
  private readonly log = new Logger("AlmacenPostgres");
  private fuente: DataSource | null = null;
  private cerrado = false;
  /** Datos de la versión vigente de cada conjunto ya leídos de la base (las versiones no cambian). */
  private readonly vigentes = new Map<ConjuntoDatos, { id_carga: string; datos: unknown }>();

  /**
   * @param url URL de conexión. Nunca se escribe en logs ni en mensajes de error.
   * @param esquema Esquema donde viven las tablas (se crea si no existe). Los tests usan uno propio para no chocar.
   * @param esperaConexionMs Cuánto se insiste en conectar al iniciar: en el compose la base puede tardar unos segundos.
   */
  constructor(
    private readonly url: string,
    private readonly esquema = "public",
    private readonly esperaConexionMs = 30_000,
  ) {
    if (!ESQUEMA_VALIDO.test(esquema)) throw new Error("Nombre de esquema no válido: solo minúsculas, números y guion bajo");
  }

  /** Espera a que la base responda y corre las migraciones pendientes. Hay que llamarlo antes de usar el almacén. */
  async iniciar(): Promise<void> {
    // TypeORM fija el esquema de trabajo (current_schema) al conectarse: si el esquema todavía no existe, se queda con
    // public. Por eso se crea antes, con una conexión aparte, y después se abre la definitiva.
    if (this.esquema !== "public") {
      const previa = await this.conectar();
      try {
        // El nombre ya se validó en el constructor: solo minúsculas, números y guion bajo.
        await previa.query(`CREATE SCHEMA IF NOT EXISTS ${this.esquema}`);
      } finally {
        await previa.destroy();
      }
    }
    const fuente = await this.conectar();
    this.fuente = fuente;
    try {
      await this.migrar(fuente);
    } catch (error) {
      await this.cerrar();
      throw error;
    }
  }

  /** Cierra las conexiones. Se llama al apagar la aplicación. */
  async cerrar(): Promise<void> {
    if (this.cerrado) return;
    this.cerrado = true;
    if (this.fuente?.isInitialized) await this.fuente.destroy();
  }

  /** Esquema de la base frente a las entidades: las consultas que faltarían para que coincidan (vacío si coinciden). */
  async diferenciasDeEsquema(): Promise<string[]> {
    const sql = await this.conexion().driver.createSchemaBuilder().log();
    return sql.upQueries.map((q) => q.query);
  }

  async guardarVersion(version: Version): Promise<void> {
    const { carga, conjunto, datos } = version;
    // La carga y sus geometrías entran juntas o no entra ninguna.
    await this.conexion().transaction(async (manager) => {
      await manager.insert(CargaEntidad, {
        id_carga: carga.id_carga,
        conjunto,
        estado: carga.estado,
        fecha: new Date(carga.fecha),
        usuario: carga.usuario,
        carga,
        datos: datos as object | null,
      });
      if (datos === null) return;
      if (conjunto === "inmuebles") await this.guardarPuntos(manager, carga.id_carga, datos as Inmueble[]);
      if (conjunto === "zonas") await this.guardarZonas(manager, carga.id_carga, datos as ZonasGeoJSON);
      // Una versión lista queda en uso de una vez, en la misma transacción.
      if (carga.estado === "lista") await manager.upsert(VigenteEntidad, { conjunto, id_carga: carga.id_carga, desde: new Date(carga.fecha) }, ["conjunto"]);
    });
  }

  async cargas(): Promise<Carga[]> {
    const filas = await this.conexion().getRepository(CargaEntidad).find({ select: { carga: true }, order: { orden: "ASC" } });
    return filas.map((fila) => fila.carga);
  }

  async version(id_carga: string): Promise<Version | null> {
    const fila = await this.conexion().getRepository(CargaEntidad).findOne({ select: { conjunto: true, carga: true, datos: true }, where: { id_carga } });
    return fila ? ({ conjunto: fila.conjunto, carga: fila.carga, datos: fila.datos } as Version) : null;
  }

  async vigente<C extends ConjuntoDatos>(conjunto: C): Promise<{ carga: Carga; datos: DatosConjunto[C] } | null> {
    const cargas = this.conexion().getRepository(CargaEntidad);
    // Primero solo cuál es la vigente (consulta liviana); sus datos, que no cambian nunca, se leen una vez y se
    // reutilizan: así cada petición no vuelve a traer y a interpretar todo el JSON del conjunto.
    const enUso = await this.conexion().getRepository(VigenteEntidad).findOne({ select: { id_carga: true }, where: { conjunto } });
    if (!enUso) return null;
    const fila = await cargas.findOne({ select: { id_carga: true, carga: true }, where: { id_carga: enUso.id_carga } });
    if (!fila) return null;
    const enMemoria = this.vigentes.get(conjunto);
    if (enMemoria?.id_carga === fila.id_carga) return { carga: fila.carga, datos: enMemoria.datos as DatosConjunto[C] };
    const leida = await cargas.findOne({ select: { datos: true }, where: { id_carga: fila.id_carga } });
    if (leida?.datos === undefined || leida.datos === null) return null;
    this.vigentes.set(conjunto, { id_carga: fila.id_carga, datos: leida.datos });
    return { carga: fila.carga, datos: leida.datos as DatosConjunto[C] };
  }

  async idsVigentes(): Promise<Partial<Record<ConjuntoDatos, string>>> {
    const filas = await this.conexion().getRepository(VigenteEntidad).find({ select: { conjunto: true, id_carga: true } });
    return Object.fromEntries(filas.map((f) => [f.conjunto, f.id_carga]));
  }

  async usarVersion(conjunto: ConjuntoDatos, id_carga: string): Promise<void> {
    await this.conexion().getRepository(VigenteEntidad).upsert({ conjunto, id_carga, desde: new Date() }, ["conjunto"]);
  }

  totalCargas(): Promise<number> {
    return this.conexion().getRepository(CargaEntidad).count();
  }

  async parametros(): Promise<ParametrosModelo | null> {
    const fila = await this.conexion().getRepository(ParametrosEntidad).findOneBy({ id: true });
    return fila?.parametros ?? null;
  }

  async guardarParametros(parametros: ParametrosModelo): Promise<void> {
    await this.conexion().getRepository(ParametrosEntidad).upsert({ id: true, parametros, actualizado: new Date() }, ["id"]);
  }

  async guardarPlan(plan: Plan): Promise<void> {
    await this.conexion().getRepository(PlanEntidad).insert({
      id_plan: plan.id_plan,
      id_carga: plan.id_carga,
      estado: plan.estado,
      fecha: new Date(plan.fecha),
      autor: plan.autor,
      aprobado_por: plan.aprobado_por,
      plan,
    });
  }

  async actualizarPlan(plan: Plan): Promise<void> {
    const r = await this.conexion().getRepository(PlanEntidad).update({ id_plan: plan.id_plan }, { estado: plan.estado, aprobado_por: plan.aprobado_por, plan });
    if (!r.affected) throw new Error(`No existe el plan ${plan.id_plan}`);
  }

  async planes(): Promise<Plan[]> {
    const filas = await this.conexion().getRepository(PlanEntidad).find({ select: { plan: true }, order: { orden: "ASC" } });
    return filas.map((fila) => fila.plan);
  }

  async plan(id_plan: string): Promise<Plan | null> {
    const fila = await this.conexion().getRepository(PlanEntidad).findOne({ select: { plan: true }, where: { id_plan } });
    return fila?.plan ?? null;
  }

  async registrarAuditoria(entrada: EntradaAuditoria): Promise<void> {
    await this.conexion().getRepository(AuditoriaEntidad).insert({ ...entrada, fecha: new Date(entrada.fecha) });
  }

  async auditoria(): Promise<EntradaAuditoria[]> {
    const filas = await this.conexion().getRepository(AuditoriaEntidad).find({ order: { id: "DESC" } });
    return filas.map(({ fecha, usuario, accion, detalle }) => ({ fecha: fecha.toISOString(), usuario, accion, detalle }));
  }

  async guardarNotificaciones(registros: RegistroNotificacion[]): Promise<void> {
    if (!registros.length) return;
    // Un solo INSERT: entran todas o ninguna.
    await this.conexion().getRepository(NotificacionEntidad).insert(
      registros.map(({ notificacion: n, descarte }) => ({
        id_notificacion: n.id_notificacion,
        id_zona: n.id_zona,
        id_alerta: n.id_alerta ?? null,
        estado: n.estado,
        descartada: descarte !== null,
        notificacion: n,
        descarte,
      })),
    );
  }

  async actualizarNotificacion({ notificacion: n, descarte }: RegistroNotificacion): Promise<void> {
    const r = await this.conexion()
      .getRepository(NotificacionEntidad)
      .update({ id_notificacion: n.id_notificacion }, { estado: n.estado, descartada: descarte !== null, notificacion: n, descarte });
    if (!r.affected) throw new Error(`No existe la notificación ${n.id_notificacion}`);
  }

  async notificaciones(): Promise<RegistroNotificacion[]> {
    const filas = await this.conexion().getRepository(NotificacionEntidad).find({ select: { notificacion: true, descarte: true }, order: { orden: "ASC" } });
    return filas.map(({ notificacion, descarte }) => ({ notificacion, descarte }));
  }

  async guardarFicha(ficha: RegistroFicha): Promise<void> {
    await this.conexion().getRepository(FichaEntidad).insert({ ...ficha, fecha: new Date(ficha.fecha) });
  }

  async fichaPorCodigo(codigo: string): Promise<RegistroFicha | null> {
    return registroFicha(await this.conexion().getRepository(FichaEntidad).findOneBy({ codigo }));
  }

  async fichaPorInmueble(id_inmueble: string): Promise<RegistroFicha | null> {
    return registroFicha(await this.conexion().getRepository(FichaEntidad).findOneBy({ id_inmueble }));
  }

  async guardarVisita(visita: Visita): Promise<void> {
    await this.conexion().getRepository(VisitaEntidad).insert({ ...visita, fecha: new Date(visita.fecha) });
  }

  async visitas(): Promise<Visita[]> {
    const filas = await this.conexion().getRepository(VisitaEntidad).find({ order: { orden: "ASC" } });
    return filas.map(({ id_visita, id_inmueble, funcionario, fecha, estado_estructural, observaciones }) => ({ id_visita, id_inmueble, funcionario, fecha: fecha.toISOString(), estado_estructural, observaciones }));
  }

  async guardarProgramada(p: ProgramadaGuardada): Promise<void> {
    await this.conexion().getRepository(ProgramadaEntidad).insert({ ...p, creada: new Date(p.creada) });
  }

  async programadas(): Promise<ProgramadaGuardada[]> {
    const filas = await this.conexion().getRepository(ProgramadaEntidad).find({ order: { creada: "ASC" } });
    return filas.map(({ creada, ...resto }) => ({ ...resto, creada: creada.toISOString() }));
  }

  async quitarProgramada(id_programada: string): Promise<void> {
    await this.conexion().getRepository(ProgramadaEntidad).delete({ id_programada });
  }

  /** Un punto por inmueble, en EPSG:4326 (TypeORM lo escribe con ST_GeomFromGeoJSON). */
  private async guardarPuntos(manager: EntityManager, id_carga: string, inmuebles: Inmueble[]): Promise<void> {
    const filas: NuevoInmuebleGeo[] = inmuebles
      .filter((i) => Number.isFinite(i.latitud) && Number.isFinite(i.longitud))
      .map((i) => ({ id_carga, id_inmueble: i.id_inmueble, id_zona: i.id_zona, geom: { type: "Point", coordinates: [i.longitud, i.latitud] } }));
    for (let i = 0; i < filas.length; i += POR_LOTE) await manager.insert(InmuebleGeoEntidad, filas.slice(i, i + POR_LOTE));
  }

  /** Una geometría por elemento de zona: polígonos alta y media y el cauce. */
  private async guardarZonas(manager: EntityManager, id_carga: string, zonas: ZonasGeoJSON): Promise<void> {
    const filas: NuevaZonaGeo[] = zonas.features
      .filter((f) => typeof f.geometry === "object" && f.geometry !== null)
      .map((f) => ({
        id_carga,
        id_zona: f.properties.id_zona,
        elemento: f.properties.elemento,
        nivel_amenaza: f.properties.nivel_amenaza,
        geom: f.geometry as FilaZonaGeo["geom"],
      }));
    for (let i = 0; i < filas.length; i += POR_LOTE) await manager.insert(ZonaGeoEntidad, filas.slice(i, i + POR_LOTE));
  }

  private conexion(): DataSource {
    if (!this.fuente?.isInitialized) throw new Error("El almacén en Postgres no está iniciado");
    return this.fuente;
  }

  /** Insiste hasta que la base acepte conexiones o se acabe la espera. Cada intento usa una conexión nueva. */
  private async conectar(): Promise<DataSource> {
    const limite = Date.now() + this.esperaConexionMs;
    for (let intento = 1; ; intento++) {
      const fuente = crearFuente(this.url, this.esquema);
      try {
        return await fuente.initialize();
      } catch (error) {
        if (fuente.isInitialized) await fuente.destroy().catch(() => undefined);
        const codigo = codigoDe(error);
        if (SIN_REINTENTO.has(codigo) || Date.now() + PAUSA_ENTRE_INTENTOS_MS > limite) {
          throw new Error(`No se pudo conectar a la base de datos (${codigo})`);
        }
        if (intento === 1) this.log.warn(`La base de datos todavía no responde (${codigo}); se sigue intentando`);
        await esperar(PAUSA_ENTRE_INTENTOS_MS);
      }
    }
  }

  /** Corre las migraciones pendientes, con un candado para un solo proceso a la vez. */
  private async migrar(fuente: DataSource): Promise<void> {
    const sesion = fuente.createQueryRunner();
    await sesion.connect();
    try {
      await sesion.query("SELECT pg_advisory_lock($1)", [CANDADO_MIGRACIONES]);
      const corridas = await fuente.runMigrations({ transaction: "all" });
      if (corridas.length) this.log.log(`Migraciones aplicadas: ${corridas.map((m) => m.name).join(", ")}`);
    } finally {
      await sesion.query("SELECT pg_advisory_unlock($1)", [CANDADO_MIGRACIONES]).catch(() => undefined);
      await sesion.release();
    }
  }
}

/** Fila de la tabla fichas → registro del almacén. */
function registroFicha(fila: FilaFicha | null): RegistroFicha | null {
  return fila ? { codigo: fila.codigo, id_inmueble: fila.id_inmueble, creada_por: fila.creada_por, fecha: fila.fecha.toISOString() } : null;
}
