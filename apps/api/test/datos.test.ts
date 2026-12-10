import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CAMPOS_PERSONAS, type Carga, type CostoReferencia, type EventoHistorico, type InmuebleMapa, type InmueblesGeoJSON, type ResultadoInmueble, type ZonasGeoJSON } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

const RUTAS_DE_DATOS = ["/zonas", "/inmuebles", "/inmuebles/INM-00001", "/eventos", "/costos"];

let prueba: Prueba;
const api = () => prueba.como("campo");
const inmueblesCon = async (filtros: Record<string, string>): Promise<InmuebleMapa[]> => {
  const geo: InmueblesGeoJSON = (await api().get("/api/v1/inmuebles").query(filtros).expect(200)).body;
  return geo.features.map((f) => f.properties);
};

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("zonas, eventos y costos vigentes", () => {
  it("entrega las zonas en GeoJSON: polígonos y cauces", async () => {
    const zonas: ZonasGeoJSON = (await api().get("/api/v1/zonas").expect(200)).body;
    expect(zonas.type).toBe("FeatureCollection");
    expect(zonas.features).toHaveLength(35);
    expect(new Set(zonas.features.map((f) => f.geometry.type))).toEqual(new Set(["Polygon", "LineString"]));
    expect(new Set(zonas.features.map((f) => f.properties.id_zona)).size).toBe(14);
    expect(zonas.features[0]!.properties).toMatchObject({ id_zona: expect.any(String), nombre_zona: expect.any(String), elemento: expect.stringMatching(/^(zona|cauce)$/) });
  });

  it("entrega los eventos históricos y los costos de referencia", async () => {
    const eventos: EventoHistorico[] = (await api().get("/api/v1/eventos").expect(200)).body;
    expect(eventos).toHaveLength(140);
    expect(eventos[0]).toMatchObject({ id_evento: expect.any(String), id_zona: expect.any(String), fecha: expect.any(String) });

    const costos: CostoReferencia[] = (await api().get("/api/v1/costos").expect(200)).body;
    expect(costos).toHaveLength(8);
    expect(costos[0]).toMatchObject({ intervencion: expect.any(String), unidad: expect.any(String), costo_referencia_cop: expect.any(Number) });
  });
});

describe("inmuebles", () => {
  let todos: InmuebleMapa[];
  beforeAll(async () => {
    todos = await inmueblesCon({});
  });

  it("los entrega como puntos [longitud, latitud] con el inmueble en properties", async () => {
    const geo: InmueblesGeoJSON = (await api().get("/api/v1/inmuebles").expect(200)).body;
    expect(geo.type).toBe("FeatureCollection");
    expect(geo.features).toHaveLength(910);
    for (const f of geo.features) {
      expect(f.type).toBe("Feature");
      expect(f.geometry).toEqual({ type: "Point", coordinates: [f.properties.longitud, f.properties.latitud] });
      expect(f.id).toBe(f.properties.id_inmueble);
    }
    // El sample está cerca de 10,9° N y 74,8° O: la longitud va primero.
    const [longitud, latitud] = geo.features[0]!.geometry.coordinates;
    expect(longitud).toBeLessThan(-70);
    expect(latitud).toBeGreaterThan(5);
    expect(geo.features[0]!.properties).toMatchObject({ id_inmueble: "INM-00001", barrio: "San Isidro", id_zona: "ZI-01", marcas: expect.any(Array) });
  });

  it("la lista no trae datos de hogares ni de las personas de cada inmueble", async () => {
    const texto = (await api().get("/api/v1/inmuebles").expect(200)).text;
    expect(texto).not.toContain("id_hogar");
    expect(texto).not.toContain("telefono");
    for (const campo of CAMPOS_PERSONAS) expect(texto).not.toContain(`"${campo}"`);
  });

  it("filtra por localidad y por barrio, sin importar mayúsculas ni tildes", async () => {
    const { localidad, barrio } = todos[0]!;
    const deLocalidad = await inmueblesCon({ localidad });
    expect(deLocalidad).toHaveLength(todos.filter((i) => i.localidad === localidad).length);
    expect(deLocalidad.length).toBeLessThan(todos.length);
    expect(deLocalidad.every((i) => i.localidad === localidad)).toBe(true);

    const deBarrio = await inmueblesCon({ barrio });
    expect(deBarrio.length).toBeGreaterThan(0);
    expect(deBarrio).toHaveLength(todos.filter((i) => i.barrio === barrio).length);
    expect(await inmueblesCon({ barrio: barrio.toUpperCase() })).toHaveLength(deBarrio.length);

    const conTilde = todos.find((i) => /[áéíóú]/.test(i.barrio));
    if (conTilde) {
      const sinTilde = conTilde.barrio.normalize("NFD").replace(/[̀-ͯ]/g, "");
      expect(await inmueblesCon({ barrio: sinTilde })).toHaveLength(todos.filter((i) => i.barrio === conTilde.barrio).length);
    }
  });

  it("filtra por zona y por tipo de amenaza", async () => {
    const deZona = await inmueblesCon({ id_zona: "ZD-01" });
    expect(deZona.length).toBeGreaterThan(0);
    expect(deZona).toHaveLength(todos.filter((i) => i.id_zona === "ZD-01").length);
    expect(deZona.every((i) => i.id_zona === "ZD-01" && i.tipo_amenaza === "deslizamiento")).toBe(true);

    const deTipo = await inmueblesCon({ tipo_amenaza: "incendio_forestal" });
    expect(deTipo.length).toBeGreaterThan(0);
    expect(deTipo).toHaveLength(todos.filter((i) => i.tipo_amenaza === "incendio_forestal").length);
  });

  it("filtra por nivel de riesgo con los resultados del modelo", async () => {
    const criticos = await inmueblesCon({ nivel: "critico" });
    const resultados: ResultadoInmueble[] = (await api().get("/api/v1/resultados").query({ nivel: "critico" }).expect(200)).body;
    expect(criticos.length).toBeGreaterThan(0);
    expect(criticos.map((i) => i.id_inmueble).sort()).toEqual(resultados.map((r) => r.id_inmueble).sort());
  });

  it("combina filtros y un filtro vacío no cuenta", async () => {
    const combinados = await inmueblesCon({ id_zona: "ZI-01", nivel: "alto", barrio: "" });
    expect(combinados.every((i) => i.id_zona === "ZI-01")).toBe(true);
    expect(combinados.length).toBeLessThan(todos.filter((i) => i.id_zona === "ZI-01").length);
    expect(await inmueblesCon({ barrio: "Un barrio que no existe" })).toEqual([]);
  });

  it("acepta la carga de inmuebles por id y rechaza las que no sirven", async () => {
    const cargas: Carga[] = (await api().get("/api/v1/cargas").expect(200)).body;
    const deInmuebles = cargas.find((c) => c.conjunto === "inmuebles")!;
    const deZonas = cargas.find((c) => c.conjunto === "zonas")!;
    expect(await inmueblesCon({ id_carga: deInmuebles.id_carga })).toHaveLength(910);
    expect((await api().get("/api/v1/inmuebles").query({ id_carga: "carga-999" }).expect(404)).body).toEqual({ error: "No existe la carga carga-999" });
    expect((await api().get("/api/v1/inmuebles").query({ id_carga: deZonas.id_carga }).expect(400)).body.error).toMatch(/no de inmuebles/);
  });

  it("rechaza un filtro con un valor que no existe", async () => {
    expect((await api().get("/api/v1/inmuebles").query({ nivel: "gravisimo" }).expect(400)).body.error).toMatch(/nivel.*critico/);
    expect((await api().get("/api/v1/inmuebles").query({ tipo_amenaza: "sismo" }).expect(400)).body.error).toMatch(/tipo_amenaza.*inundacion/);
  });
});

describe("ficha de un inmueble", () => {
  it("trae el inmueble y su resultado, sin hogares ni datos de sus personas", async () => {
    const r = await api().get("/api/v1/inmuebles/INM-00001").expect(200);
    const ficha: { inmueble: InmuebleMapa; resultado: ResultadoInmueble } = r.body;
    expect(Object.keys(ficha).sort()).toEqual(["inmueble", "resultado"]);
    expect(ficha.inmueble).toMatchObject({ id_inmueble: "INM-00001", barrio: "San Isidro" });
    expect(ficha.resultado).toMatchObject({ id_inmueble: "INM-00001", puntaje: expect.any(Number), nivel: expect.any(String), posicion: expect.any(Number), contribuciones: expect.any(Array) });
    for (const campo of CAMPOS_PERSONAS) expect(ficha.inmueble).not.toHaveProperty(campo);
    // (`grupo_sisben` y `num_personas` sí salen, pero como nombre de la variable de una contribución, sin su valor.)
    for (const campo of ["id_hogar", "telefono", "jefe_hogar", "hogares"]) expect(r.text).not.toContain(campo);
    // Las contribuciones sociales se nombran sin su valor: ni conteos, ni SISBÉN, ni tenencia.
    expect(r.text).not.toMatch(/\d+ (menores|adultos mayores|personas|con discapacidad)|SISBÉN [A-D]|Tenencia: /);

    // El resultado de la ficha es el mismo de la lista priorizada.
    const resultados: ResultadoInmueble[] = (await api().get("/api/v1/resultados").expect(200)).body;
    expect(ficha.resultado).toEqual(resultados.find((r) => r.id_inmueble === "INM-00001"));
  });

  it("responde 404 si el inmueble no existe", async () => {
    expect((await api().get("/api/v1/inmuebles/INM-NO-EXISTE").expect(404)).body).toEqual({ error: "No existe el inmueble INM-NO-EXISTE" });
  });
});

describe("sesión y roles", () => {
  it("sin sesión todas las rutas de datos responden 401", async () => {
    for (const ruta of RUTAS_DE_DATOS) {
      const r = await prueba.publico().get(`/api/v1${ruta}`).expect(401);
      expect(r.body).toEqual({ error: "Hay que iniciar sesión" });
    }
  });

  it("con un token que no es válido responden 401", async () => {
    await prueba.publico().get("/api/v1/inmuebles/INM-00001").set("Authorization", "Bearer no-es-un-token").expect(401);
  });

  it("los tres roles de funcionario pueden consultar", async () => {
    for (const rol of ["planeacion", "campo", "admin_datos"] as const) {
      for (const ruta of RUTAS_DE_DATOS) await prueba.como(rol).get(`/api/v1${ruta}`).expect(200);
    }
  });
});

describe("sin datos cargados", () => {
  let vacia: Prueba;
  beforeAll(async () => {
    // Una carpeta de sample que no existe: la API arranca sin ninguna versión.
    vacia = await crearPrueba({ CARPETA_SAMPLE: join(import.meta.dirname, "no-existe") });
  });
  afterAll(() => vacia.app.close());

  it("responde 409 con un mensaje claro en lugar de fallar", async () => {
    expect((await vacia.como("campo").get("/api/v1/zonas").expect(409)).body.error).toMatch(/zonas/);
    expect((await vacia.como("campo").get("/api/v1/inmuebles").expect(409)).body.error).toMatch(/inmuebles/);
    expect((await vacia.como("campo").get("/api/v1/inmuebles").query({ nivel: "alto" }).expect(409)).body.error).toMatch(/inmuebles/);
    expect((await vacia.como("campo").get("/api/v1/inmuebles/INM-00001").expect(409)).body.error).toMatch(/inmuebles/);
  });

  it("eventos y costos salen vacíos: el modelo no los exige", async () => {
    expect((await vacia.como("campo").get("/api/v1/eventos").expect(200)).body).toEqual([]);
    expect((await vacia.como("campo").get("/api/v1/costos").expect(200)).body).toEqual([]);
  });
});
