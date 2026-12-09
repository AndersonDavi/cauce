import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Plan } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
const planeacion = () => prueba.como("planeacion");

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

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
