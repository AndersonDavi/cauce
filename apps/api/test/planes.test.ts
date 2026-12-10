import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NIVELES, PARAMETROS_POR_DEFECTO, type Plan, type Simulacion } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
const planeacion = () => prueba.como("planeacion");

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("simulación en vivo (POST /simulacion)", () => {
  const pedir = (cuerpo: object, rol: "planeacion" | "campo" = "planeacion") => prueba.como(rol).post("/api/v1/simulacion").send(cuerpo);

  it("da los mismos indicadores y el mismo plan que las rutas de siempre, solo con agregados", async () => {
    const r = await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 10_000_000_000 }).expect(200);
    const s: Simulacion = r.body;
    expect(Object.keys(s).sort()).toEqual(["costo_total_cop", "despues", "indicadores", "plan"]);
    expect(s.indicadores).toEqual((await planeacion().get("/api/v1/indicadores").expect(200)).body);
    const plan: Plan = (await planeacion().post("/api/v1/planes/simular").send({ presupuesto_cop: 10_000_000_000 }).expect(200)).body;
    expect(s.plan.meta).toEqual(plan.meta);
    expect(s.costo_total_cop).toBeGreaterThanOrEqual(s.plan.meta.costo_total_cop);
    expect(s.despues).toHaveLength(910);
    // El después de cada inmueble lleva sus factores y su nivel, nada de sus personas.
    for (const d of s.despues) expect(Object.keys(d).sort()).toEqual(["A", "E", "Vf", "Vs", "id_inmueble", "nivel", "posicion", "puntaje"]);
  });

  it("no dice cuántas personas o vulnerables tiene cada intervención, ni da vulnerables con filtros", async () => {
    const s: Simulacion = (await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 1e10, filtros: { barrio: "San Isidro" } }).expect(200)).body;
    for (const z of s.plan.zonas) for (const campo of ["personas", "menores_5", "adultos_mayores", "personas_discapacidad", "vulnerables_bajan", "puntos"]) expect(z).not.toHaveProperty(campo);
    for (const nivel of NIVELES) expect(s.indicadores[nivel]).toMatchObject({ menores_5: null, adultos_mayores: null, personas_discapacidad: null });
    // Sin filtros y con bastantes inmuebles por nivel, sí.
    const todo: Simulacion = (await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 1e10 }).expect(200)).body;
    expect(todo.indicadores.critico.menores_5).toBeGreaterThan(0);
    expect(todo.plan.meta.vulnerables_bajan.menores_5).toBeGreaterThan(0);
    // Con poco presupuesto bajan muy pocos inmuebles: el total de vulnerables señalaría casas y no se da.
    const corto: Simulacion = (await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 3e8 }).expect(200)).body;
    expect(corto.plan.meta.vulnerables_bajan).toEqual({ menores_5: null, adultos_mayores: null, personas_discapacidad: null });
  });

  it("los filtros cambian los indicadores, no el plan", async () => {
    const todo: Simulacion = (await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 1e10 }).expect(200)).body;
    const zona: Simulacion = (await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 1e10, filtros: { id_zona: "ZI-01" } }).expect(200)).body;
    expect(zona.indicadores).toEqual((await planeacion().get("/api/v1/indicadores").query({ id_zona: "ZI-01" }).expect(200)).body);
    expect(zona.plan.meta).toEqual(todo.plan.meta);
  });

  it("la usan todos los funcionarios y rechaza parámetros que no valen", async () => {
    await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 1e10 }, "campo").expect(200);
    await prueba.publico().post("/api/v1/simulacion").send({}).expect(401);
    await pedir({ modelo: { pesos: { wf: 2, ws: 0 }, cortes: PARAMETROS_POR_DEFECTO.cortes }, presupuesto_cop: 1e10 }).expect(400);
    await pedir({ modelo: PARAMETROS_POR_DEFECTO, presupuesto_cop: 1e10, filtros: { nivel: "urgente" } }).expect(400);
  });
});

describe("simular un plan", () => {
  let plan: Plan;
  beforeAll(async () => {
    plan = (await planeacion().post("/api/v1/planes/simular").send({}).expect(200)).body;
  });

  it("parte de los 109 inmuebles críticos del sample y con el presupuesto por defecto baja una parte", () => {
    expect(plan).toMatchObject({ id_plan: "simulacion", id_carga: "carga-002", estado: "borrador", aprobado_por: null, autor: "Planeación (demo)" });
    expect(plan.parametros.presupuesto_cop).toBe(10_000_000_000);
    expect(plan.meta.criticos_antes).toBe(109);
    expect(plan.meta.inmuebles_bajan).toBeGreaterThan(0);
    expect(plan.meta.inmuebles_bajan).toBeLessThan(109);
    expect(plan.meta.criticos_despues).toBe(plan.meta.criticos_antes - plan.meta.inmuebles_bajan);
  });

  it("ordena las zonas y no gasta más que el presupuesto", () => {
    expect(plan.zonas.map((z) => z.orden)).toEqual(plan.zonas.map((_, i) => i + 1));
    const dentro = plan.zonas.filter((z) => z.dentro_presupuesto);
    const gasto = dentro.reduce((s, z) => s + z.costo_cop, 0);
    expect(gasto).toBe(plan.meta.costo_total_cop);
    expect(gasto).toBeLessThanOrEqual(plan.parametros.presupuesto_cop);
    expect(plan.meta.zonas_atendidas).toBe(new Set(dentro.map((z) => z.id_zona)).size);
    for (const z of plan.zonas) expect(z.regla.length, z.id_zona).toBeGreaterThan(0);
  });

  it("con presupuesto de sobra bajan todos los críticos", async () => {
    const todo: Plan = (await planeacion().post("/api/v1/planes/simular").send({ presupuesto_cop: 1e13 }).expect(200)).body;
    expect(todo.zonas.every((z) => z.dentro_presupuesto)).toBe(true);
    expect(todo.meta).toMatchObject({ criticos_antes: 109, criticos_despues: 0, inmuebles_bajan: 109 });
    expect(todo.meta.vulnerables_bajan.menores_5).toBeGreaterThan(0);
    // Sin presupuesto no se atiende nada.
    const nada: Plan = (await planeacion().post("/api/v1/planes/simular").send({ presupuesto_cop: 0 }).expect(200)).body;
    expect(nada.meta).toMatchObject({ inmuebles_bajan: 0, costo_total_cop: 0, zonas_atendidas: 0 });
  });

  it("acepta otros pesos y efectos sin cambiar los guardados", async () => {
    const otro: Plan = (await planeacion()
      .post("/api/v1/planes/simular")
      .send({ modelo: { pesos: { wf: 0.8, ws: 0.2 }, cortes: { medio: 20, alto: 35, critico: 50 } }, efectos: { mitigar_obra: { factorA: 0.9 } } })
      .expect(200)).body;
    expect(otro.parametros.modelo.pesos).toEqual({ wf: 0.8, ws: 0.2 });
    expect(otro.parametros.efectos.mitigar_obra).toEqual({ factorA: 0.9 });
    expect(otro.parametros.efectos.reubicar).toEqual({ E: 0 });
    expect(otro.meta.criticos_antes).not.toBe(109);
    expect((await planeacion().get("/api/v1/modelo/parametros").expect(200)).body.pesos).toEqual({ wf: 0.5, ws: 0.5 });
  });

  it("no guarda nada y no trae datos de hogares", async () => {
    expect((await planeacion().get("/api/v1/planes").expect(200)).body).toEqual([]);
    expect(JSON.stringify(plan)).not.toMatch(/telefono|id_hogar|grupo_sisben/);
  });

  it("rechaza parámetros que no tienen sentido", async () => {
    for (const cuerpo of [{ presupuesto_cop: -1 }, { presupuesto_cop: "mucho" }, { efectos: { reubicar: { E: 2 } } }]) {
      const r = await planeacion().post("/api/v1/planes/simular").send(cuerpo).expect(400);
      expect(r.body.error, JSON.stringify(cuerpo)).toMatch(/plan/);
    }
    const pesos = await planeacion().post("/api/v1/planes/simular").send({ modelo: { pesos: { wf: 0.7, ws: 0.7 }, cortes: { medio: 20, alto: 35, critico: 50 } } }).expect(400);
    expect(pesos.body.error).toMatch(/sumar 1/);
  });
});

describe("guardar y aprobar", () => {
  it("guarda borradores numerados y los entrega", async () => {
    const primero: Plan = (await planeacion().post("/api/v1/planes").send({ presupuesto_cop: 5e9 }).expect(201)).body;
    const segundo: Plan = (await planeacion().post("/api/v1/planes").send({}).expect(201)).body;
    expect([primero.id_plan, segundo.id_plan]).toEqual(["plan-001", "plan-002"]);
    expect(primero).toMatchObject({ estado: "borrador", aprobado_por: null, autor: "Planeación (demo)" });
    expect(primero.parametros.presupuesto_cop).toBe(5e9);

    // Campo consulta los planes guardados.
    const lista: Plan[] = (await prueba.como("campo").get("/api/v1/planes").expect(200)).body;
    expect(lista.map((p) => p.id_plan)).toEqual(["plan-001", "plan-002"]);
    expect((await prueba.como("campo").get("/api/v1/planes/plan-001").expect(200)).body).toEqual(primero);
    expect((await planeacion().get("/api/v1/planes/plan-999").expect(404)).body).toEqual({ error: "No existe el plan plan-999" });
  });

  it("aprueba un borrador una sola vez, tal como quedó guardado", async () => {
    const guardado: Plan = (await planeacion().get("/api/v1/planes/plan-001").expect(200)).body;
    const aprobado: Plan = (await planeacion().post("/api/v1/planes/plan-001/aprobar").expect(200)).body;
    expect(aprobado).toEqual({ ...guardado, estado: "aprobado", aprobado_por: "Planeación (demo)" });
    expect((await planeacion().get("/api/v1/planes/plan-001").expect(200)).body).toEqual(aprobado);
    expect((await planeacion().post("/api/v1/planes/plan-001/aprobar").expect(409)).body.error).toMatch(/ya fue aprobado/);
    await planeacion().post("/api/v1/planes/plan-999/aprobar").expect(404);
    expect((await planeacion().get("/api/v1/planes/plan-002").expect(200)).body.estado).toBe("borrador");
  });

  it("solo planeación simula, guarda y aprueba; sin sesión no se ve nada", async () => {
    for (const rol of ["campo", "admin_datos"] as const) {
      await prueba.como(rol).post("/api/v1/planes/simular").send({}).expect(403);
      await prueba.como(rol).post("/api/v1/planes").send({}).expect(403);
      await prueba.como(rol).post("/api/v1/planes/plan-002/aprobar").expect(403);
    }
    await prueba.publico().get("/api/v1/planes").expect(401);
    await prueba.publico().post("/api/v1/planes/simular").send({}).expect(401);
  });
});
