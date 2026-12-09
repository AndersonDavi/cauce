import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FichaFamilia, Plan, ResultadoInmueble } from "@cauce/contrato";
import { codigoDeInmueble } from "../../web/src/ficha/contenido.js";
import { crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
const crear = (id_inmueble: string, rol: "campo" | "planeacion" = "campo") => prueba.como(rol).post("/api/v1/fichas").send({ id_inmueble });

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("crear la ficha de una vivienda", () => {
  it("entrega un código al azar, siempre el mismo para la misma vivienda", async () => {
    const { codigo } = (await crear("INM-00001").expect(201)).body;
    expect(codigo).toMatch(/^[a-z0-9]{10}$/);
    // No es el del modo mock, que se deduce del id.
    expect(codigo).not.toBe(codigoDeInmueble("INM-00001"));
    expect((await crear("INM-00001", "planeacion").expect(201)).body).toEqual({ codigo });
    const otro = (await crear("INM-00002").expect(201)).body.codigo;
    expect(otro).not.toBe(codigo);
  });

  it("solo planeación y campo crean; la vivienda tiene que existir", async () => {
    await prueba.como("admin_datos").post("/api/v1/fichas").send({ id_inmueble: "INM-00001" }).expect(403);
    await prueba.publico().post("/api/v1/fichas").send({ id_inmueble: "INM-00001" }).expect(401);
    expect((await crear("INM-99999").expect(404)).body.error).toMatch(/INM-99999/);
    await prueba.como("campo").post("/api/v1/fichas").send({}).expect(400);
  });
});

describe("leer la ficha con el código", () => {
  let codigo: string;
  let ficha: FichaFamilia;
  beforeAll(async () => {
    codigo = (await crear("INM-00002").expect(201)).body.codigo;
    ficha = (await prueba.publico().get(`/api/v1/fichas/${codigo}`).expect(200)).body;
  });

  it("se abre sin cuenta y trae la vivienda, su riesgo y qué hacer", async () => {
    expect(Object.keys(ficha).sort()).toEqual(["actualizado", "barrio", "codigo", "contactos", "direccion_aprox", "id_inmueble", "localidad", "medida", "nivel", "porque", "punto_encuentro", "puntaje", "que_hacer", "texto", "tipo_amenaza"].sort());
    expect(ficha).toMatchObject({ codigo, id_inmueble: "INM-00002", tipo_amenaza: "inundacion", punto_encuentro: null });
    const resultados: ResultadoInmueble[] = (await prueba.como("planeacion").get("/api/v1/resultados").expect(200)).body;
    const r = resultados.find((x) => x.id_inmueble === "INM-00002")!;
    expect([ficha.nivel, ficha.puntaje]).toEqual([r.nivel, r.puntaje]);
    expect(ficha.porque.length).toBeGreaterThan(0);
    expect(ficha.que_hacer.durante.length).toBeGreaterThan(0);
    expect(ficha.contactos.map((c) => c.telefono)).toEqual(expect.arrayContaining(["123"]));
  });

  it("no lleva nada del hogar", () => {
    const texto = JSON.stringify(ficha);
    expect(texto).not.toMatch(/id_hogar|telefono_enmascarado|grupo_sisben|tenencia|num_personas|menores_5|adultos_mayores|discapacidad|SISB[EÉ]N|\*\*\*/i);
  });

  it("el código se lee sin importar mayúsculas ni espacios; uno que no existe da 404", async () => {
    expect((await prueba.publico().get(`/api/v1/fichas/%20${codigo.toUpperCase()}%20`).expect(200)).body.codigo).toBe(codigo);
    expect((await prueba.publico().get("/api/v1/fichas/zzzzzzzzzz").expect(404)).body).toEqual({ error: "No existe una ficha con ese código" });
    await prueba.publico().get(`/api/v1/fichas/${codigoDeInmueble("INM-00003")}`).expect(404);
    await prueba.publico().get("/api/v1/fichas/a").expect(404);
  });
});

describe("medida del plan en la ficha", () => {
  it("solo aparece cuando hay un plan aprobado que atiende la vivienda", async () => {
    const simulado: Plan = (await prueba.como("planeacion").post("/api/v1/planes/simular").send({}).expect(200)).body;
    const zona = simulado.zonas.find((z) => z.dentro_presupuesto)!;
    const id_inmueble = zona.inmuebles[0]!;
    const { codigo } = (await crear(id_inmueble).expect(201)).body;
    expect((await prueba.publico().get(`/api/v1/fichas/${codigo}`).expect(200)).body.medida).toBeNull();

    // Guardado como borrador todavía no cuenta.
    const plan: Plan = (await prueba.como("planeacion").post("/api/v1/planes").send({}).expect(201)).body;
    expect((await prueba.publico().get(`/api/v1/fichas/${codigo}`).expect(200)).body.medida).toBeNull();

    await prueba.como("planeacion").post(`/api/v1/planes/${plan.id_plan}/aprobar`).expect(200);
    expect((await prueba.publico().get(`/api/v1/fichas/${codigo}`).expect(200)).body.medida).toBe(zona.medida);
  });
});
