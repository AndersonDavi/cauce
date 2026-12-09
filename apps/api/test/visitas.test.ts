import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntradaAuditoria, ResultadoInmueble, Visita } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
const registrar = (cuerpo: object) => prueba.como("campo").post("/api/v1/visitas").send(cuerpo);
const puntaje = async (id: string) => ((await prueba.como("planeacion").get("/api/v1/resultados").expect(200)).body as ResultadoInmueble[]).find((r) => r.id_inmueble === id)!.puntaje;

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("visitas de campo", () => {
  it("registra la visita a nombre de quien tiene la sesión, aunque el cuerpo diga otro", async () => {
    const r = await registrar({ id_inmueble: "INM-00004", estado_estructural: "Malo", observaciones: "  Grieta diagonal en el muro de la cocina  ", funcionario: "Otra persona" }).expect(201);
    const visita: Visita = r.body;
    expect(visita).toMatchObject({ id_visita: "VIS-00001", id_inmueble: "INM-00004", funcionario: "Campo (demo)", estado_estructural: "Malo", observaciones: "Grieta diagonal en el muro de la cocina" });
    expect(Number.isNaN(Date.parse(visita.fecha))).toBe(false);
  });

  it("el estado y las observaciones son opcionales", async () => {
    expect((await registrar({ id_inmueble: "INM-00005" }).expect(201)).body).toMatchObject({ id_visita: "VIS-00002", estado_estructural: null, observaciones: "" });
  });

  it("la visita no cambia el puntaje hasta una nueva carga", async () => {
    const antes = await puntaje("INM-00006");
    await registrar({ id_inmueble: "INM-00006", estado_estructural: "Bueno" }).expect(201);
    expect(await puntaje("INM-00006")).toBe(antes);
  });

  it("rechaza lo que no tiene sentido", async () => {
    await registrar({ id_inmueble: "INM-00004", estado_estructural: "Pésimo" }).expect(400);
    await registrar({ id_inmueble: "INM-00004", observaciones: "x".repeat(2001) }).expect(400);
    await registrar({}).expect(400);
    expect((await registrar({ id_inmueble: "INM-99999" }).expect(404)).body.error).toMatch(/INM-99999/);
  });

  it("campo y planeación las consultan, con filtro por funcionario; solo campo registra", async () => {
    const todas: Visita[] = (await prueba.como("planeacion").get("/api/v1/visitas").expect(200)).body;
    expect(todas.map((v) => v.id_visita)).toEqual(["VIS-00001", "VIS-00002", "VIS-00003"]);
    expect((await prueba.como("campo").get("/api/v1/visitas").query({ funcionario: "campo (DEMO)" }).expect(200)).body).toHaveLength(3);
    expect((await prueba.como("campo").get("/api/v1/visitas").query({ funcionario: "Nadie" }).expect(200)).body).toEqual([]);
    await prueba.como("planeacion").post("/api/v1/visitas").send({ id_inmueble: "INM-00004" }).expect(403);
    await prueba.como("admin_datos").get("/api/v1/visitas").expect(403);
    await prueba.publico().get("/api/v1/visitas").expect(401);
  });

  it("queda en la auditoría sin el texto de las observaciones", async () => {
    const auditoria: EntradaAuditoria[] = (await prueba.como("planeacion").get("/api/v1/auditoria").expect(200)).body;
    const visitas = auditoria.filter((e) => e.accion === "visita");
    expect(visitas.map((e) => e.detalle)).toEqual(["VIS-00003 a INM-00006: estado observado Bueno", "VIS-00002 a INM-00005: estado observado sin dato", "VIS-00001 a INM-00004: estado observado Malo"]);
    expect(visitas.every((e) => e.usuario === "Campo (demo)")).toBe(true);
    expect(JSON.stringify(auditoria)).not.toContain("Grieta");
  });
});
