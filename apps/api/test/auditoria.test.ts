import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntradaAuditoria } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");

let prueba: Prueba;
const auditoria = async (): Promise<EntradaAuditoria[]> => (await prueba.como("planeacion").get("/api/v1/auditoria").expect(200)).body;

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("auditoría", () => {
  it("la carga inicial del sample queda a nombre del sistema", async () => {
    const entradas = await auditoria();
    const iniciales = entradas.filter((e) => e.usuario === "sistema");
    expect(iniciales).toHaveLength(5);
    expect(iniciales.every((e) => e.accion === "carga")).toBe(true);
    // De la más reciente a la más antigua: la de costos fue la última.
    expect(iniciales[0]!.detalle).toMatch(/^carga-005 de costos \(completo, archivo costos_referencia\.csv\): lista, 8 registros$/);
    expect(iniciales.at(-1)!.detalle).toMatch(/^carga-001 de zonas/);
    for (const e of entradas) expect(Number.isNaN(Date.parse(e.fecha))).toBe(false);
  });

  it("registra cargas, cambios de pesos y planes con quién los hizo", async () => {
    await prueba.como("admin_datos").post("/api/v1/cargas").attach("archivo", readFileSync(join(SAMPLE, "costos_referencia.csv")), "costos.csv").field("conjunto", "costos").field("modo", "cambios").expect(201);
    await prueba.como("planeacion").put("/api/v1/modelo/parametros").send({ pesos: { wf: 0.6, ws: 0.4 }, cortes: { medio: 20, alto: 35, critico: 50 } }).expect(200);
    const plan = (await prueba.como("planeacion").post("/api/v1/planes").send({}).expect(201)).body;
    await prueba.como("planeacion").post(`/api/v1/planes/${plan.id_plan}/aprobar`).expect(200);

    const [aprobado, guardado, pesos, carga] = await auditoria();
    expect(aprobado).toMatchObject({ accion: "plan_aprobado", usuario: "Planeación (demo)" });
    expect(aprobado!.detalle).toMatch(/^plan-001 \(autor: Planeación \(demo\)\)/);
    expect(guardado).toMatchObject({ accion: "plan_guardado", usuario: "Planeación (demo)" });
    expect(guardado!.detalle).toMatch(/^plan-001 sobre carga-002: presupuesto \$10\.000 M, \d+ zonas atendidas, \d+ de \d+ inmuebles críticos bajan de nivel/);
    expect(pesos).toEqual({ fecha: pesos!.fecha, usuario: "Planeación (demo)", accion: "cambio_pesos", detalle: "Pesos wf 0.6 y ws 0.4; cortes medio 20, alto 35 y crítico 50" });
    expect(carga).toMatchObject({ accion: "carga", usuario: "Datos (demo)" });
    expect(carga!.detalle).toMatch(/^carga-006 de costos \(solo cambios/);
  });

  it("un cambio de pesos que no pasa la validación no deja entrada", async () => {
    const antes = (await auditoria()).length;
    await prueba.como("planeacion").put("/api/v1/modelo/parametros").send({ pesos: { wf: 0.9, ws: 0.9 }, cortes: { medio: 20, alto: 35, critico: 50 } }).expect(400);
    expect(await auditoria()).toHaveLength(antes);
  });

  it("la consultan planeación y el administrador de datos; campo y el público no", async () => {
    await prueba.como("admin_datos").get("/api/v1/auditoria").expect(200);
    await prueba.como("campo").get("/api/v1/auditoria").expect(403);
    await prueba.publico().get("/api/v1/auditoria").expect(401);
  });

  it("no guarda datos de hogares", async () => {
    expect(JSON.stringify(await auditoria())).not.toMatch(/telefono|HOG-|\d{3}\*\*\*\d{4}/);
  });
});
