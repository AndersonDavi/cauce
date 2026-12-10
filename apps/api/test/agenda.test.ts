import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EntradaAuditoria, VisitaProgramada } from "@cauce/contrato";
import { hoyColombia } from "../src/visits/visitas.tipos.js";
import { crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
const hoy = hoyColombia();
const manana = hoyColombia(new Date(Date.now() + 86_400_000));
const programar = (rol: "campo" | "planeacion", cuerpo: object) => prueba.como(rol).post("/api/v1/visitas/agenda").send(cuerpo);
const agenda = async (q = "") => (await prueba.como("planeacion").get(`/api/v1/visitas/agenda${q}`).expect(200)).body as VisitaProgramada[];

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("agenda de visitas", () => {
  it("el funcionario de campo programa para sí, aunque el cuerpo diga otro", async () => {
    const p = (await programar("campo", { id_inmueble: "INM-00010", fecha: manana, funcionario: "Otra persona" }).expect(201)).body as VisitaProgramada;
    expect(p).toMatchObject({ id_inmueble: "INM-00010", funcionario: "Campo (demo)", fecha: manana, programada_por: "Campo (demo)", id_visita: null });
  });

  it("planeación programa para un funcionario y tiene que decir cuál", async () => {
    await programar("planeacion", { id_inmueble: "INM-00011", fecha: hoy }).expect(400);
    const p = (await programar("planeacion", { id_inmueble: "INM-00011", fecha: hoy, funcionario: "Campo (demo)" }).expect(201)).body as VisitaProgramada;
    expect(p).toMatchObject({ funcionario: "Campo (demo)", programada_por: "Planeación (demo)" });
  });

  it("lista los funcionarios de campo con acceso, solo nombre y foto; no se agenda a quien no lo es", async () => {
    const lista = (await prueba.como("planeacion").get("/api/v1/visitas/funcionarios").expect(200)).body;
    expect(lista).toEqual([{ id_usuario: expect.any(String), nombre: "Campo (demo)", foto_url: null }]);
    expect((await programar("planeacion", { id_inmueble: "INM-00014", fecha: hoy, funcionario: "Planeación (demo)" }).expect(400)).body.error).toMatch(/no es un funcionario de campo/);
    await prueba.como("admin_datos").get("/api/v1/visitas/funcionarios").expect(403);
  });

  it("rechaza fechas pasadas o muy lejanas, inmuebles que no existen y el mismo inmueble dos veces", async () => {
    await programar("campo", { id_inmueble: "INM-00012", fecha: "2020-01-01" }).expect(400);
    await programar("campo", { id_inmueble: "INM-00012", fecha: "2099-01-01" }).expect(400);
    await programar("campo", { id_inmueble: "INM-00012", fecha: "mañana" }).expect(400);
    await programar("campo", { id_inmueble: "NO-EXISTE", fecha: hoy }).expect(404);
    expect((await programar("campo", { id_inmueble: "INM-00010", fecha: hoy }).expect(409)).body.error).toMatch(/ya está en la agenda/);
  });

  it("va por día y se cumple sola al registrar la visita", async () => {
    const antes = await agenda("?funcionario=campo (demo)");
    expect(antes.map((p) => p.fecha)).toEqual([...antes.map((p) => p.fecha)].sort());
    await prueba.como("campo").post("/api/v1/visitas").send({ id_inmueble: "INM-00011", estado_estructural: "Malo" }).expect(201);
    const despues = await agenda();
    expect(despues.find((p) => p.id_inmueble === "INM-00011")!.id_visita).toMatch(/^VIS-/);
    expect(despues.find((p) => p.id_inmueble === "INM-00010")!.id_visita).toBeNull();
    // Ya hecha, se puede volver a programar ese inmueble.
    await programar("campo", { id_inmueble: "INM-00011", fecha: manana }).expect(201);
  });

  it("se quita una pendiente; una hecha no", async () => {
    const lista = await agenda();
    const hecha = lista.find((p) => p.id_visita)!;
    const pendiente = lista.find((p) => p.id_inmueble === "INM-00010")!;
    await prueba.como("campo").delete(`/api/v1/visitas/agenda/${hecha.id_programada}`).expect(409);
    await prueba.como("campo").delete(`/api/v1/visitas/agenda/${pendiente.id_programada}`).expect(204);
    await prueba.como("campo").delete(`/api/v1/visitas/agenda/${pendiente.id_programada}`).expect(404);
    expect((await agenda()).some((p) => p.id_programada === pendiente.id_programada)).toBe(false);
  });

  it("datos no programa ni consulta; queda en la auditoría", async () => {
    await prueba.como("admin_datos").get("/api/v1/visitas/agenda").expect(403);
    await prueba.como("admin_datos").post("/api/v1/visitas/agenda").send({ id_inmueble: "INM-00013", fecha: hoy }).expect(403);
    const auditoria = (await prueba.como("planeacion").get("/api/v1/auditoria").expect(200)).body as EntradaAuditoria[];
    expect(auditoria.some((e) => e.detalle.startsWith("Programó INM-00010 para Campo (demo)"))).toBe(true);
    expect(auditoria.some((e) => e.detalle.startsWith("Quitó de la agenda INM-00010"))).toBe(true);
  });
});
