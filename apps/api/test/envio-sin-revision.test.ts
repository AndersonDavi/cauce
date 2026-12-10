import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AlertaLluvia, EntradaAuditoria, Notificacion } from "@cauce/contrato";
import { SIN_REVISION } from "../src/notifications/notificaciones.service.js";
import { crearPrueba, type Prueba } from "./ayudas.js";

const delSimulacro = (lista: Notificacion[], a: AlertaLluvia) => lista.filter((n) => n.id_alerta === a.id_alerta);

describe("simulacro y envío sin revisión a los 10 minutos", () => {
  let prueba: Prueba;
  const planeacion = () => prueba.como("planeacion");
  const bandeja = async (): Promise<Notificacion[]> => (await planeacion().get("/api/v1/notificaciones").expect(200)).body;
  beforeAll(async () => {
    prueba = await crearPrueba();
  });
  afterAll(() => prueba.app.close());

  it("las alertas viejas del sample esperan a una persona: no salen solas", async () => {
    const lista = await bandeja();
    expect(lista.length).toBeGreaterThan(0);
    expect(lista.every((n) => n.sale_solo === null)).toBe(true);
  });

  it("el simulacro crea una alerta de ahora en la zona, 1,4 veces su umbral, con borradores que salen solos en 10 min", async () => {
    const antes = Date.now();
    const a: AlertaLluvia = (await planeacion().post("/api/v1/alertas/simular").send({ id_zona: "ZI-01" }).expect(201)).body;
    expect(a).toMatchObject({ id_zona: "ZI-01", id_estacion: "EST-02", umbral_mm_h: 25, lluvia_mm_h: 35, simulada: true });
    expect((await prueba.publico().get("/api/v1/alertas").expect(200)).body[0]).toEqual(a);

    const borradores = delSimulacro(await bandeja(), a);
    expect(borradores.map((n) => n.canal).sort()).toEqual(["sms", "whatsapp"]);
    for (const n of borradores) {
      expect(n.estado).toBe("borrador");
      const sale = Date.parse(n.sale_solo!);
      expect(sale - antes).toBeGreaterThanOrEqual(10 * 60_000 - 1000);
      expect(sale - antes).toBeLessThan(10 * 60_000 + 5000);
    }
  });

  it("si una persona aprueba o descarta un borrador, los otros de la misma alerta ya no salen solos", async () => {
    const a: AlertaLluvia = (await planeacion().post("/api/v1/alertas/simular").send({ id_zona: "ZI-04" }).expect(201)).body;
    const [uno] = delSimulacro(await bandeja(), a);
    await planeacion().post(`/api/v1/notificaciones/${uno!.id_notificacion}/aprobar`).send({}).expect(200);
    const resto = delSimulacro(await bandeja(), a).filter((n) => n.id_notificacion !== uno!.id_notificacion);
    expect(resto.length).toBeGreaterThan(0);
    expect(resto.every((n) => n.estado === "borrador" && n.sale_solo === null)).toBe(true);
  });

  it("solo planeación simula; una zona que no existe da 404", async () => {
    await prueba.como("campo").post("/api/v1/alertas/simular").send({ id_zona: "ZI-01" }).expect(403);
    await prueba.publico().post("/api/v1/alertas/simular").send({ id_zona: "ZI-01" }).expect(401);
    await planeacion().post("/api/v1/alertas/simular").send({ id_zona: "ZZ-99" }).expect(404);
    await planeacion().post("/api/v1/alertas/simular").send({}).expect(400);
  });
});

describe("cuando vence el plazo", () => {
  let prueba: Prueba;
  const planeacion = () => prueba.como("planeacion");
  const bandeja = async (): Promise<Notificacion[]> => (await planeacion().get("/api/v1/notificaciones").expect(200)).body;
  beforeAll(async () => {
    // Plazo cero: el borrador ya está vencido la próxima vez que se mira la bandeja.
    prueba = await crearPrueba({ ENVIO_SIN_REVISION_MIN: "0" });
  });
  afterAll(() => prueba.app.close());

  let enviados: Notificacion[] = [];
  it("los avisos a la zona salen solos, marcados «sin revisión» y en la auditoría", async () => {
    const a: AlertaLluvia = (await planeacion().post("/api/v1/alertas/simular").send({ id_zona: "ZI-01" }).expect(201)).body;
    enviados = delSimulacro(await bandeja(), a);
    expect(enviados).toHaveLength(2);
    for (const n of enviados) {
      // Sin Telegram ni correo configurados, SMS y WhatsApp quedan simulados.
      expect(n).toMatchObject({ estado: "simulada", sin_revision: true, aprobada_por: SIN_REVISION, tipo: "alerta_zona" });
      expect(n.fecha_aprobacion).toBeTruthy();
    }
    const auditoria: EntradaAuditoria[] = (await planeacion().get("/api/v1/auditoria").expect(200)).body;
    expect(auditoria.filter((e) => e.detalle.includes("salió sin revisión"))).toHaveLength(2);
    expect(auditoria.some((e) => e.detalle.startsWith("simulacro de lluvia en ZI-01"))).toBe(true);
  });

  it("un aviso enviado que resultó falso se aclara: mismo canal y zona, mensaje que levanta la alerta", async () => {
    const original = enviados.find((n) => n.canal === "whatsapp")!;
    const aclaracion: Notificacion = (await planeacion().post(`/api/v1/notificaciones/${original.id_notificacion}/aclarar`).send({}).expect(200)).body;
    expect(aclaracion).toMatchObject({ origen: "aclaracion", aclara: original.id_notificacion, canal: "whatsapp", id_zona: "ZI-01", estado: "simulada", tipo: "alerta_zona" });
    expect(aclaracion.mensaje).toMatch(/se levanta la alerta en .*San Isidro/i);
    const lista = await bandeja();
    expect(lista.find((n) => n.id_notificacion === original.id_notificacion)?.aclarado_por).toBe(aclaracion.id_notificacion);
    // Una sola aclaración por aviso; con texto propio también se puede.
    await planeacion().post(`/api/v1/notificaciones/${original.id_notificacion}/aclarar`).send({}).expect(409);
    const otro = enviados.find((n) => n.canal === "sms")!;
    const propia: Notificacion = (await planeacion().post(`/api/v1/notificaciones/${otro.id_notificacion}/aclarar`).send({ mensaje: "Falsa alarma en San Isidro." }).expect(200)).body;
    expect(propia.mensaje).toBe("Falsa alarma en San Isidro.");
  });

  it("no se aclara un borrador ni un aviso a hogares; campo no aclara", async () => {
    const borrador = (await bandeja()).find((n) => n.estado === "borrador")!;
    await planeacion().post(`/api/v1/notificaciones/${borrador.id_notificacion}/aclarar`).send({}).expect(409);
    await prueba.como("campo").post(`/api/v1/notificaciones/${enviados[0]!.id_notificacion}/aclarar`).send({}).expect(403);
    await planeacion().post("/api/v1/notificaciones/NOT-99999/aclarar").send({}).expect(404);
  });
});

describe("apagado (ENVIO_SIN_REVISION_MIN=no)", () => {
  let prueba: Prueba;
  beforeAll(async () => {
    prueba = await crearPrueba({ ENVIO_SIN_REVISION_MIN: "no" });
  });
  afterAll(() => prueba.app.close());

  it("el simulacro deja borradores que esperan a una persona", async () => {
    const a: AlertaLluvia = (await prueba.como("planeacion").post("/api/v1/alertas/simular").send({ id_zona: "ZI-01" }).expect(201)).body;
    const lista: Notificacion[] = (await prueba.como("planeacion").get("/api/v1/notificaciones").expect(200)).body;
    const suyos = delSimulacro(lista, a);
    expect(suyos).toHaveLength(2);
    expect(suyos.every((n) => n.estado === "borrador" && n.sale_solo === null)).toBe(true);
  });
});
