import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CAMPOS_PERSONAS, NIVELES, PARAMETROS_POR_DEFECTO, type Carga, type Indicadores, type Inmueble, type InmuebleMapa, type InmueblesGeoJSON, type NivelRiesgo, type ParametrosModelo, type ResultadoInmueble } from "@cauce/contrato";
import { crearPrueba, datosInternos, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");
const sample = (nombre: string) => readFileSync(join(SAMPLE, nombre));
const RUTAS_DEL_MODELO = ["/modelo/parametros", "/resultados", "/resultados.csv", "/indicadores"];
/** docs/modelo.md: resultado con el sample y los parámetros por defecto. */
const CONTEO_DEL_SAMPLE: Record<NivelRiesgo, number> = { critico: 109, alto: 283, medio: 341, bajo: 177 };

let prueba: Prueba;
const api = () => prueba.como("planeacion");
const resultadosCon = async (filtros: Record<string, string> = {}): Promise<ResultadoInmueble[]> => (await api().get("/api/v1/resultados").query(filtros).expect(200)).body;
const inmueblesCon = async (filtros: Record<string, string> = {}): Promise<InmuebleMapa[]> => {
  const geo: InmueblesGeoJSON = (await api().get("/api/v1/inmuebles").query(filtros).expect(200)).body;
  return geo.features.map((f) => f.properties);
};
const conteo = (resultados: ResultadoInmueble[]) => Object.fromEntries(NIVELES.map((n) => [n, resultados.filter((r) => r.nivel === n).length]));
const guardar = (parametros: unknown, rol: "planeacion" | "campo" | "admin_datos" = "planeacion") => prueba.como(rol).put("/api/v1/modelo/parametros").send(parametros as object);
const subir = (en: Prueba, contenido: Buffer | string, nombre: string, campos: Record<string, string>) => {
  const r = en.como("admin_datos").post("/api/v1/cargas").attach("archivo", Buffer.from(contenido), nombre);
  for (const [k, v] of Object.entries(campos)) r.field(k, v);
  return r;
};

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("resultados con el sample y los parámetros por defecto", () => {
  let todos: ResultadoInmueble[];
  let inmuebles: Inmueble[];
  beforeAll(async () => {
    todos = await resultadosCon();
    // Con las personas de cada inmueble: por la API no salen, así que se toman de adentro.
    inmuebles = (await datosInternos(prueba)).inmuebles;
  });

  it("por la API los inmuebles no traen datos de sus personas", async () => {
    const texto = JSON.stringify(await inmueblesCon());
    for (const campo of CAMPOS_PERSONAS) expect(texto).not.toContain(`"${campo}"`);
  });

  it("los parámetros son los de por defecto mientras nadie los cambie", async () => {
    expect((await api().get("/api/v1/modelo/parametros").expect(200)).body).toEqual(PARAMETROS_POR_DEFECTO);
  });

  it("hay un resultado por inmueble, del más urgente al menos", () => {
    expect(todos).toHaveLength(910);
    expect(todos.map((r) => r.posicion)).toEqual(todos.map((_, i) => i + 1));
    expect(todos.every((r, i) => i === 0 || todos[i - 1]!.puntaje >= r.puntaje)).toBe(true);
    expect(new Set(todos.map((r) => r.id_inmueble))).toEqual(new Set(inmuebles.map((i) => i.id_inmueble)));
    expect(Object.keys(todos[0]!).sort()).toEqual(["A", "E", "Vf", "Vs", "contribuciones", "id_inmueble", "nivel", "posicion", "puntaje"]);
    expect(todos[0]!.contribuciones[0]).toMatchObject({ factor: "amenaza", variable: expect.any(String), etiqueta: expect.any(String), valor: expect.any(Number), aporte: expect.any(Number), imputado: expect.any(Boolean) });
  });

  it("da los conteos por nivel de docs/modelo.md", async () => {
    expect(conteo(todos)).toEqual(CONTEO_DEL_SAMPLE);
    const indicadores: Indicadores = (await api().get("/api/v1/indicadores").expect(200)).body;
    expect(Object.fromEntries(NIVELES.map((n) => [n, indicadores[n].inmuebles]))).toEqual(CONTEO_DEL_SAMPLE);
  });

  it("los indicadores suman las personas de cada nivel", async () => {
    const indicadores: Indicadores = (await api().get("/api/v1/indicadores").expect(200)).body;
    const nivelDe = new Map(todos.map((r) => [r.id_inmueble, r.nivel]));
    for (const nivel of NIVELES) {
      const delNivel = inmuebles.filter((i) => nivelDe.get(i.id_inmueble) === nivel);
      expect(indicadores[nivel]).toEqual({
        inmuebles: delNivel.length,
        personas: delNivel.reduce((s, i) => s + i.num_personas, 0),
        menores_5: delNivel.reduce((s, i) => s + i.menores_5, 0),
        adultos_mayores: delNivel.reduce((s, i) => s + i.adultos_mayores, 0),
        personas_discapacidad: delNivel.reduce((s, i) => s + i.personas_discapacidad, 0),
      });
    }
  });

  it("con filtros los indicadores no dan menores, adultos mayores ni discapacidad", async () => {
    for (const filtros of [{ id_zona: "ZI-01" }, { barrio: inmuebles[0]!.barrio, nivel: "critico" }]) {
      const indicadores: Indicadores = (await api().get("/api/v1/indicadores").query(filtros).expect(200)).body;
      for (const nivel of NIVELES) expect(indicadores[nivel]).toMatchObject({ menores_5: null, adultos_mayores: null, personas_discapacidad: null });
    }
  });

  it("cada filtro deja los inmuebles que le corresponden y conserva la posición global", async () => {
    const { localidad, barrio } = inmuebles[0]!;
    const casos: [Record<string, string>, (i: InmuebleMapa) => boolean][] = [
      [{ localidad }, (i) => i.localidad === localidad],
      [{ barrio }, (i) => i.barrio === barrio],
      [{ id_zona: "ZI-01" }, (i) => i.id_zona === "ZI-01"],
      [{ tipo_amenaza: "deslizamiento" }, (i) => i.tipo_amenaza === "deslizamiento"],
      [{ id_zona: "ZI-01", barrio }, (i) => i.id_zona === "ZI-01" && i.barrio === barrio],
    ];
    const global = new Map(todos.map((r) => [r.id_inmueble, r]));
    for (const [filtros, pasa] of casos) {
      const esperados = inmuebles.filter(pasa).map((i) => i.id_inmueble).sort();
      const filtrados = await resultadosCon(filtros);
      expect(esperados.length).toBeGreaterThan(0);
      expect(esperados.length).toBeLessThan(910);
      expect(filtrados.map((r) => r.id_inmueble).sort()).toEqual(esperados);
      // Misma posición que en la lista completa, y en el mismo orden.
      expect(filtrados).toEqual(filtrados.map((r) => global.get(r.id_inmueble)));
      expect(filtrados.every((r, i) => i === 0 || filtrados[i - 1]!.posicion < r.posicion)).toBe(true);
      expect(filtrados.at(-1)!.posicion).toBeGreaterThan(filtrados.length);
    }
  });

  it("filtra por nivel de riesgo", async () => {
    for (const nivel of NIVELES) {
      const delNivel = await resultadosCon({ nivel });
      expect(delNivel).toHaveLength(CONTEO_DEL_SAMPLE[nivel]);
      expect(delNivel.every((r) => r.nivel === nivel)).toBe(true);
    }
    // Los críticos son los primeros de la lista: aquí la posición global sí coincide con el orden.
    expect((await resultadosCon({ nivel: "critico" })).map((r) => r.posicion)).toEqual(Array.from({ length: 109 }, (_, i) => i + 1));
  });

  it("los indicadores respetan los filtros", async () => {
    const indicadores: Indicadores = (await api().get("/api/v1/indicadores").query({ id_zona: "ZI-01" }).expect(200)).body;
    const deZona = inmuebles.filter((i) => i.id_zona === "ZI-01");
    expect(NIVELES.reduce((s, n) => s + indicadores[n].inmuebles, 0)).toBe(deZona.length);
    expect(NIVELES.reduce((s, n) => s + indicadores[n].personas, 0)).toBe(deZona.reduce((s, i) => s + i.num_personas, 0));

    const soloAltos: Indicadores = (await api().get("/api/v1/indicadores").query({ nivel: "alto" }).expect(200)).body;
    expect(NIVELES.map((n) => soloAltos[n].inmuebles)).toEqual([0, 0, 283, 0]);
  });

  it("rechaza filtros que no valen y cargas que no sirven", async () => {
    expect((await api().get("/api/v1/resultados").query({ nivel: "urgente" }).expect(400)).body.error).toMatch(/nivel/);
    expect((await api().get("/api/v1/indicadores").query({ tipo_amenaza: "sismo" }).expect(400)).body.error).toMatch(/tipo_amenaza/);
    expect((await api().get("/api/v1/resultados").query({ id_carga: "carga-999" }).expect(404)).body).toEqual({ error: "No existe la carga carga-999" });
    // carga-001 es la de zonas.
    for (const ruta of ["/resultados", "/resultados.csv", "/indicadores"]) {
      expect((await api().get(`/api/v1${ruta}`).query({ id_carga: "carga-001" }).expect(400)).body.error).toMatch(/zonas, no de inmuebles/);
    }
  });
});

describe("resultados en CSV (entregable 2)", () => {
  it("descarga id_inmueble, puntaje, nivel y posición, ordenado por posición", async () => {
    const r = await api().get("/api/v1/resultados.csv").expect(200);
    expect(r.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(r.headers["content-disposition"]).toBe('attachment; filename="resultados.csv"');

    const lineas = r.text.trimEnd().split("\n");
    expect(lineas[0]).toBe("id_inmueble,puntaje,nivel,posicion");
    expect(lineas).toHaveLength(911);
    const resultados = await resultadosCon();
    expect(lineas.slice(1)).toEqual(resultados.map((x) => `${x.id_inmueble},${x.puntaje},${x.nivel},${x.posicion}`));
    expect(lineas[1]).toMatch(/^INM-\d{5},\d+(\.\d)?,critico,1$/);
    expect(lineas.at(-1)).toMatch(/,bajo,910$/);
  });

  it("acepta los mismos filtros que la lista", async () => {
    const r = await api().get("/api/v1/resultados.csv").query({ nivel: "critico" }).expect(200);
    expect(r.text.trimEnd().split("\n")).toHaveLength(110);
  });
});

describe("sesión y roles", () => {
  it("sin sesión responden 401", async () => {
    for (const ruta of RUTAS_DEL_MODELO) {
      expect((await prueba.publico().get(`/api/v1${ruta}`).expect(401)).body).toEqual({ error: "Hay que iniciar sesión" });
    }
    await prueba.publico().put("/api/v1/modelo/parametros").send(PARAMETROS_POR_DEFECTO).expect(401);
  });

  it("los tres roles de funcionario consultan", async () => {
    for (const rol of ["planeacion", "campo", "admin_datos"] as const) {
      for (const ruta of RUTAS_DEL_MODELO) await prueba.como(rol).get(`/api/v1${ruta}`).expect(200);
    }
  });

  it("solo planeación cambia los parámetros", async () => {
    const otros: ParametrosModelo = { pesos: { wf: 0.9, ws: 0.1 }, cortes: { medio: 10, alto: 20, critico: 30 } };
    expect((await guardar(otros, "campo").expect(403)).body).toEqual({ error: "Tu rol no tiene permiso para esto" });
    await guardar(otros, "admin_datos").expect(403);
    expect((await api().get("/api/v1/modelo/parametros").expect(200)).body).toEqual(PARAMETROS_POR_DEFECTO);
  });
});

describe("cambiar los parámetros", () => {
  afterAll(() => guardar(PARAMETROS_POR_DEFECTO).expect(200));

  it("rechaza con 400 y un mensaje claro lo que no valida", async () => {
    const { pesos, cortes } = PARAMETROS_POR_DEFECTO;
    const invalidos: [unknown, RegExp][] = [
      [{ pesos: { wf: 0.6, ws: 0.6 }, cortes }, /sumar 1/],
      [{ pesos: { wf: 0.5, ws: 0.4 }, cortes }, /sumar 1/],
      [{ pesos: { wf: 1.2, ws: -0.2 }, cortes }, /entre 0 y 1/],
      [{ pesos: { wf: "0.5", ws: 0.5 }, cortes }, /entre 0 y 1/],
      [{ pesos }, /cortes/],
      [{ cortes }, /pesos/],
      [{}, /pesos/],
      [{ pesos, cortes: { medio: 35, alto: 20, critico: 50 } }, /medio < alto < critico/],
      [{ pesos, cortes: { medio: 20, alto: 20, critico: 50 } }, /medio < alto < critico/],
      [{ pesos, cortes: { medio: 0, alto: 35, critico: 50 } }, /0 < medio/],
      [{ pesos, cortes: { medio: 20, alto: 35, critico: 101 } }, /critico <= 100/],
    ];
    for (const [cuerpo, mensaje] of invalidos) {
      expect((await guardar(cuerpo).expect(400)).body.error).toMatch(mensaje);
    }
    expect((await api().get("/api/v1/modelo/parametros").expect(200)).body).toEqual(PARAMETROS_POR_DEFECTO);
  });

  it("cambiar los pesos cambia puntajes y orden", async () => {
    const antes = await resultadosCon();
    const nuevos: ParametrosModelo = { pesos: { wf: 0.9, ws: 0.1 }, cortes: PARAMETROS_POR_DEFECTO.cortes };
    expect((await guardar(nuevos).expect(200)).body).toEqual(nuevos);
    expect((await prueba.como("campo").get("/api/v1/modelo/parametros").expect(200)).body).toEqual(nuevos);

    const despues = await resultadosCon();
    expect(despues).toHaveLength(910);
    expect(despues.map((r) => r.posicion)).toEqual(despues.map((_, i) => i + 1));
    const puntajeAntes = new Map(antes.map((r) => [r.id_inmueble, r.puntaje]));
    expect(despues.filter((r) => r.puntaje !== puntajeAntes.get(r.id_inmueble)).length).toBeGreaterThan(500);
    expect(despues.map((r) => r.id_inmueble)).not.toEqual(antes.map((r) => r.id_inmueble));
    expect(conteo(despues)).not.toEqual(CONTEO_DEL_SAMPLE);
    // Los factores no dependen de los pesos: solo cambia cómo se combinan.
    const factores = (rs: ResultadoInmueble[]) => new Map(rs.map((r) => [r.id_inmueble, [r.A, r.Vf, r.Vs, r.E]]));
    expect(factores(despues)).toEqual(factores(antes));
  });

  it("cambiar los cortes cambia los niveles, los indicadores y el CSV", async () => {
    const nuevos: ParametrosModelo = { pesos: PARAMETROS_POR_DEFECTO.pesos, cortes: { medio: 10, alto: 20, critico: 30 } };
    await guardar(nuevos).expect(200);
    const resultados = await resultadosCon();
    expect(resultados.every((r) => (r.puntaje >= 30) === (r.nivel === "critico"))).toBe(true);
    expect(conteo(resultados).critico).toBeGreaterThan(CONTEO_DEL_SAMPLE.critico);

    const indicadores: Indicadores = (await api().get("/api/v1/indicadores").expect(200)).body;
    expect(indicadores.critico.inmuebles).toBe(conteo(resultados).critico);
    const csv = (await api().get("/api/v1/resultados.csv").expect(200)).text;
    expect(csv.split("\n").filter((l) => l.includes(",critico,"))).toHaveLength(conteo(resultados).critico!);
  });

  it("acepta pesos que suman 1 con un redondeo pequeño y vuelve a los de por defecto", async () => {
    const redondeados = { pesos: { wf: 0.3333, ws: 0.6667 }, cortes: PARAMETROS_POR_DEFECTO.cortes, otro: "se ignora" };
    expect((await guardar(redondeados).expect(200)).body).toEqual({ pesos: redondeados.pesos, cortes: redondeados.cortes });
    await guardar(PARAMETROS_POR_DEFECTO).expect(200);
    expect(conteo(await resultadosCon())).toEqual(CONTEO_DEL_SAMPLE);
  });
});

describe("una carga nueva de inmuebles", () => {
  const [cabecera, primeraFila] = sample("inmuebles.csv").toString("utf8").split(/\r?\n/);
  const columnas = cabecera!.split(",");
  const primera = primeraFila!.split(",");
  const idPrimero = primera[columnas.indexOf("id_inmueble")]!;

  it("en modo cambios cambia los resultados vigentes y deja consultar la versión anterior", async () => {
    const antes = await resultadosCon();
    const corregida = [...primera];
    corregida[columnas.indexOf("estado_estructural")] = primera[columnas.indexOf("estado_estructural")] === "Malo" ? "Bueno" : "Malo";
    const nuevo = [...primera];
    nuevo[columnas.indexOf("id_inmueble")] = "INM-99001";
    const carga: Carga = (await subir(prueba, [cabecera, corregida.join(","), nuevo.join(",")].join("\n"), "cambios.csv", { conjunto: "inmuebles", modo: "cambios" }).expect(201)).body;
    expect(carga).toMatchObject({ estado: "lista", registros: 911 });

    const despues = await resultadosCon();
    expect(despues).toHaveLength(911);
    expect(despues.some((r) => r.id_inmueble === "INM-99001")).toBe(true);
    const de = (rs: ResultadoInmueble[]) => rs.find((r) => r.id_inmueble === idPrimero)!;
    expect(de(despues).Vf).not.toBe(de(antes).Vf);
    expect(de(despues).puntaje).not.toBe(de(antes).puntaje);
    expect(await inmueblesCon()).toHaveLength(911);
    expect((await api().get("/api/v1/resultados.csv").expect(200)).text.trimEnd().split("\n")).toHaveLength(912);

    // La carga inicial de inmuebles (carga-002) sigue disponible por su id, con los resultados de antes.
    expect(await resultadosCon({ id_carga: "carga-002" })).toEqual(antes);
    expect(await resultadosCon({ id_carga: carga.id_carga })).toEqual(despues);
    const indicadores: Indicadores = (await api().get("/api/v1/indicadores").query({ id_carga: "carga-002" }).expect(200)).body;
    expect(Object.fromEntries(NIVELES.map((n) => [n, indicadores[n].inmuebles]))).toEqual(CONTEO_DEL_SAMPLE);
  });

  it("una carga con errores no cambia los resultados y no se puede consultar por su id", async () => {
    const antes = await resultadosCon();
    const carga: Carga = (await subir(prueba, "nombre,valor\na,1\n", "otra-cosa.csv", { conjunto: "inmuebles" }).expect(201)).body;
    expect(carga.estado).toBe("con_errores");
    expect(await resultadosCon()).toEqual(antes);
    expect((await api().get("/api/v1/resultados").query({ id_carga: carga.id_carga }).expect(400)).body.error).toMatch(/quedó con errores/);
  });
});

describe("sin datos cargados", () => {
  let vacia: Prueba;
  beforeAll(async () => {
    // Una carpeta de sample que no existe: la API arranca sin ninguna versión.
    vacia = await crearPrueba({ CARPETA_SAMPLE: join(import.meta.dirname, "no-existe") });
  });
  afterAll(() => vacia.app.close());

  it("responde 409 en lugar de fallar, y los parámetros siguen disponibles", async () => {
    for (const ruta of ["/resultados", "/resultados.csv", "/indicadores"]) {
      expect((await vacia.como("planeacion").get(`/api/v1${ruta}`).expect(409)).body.error).toMatch(/no hay una carga de inmuebles/);
    }
    expect((await vacia.como("planeacion").get("/api/v1/modelo/parametros").expect(200)).body).toEqual(PARAMETROS_POR_DEFECTO);
  });

  it("con zonas e inmuebles pero sin hogares dice qué falta; al subirlos, calcula", async () => {
    await subir(vacia, sample("zonas_amenaza.geojson"), "zonas_amenaza.geojson", { conjunto: "zonas" }).expect(201);
    await subir(vacia, sample("inmuebles.csv"), "inmuebles.csv", { conjunto: "inmuebles" }).expect(201);
    await vacia.como("planeacion").get("/api/v1/inmuebles").expect(200);
    expect((await vacia.como("planeacion").get("/api/v1/resultados").expect(409)).body).toEqual({ error: "No se puede calcular el riesgo: falta cargar los hogares" });

    await subir(vacia, sample("hogares.csv"), "hogares.csv", { conjunto: "hogares" }).expect(201);
    const sinEventos: ResultadoInmueble[] = (await vacia.como("planeacion").get("/api/v1/resultados").expect(200)).body;
    expect(sinEventos).toHaveLength(910);

    // Los eventos entran al cálculo (historial de la zona): al subirlos da lo mismo que con el sample completo.
    await subir(vacia, sample("eventos_historicos.csv"), "eventos_historicos.csv", { conjunto: "eventos" }).expect(201);
    const conEventos: ResultadoInmueble[] = (await vacia.como("planeacion").get("/api/v1/resultados").expect(200)).body;
    expect(conteo(conEventos)).toEqual(CONTEO_DEL_SAMPLE);
    expect(conteo(sinEventos)).not.toEqual(CONTEO_DEL_SAMPLE);
  });
});
