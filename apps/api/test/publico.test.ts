import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MINIMO_PUBLICABLE, NIVELES, PARAMETROS_POR_DEFECTO, protegerResumenZona, type Hogar, type Inmueble, type ResultadoInmueble, type ResumenZonaPublico, type ZonasGeoJSON } from "@cauce/contrato";
import { crearPrueba, datosInternos, type Prueba } from "./ayudas.js";
import { ModeloService } from "../src/model/modelo.service.js";

/** Rutas de funcionarios: ninguna responde sin sesión. */
const RUTAS_CON_SESION = ["/zonas", "/inmuebles", "/inmuebles/INM-00001", "/eventos", "/costos", "/modelo/parametros", "/resultados", "/resultados.csv", "/indicadores"];
const RUTAS_PUBLICAS = ["/publico/zonas", "/publico/zonas.geojson"];

let prueba: Prueba;
let inmuebles: Inmueble[];
let hogaresInternos: Hogar[];
let resultados: ResultadoInmueble[];

beforeAll(async () => {
  prueba = await crearPrueba();
  // Con las personas y los hogares de cada inmueble: por la API no salen, así que se toman de adentro.
  ({ inmuebles, hogares: hogaresInternos } = await datosInternos(prueba));
  resultados = (await prueba.como("planeacion").get("/api/v1/resultados").expect(200)).body;
});
afterAll(() => prueba.app.close());

describe("resumen público por zona", () => {
  let resumen: ResumenZonaPublico[];
  beforeAll(async () => {
    resumen = (await prueba.publico().get("/api/v1/publico/zonas").expect(200)).body;
  });

  it("sin sesión entrega una fila por zona con la forma del contrato", () => {
    expect(resumen).toHaveLength(14);
    expect(new Set(resumen.map((z) => z.id_zona)).size).toBe(14);
    for (const zona of resumen) {
      expect(Object.keys(zona).sort()).toEqual(["alerta_activa", "barrios", "id_zona", "inmuebles_por_nivel", "localidad", "nombre_zona", "personas_expuestas", "tipo_amenaza"]);
      expect(Object.keys(zona.inmuebles_por_nivel).sort()).toEqual([...NIVELES].sort());
      expect(zona.barrios.length).toBeGreaterThan(0);
    }
    // En la lluvia de septiembre del sample, 10 de las 12 zonas con umbral lo pasaron; las de incendio no tienen umbral.
    const conAlerta = resumen.filter((z) => z.alerta_activa).map((z) => z.id_zona).sort();
    expect(conAlerta).toEqual(["ZD-01", "ZD-03", "ZD-04", "ZI-01", "ZI-02", "ZI-03", "ZI-04", "ZI-05", "ZI-06", "ZI-07"]);
  });

  it("cuenta los inmuebles por nivel y las personas de cada zona, protegidos: sin conteos de 1 a 4 y personas a la decena", () => {
    const nivelDe = new Map(resultados.map((r) => [r.id_inmueble, r.nivel]));
    let ocultos = 0;
    for (const zona of resumen) {
      const deZona = inmuebles.filter((i) => i.id_zona === zona.id_zona);
      for (const n of NIVELES) {
        const exacto = deZona.filter((i) => nivelDe.get(i.id_inmueble) === n).length;
        if (exacto > 0 && exacto < MINIMO_PUBLICABLE) {
          expect(zona.inmuebles_por_nivel[n]).toBeNull();
          ocultos++;
        } else expect(zona.inmuebles_por_nivel[n]).toBe(exacto);
      }
      const personas = deZona.reduce((s, i) => s + i.num_personas, 0);
      expect(zona.personas_expuestas % 10).toBe(0);
      expect(Math.abs(zona.personas_expuestas - personas)).toBeLessThanOrEqual(5);
    }
    // Los totales de la ciudad cuadran con lo que se publica más lo oculto (entre 1 y 4 cada uno).
    const total = (nivel: (typeof NIVELES)[number]) => resumen.reduce((s, z) => s + (z.inmuebles_por_nivel[nivel] ?? 0), 0);
    const publicado = total("critico") + total("alto") + total("medio") + total("bajo");
    expect(publicado).toBeLessThanOrEqual(910);
    expect(publicado + ocultos * 4).toBeGreaterThanOrEqual(910);
  });

  it("protegerResumenZona oculta de 1 a 4 y deja el 0 y desde 5", () => {
    const base = { id_zona: "Z", nombre_zona: "Z", tipo_amenaza: "inundacion" as const, localidad: "", barrios: [], alerta_activa: false };
    const r = protegerResumenZona({ ...base, inmuebles_por_nivel: { critico: 0, alto: 1, medio: 4, bajo: 5 }, personas_expuestas: 497 });
    expect(r.inmuebles_por_nivel).toEqual({ critico: 0, alto: null, medio: null, bajo: 5 });
    expect(r.personas_expuestas).toBe(500);
    expect(protegerResumenZona({ ...base, inmuebles_por_nivel: { critico: 0, alto: 0, medio: 0, bajo: 0 }, personas_expuestas: 3 }).personas_expuestas).toBe(10);
  });

  it("sigue los parámetros que guarda planeación", async () => {
    await prueba.como("planeacion").put("/api/v1/modelo/parametros").send({ pesos: PARAMETROS_POR_DEFECTO.pesos, cortes: { medio: 10, alto: 20, critico: 30 } }).expect(200);
    const conOtrosCortes: ResumenZonaPublico[] = (await prueba.publico().get("/api/v1/publico/zonas").expect(200)).body;
    expect(conOtrosCortes.reduce((s, z) => s + (z.inmuebles_por_nivel.critico ?? 0), 0)).toBeGreaterThan(109);
    await prueba.como("planeacion").put("/api/v1/modelo/parametros").send(PARAMETROS_POR_DEFECTO).expect(200);
    expect((await prueba.publico().get("/api/v1/publico/zonas").expect(200)).body).toEqual(resumen);
  });
});

describe("zonas públicas en GeoJSON", () => {
  it("sin sesión entrega polígonos y cauces, nunca puntos", async () => {
    const zonas: ZonasGeoJSON = (await prueba.publico().get("/api/v1/publico/zonas.geojson").expect(200)).body;
    expect(zonas.type).toBe("FeatureCollection");
    expect(zonas.features).toHaveLength(35);
    expect(new Set(zonas.features.map((f) => f.geometry.type))).toEqual(new Set(["Polygon", "LineString"]));
    expect(zonas).toEqual((await prueba.como("campo").get("/api/v1/zonas").expect(200)).body);
  });

  it("también responde con sesión", async () => {
    for (const ruta of RUTAS_PUBLICAS) await prueba.como("campo").get(`/api/v1${ruta}`).expect(200);
  });
});

describe("privacidad (Ley 1581)", () => {
  let textos: string[];
  beforeAll(async () => {
    textos = [];
    for (const ruta of RUTAS_PUBLICAS) textos.push((await prueba.publico().get(`/api/v1${ruta}`).expect(200)).text);
  });

  it("las respuestas públicas no traen campos de inmuebles ni de hogares", () => {
    const campos = ["id_inmueble", "id_hogar", "telefono", "direccion", "latitud", "longitud", "codigo_predial", "avaluo", "sisben", "jefe_hogar", "tenencia", "hogares", "contribuciones", "puntaje"];
    for (const texto of textos) {
      for (const campo of campos) expect(texto).not.toContain(campo);
      expect(texto).not.toMatch(/INM-\d|HOG-\d/);
    }
  });

  it("no traen ninguna dirección, código predial ni teléfono del sample", async () => {
    const hogares = hogaresInternos;
    expect(hogares.length).toBeGreaterThan(0);
    for (const texto of textos) {
      for (const inmueble of inmuebles) {
        expect(texto).not.toContain(inmueble.direccion_aprox);
        if (inmueble.codigo_predial) expect(texto).not.toContain(inmueble.codigo_predial);
      }
      for (const hogar of hogares) expect(texto).not.toContain(hogar.telefono_enmascarado);
    }
  });

  it("no traen coordenadas de inmuebles", async () => {
    const zonas: ZonasGeoJSON = (await prueba.publico().get("/api/v1/publico/zonas.geojson").expect(200)).body;
    const vertices = new Set(
      zonas.features.flatMap((f) => (f.geometry.type === "Polygon" ? f.geometry.coordinates.flat() : f.geometry.coordinates)).map(([longitud, latitud]) => `${longitud},${latitud}`),
    );
    expect(vertices.size).toBeGreaterThan(0);
    expect(inmuebles.filter((i) => vertices.has(`${i.longitud},${i.latitud}`))).toEqual([]);
    // El resumen por zona no trae ninguna coordenada.
    for (const inmueble of inmuebles) {
      expect(textos[0]).not.toContain(String(inmueble.latitud));
      expect(textos[0]).not.toContain(String(inmueble.longitud));
    }
  });

  it("sin sesión las rutas de funcionarios responden 401 y no dejan salir datos", async () => {
    for (const ruta of RUTAS_CON_SESION) {
      const r = await prueba.publico().get(`/api/v1${ruta}`).expect(401);
      expect(r.body).toEqual({ error: "Hay que iniciar sesión" });
    }
    await prueba.publico().put("/api/v1/modelo/parametros").send(PARAMETROS_POR_DEFECTO).expect(401);
  });
});

describe("sin datos cargados", () => {
  let vacia: Prueba;
  beforeAll(async () => {
    vacia = await crearPrueba({ CARPETA_SAMPLE: join(import.meta.dirname, "no-existe") });
  });
  afterAll(() => vacia.app.close());

  it("responde 409 con un mensaje claro", async () => {
    for (const ruta of RUTAS_PUBLICAS) {
      const r = await vacia.publico().get(`/api/v1${ruta}`).expect(409);
      expect(r.body.error).toMatch(/Todavía no hay/);
    }
  });
});

describe("caché de la consulta pública", () => {
  it("responde con Cache-Control para que nginx, un CDN y el navegador la guarden", async () => {
    for (const ruta of RUTAS_PUBLICAS) {
      const r = await prueba.publico().get(`/api/v1${ruta}`).expect(200);
      expect(r.headers["cache-control"]).toBe("public, max-age=30, stale-while-revalidate=60");
    }
  });

  it("con caché, el motor corre una vez aunque lleguen muchas visitas a la vez", async () => {
    const conCache = await crearPrueba({ CACHE_PUBLICO_S: "30" });
    try {
      const modelo = conCache.app.get(ModeloService);
      let calculos = 0;
      const original = modelo.calculo.bind(modelo);
      modelo.calculo = (...args: Parameters<typeof original>) => {
        calculos++;
        return original(...args);
      };
      const respuestas = await Promise.all(Array.from({ length: 20 }, () => conCache.publico().get("/api/v1/publico/zonas").expect(200)));
      expect(calculos).toBe(1);
      expect(new Set(respuestas.map((r) => JSON.stringify(r.body))).size).toBe(1);
    } finally {
      await conCache.app.close();
    }
  });
});
