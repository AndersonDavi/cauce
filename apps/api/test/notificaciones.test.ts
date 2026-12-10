import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EntradaAuditoria, Notificacion } from "@cauce/contrato";
import { leerCsv } from "../src/cleaning/referencia.js";
import { leerConfig } from "../src/config.js";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");
const csv = (nombre: string) => leerCsv(readFileSync(join(SAMPLE, nombre), "utf8"));

/** Hogares de ZI-01 que aceptaron avisos y prefieren SMS, según el sample. */
function hogaresSmsZI01(): string[] {
  const enZona = new Set(csv("inmuebles.csv").filter((i) => i.id_zona === "ZI-01").map((i) => i.id_inmueble));
  return csv("hogares.csv")
    .filter((h) => enZona.has(h.id_inmueble!) && h.acepta_notificaciones === "True" && h.canal_contacto_preferido === "SMS")
    .map((h) => h.id_hogar!);
}

describe("bandeja de avisos con canales simulados", () => {
  let prueba: Prueba;
  const planeacion = () => prueba.como("planeacion");
  const bandeja = async (): Promise<Notificacion[]> => (await planeacion().get("/api/v1/notificaciones").expect(200)).body;

  beforeAll(async () => {
    prueba = await crearPrueba();
  });
  afterAll(() => prueba.app.close());

  it("cada alerta de lluvia deja un borrador por WhatsApp, con el texto largo, una sola vez", async () => {
    const lista: Notificacion[] = (await prueba.como("campo").get("/api/v1/notificaciones").expect(200)).body;
    expect(lista).toHaveLength(10);
    expect(lista.every((n) => n.estado === "borrador" && n.origen === "alerta_lluvia" && n.tipo === "alerta_zona" && n.destino_enmascarado === "Toda la zona")).toBe(true);
    expect(new Set(lista.map((n) => n.canal))).toEqual(new Set(["whatsapp"]));
    expect(new Set(lista.map((n) => n.id_alerta)).size).toBe(10);
    const zi01 = lista.find((n) => n.id_zona === "ZI-01")!;
    expect(zi01.mensaje).toMatch(/San Isidro/);
    // Sin SMS, el texto es el largo: dice qué estación midió cuánta lluvia y contra qué umbral.
    expect(zi01.mensaje).toMatch(/midió .+ mm\/h de lluvia, por encima del umbral de .+ mm\/h/);
    expect(zi01.fecha).toBe("2026-09-16T14:00:00");
    // Pedir la bandeja otra vez no repite los borradores.
    expect(await bandeja()).toHaveLength(10);
  });

  it("un aviso a la zona escrito a mano queda como borrador", async () => {
    const r = await planeacion().post("/api/v1/notificaciones").send({ tipo: "alerta_zona", canal: "telegram", id_zona: "ZD-02", mensaje: "Simulacro de evacuación el sábado" }).expect(201);
    expect(r.body).toMatchObject({ id_notificacion: "NOT-00011", tipo: "alerta_zona", canal: "telegram", id_zona: "ZD-02", id_hogar: null, estado: "borrador", origen: "manual", destino_enmascarado: "Toda la zona" });
  });

  it("un aviso a hogares va solo a los que aceptaron y prefieren ese canal, con el teléfono enmascarado", async () => {
    const esperados = hogaresSmsZI01();
    expect(esperados.length).toBeGreaterThan(0);
    const antes = (await bandeja()).length;
    const r = await planeacion().post("/api/v1/notificaciones").send({ tipo: "hogar", canal: "sms", id_zona: "ZI-01", mensaje: "Revise el desagüe de su vivienda" }).expect(201);
    expect(r.body).toMatchObject({ tipo: "hogar", canal: "sms", estado: "borrador" });
    const nuevas = (await bandeja()).slice(antes);
    expect(nuevas.map((n) => n.id_hogar).sort()).toEqual([...esperados].sort());
    for (const n of nuevas) expect(n.destino_enmascarado).toMatch(/^\d{0,3}\*{3,}\d{0,4}$/);
  });

  it("rechaza lo que no se puede avisar", async () => {
    await planeacion().post("/api/v1/notificaciones").send({ tipo: "hogar", canal: "telegram", id_zona: "ZI-01", mensaje: "x" }).expect(400);
    await planeacion().post("/api/v1/notificaciones").send({ tipo: "alerta_zona", canal: "sms", id_zona: "ZI-01", mensaje: "   " }).expect(400);
    await planeacion().post("/api/v1/notificaciones").send({ tipo: "alerta_zona", canal: "fax", id_zona: "ZI-01", mensaje: "Hola" }).expect(400);
    expect((await planeacion().post("/api/v1/notificaciones").send({ tipo: "alerta_zona", canal: "sms", id_zona: "ZX-99", mensaje: "Hola" }).expect(404)).body.error).toMatch(/zona/);
    await prueba.como("campo").post("/api/v1/notificaciones").send({ tipo: "alerta_zona", canal: "sms", id_zona: "ZI-01", mensaje: "Hola" }).expect(403);
  });

  it("aprobar envía (aquí simulado), guarda quién y cuándo, y no se aprueba dos veces", async () => {
    const borrador = (await bandeja()).find((n) => n.id_zona === "ZI-01" && n.canal === "whatsapp" && n.origen === "alerta_lluvia")!;
    const r = await planeacion().post(`/api/v1/notificaciones/${borrador.id_notificacion}/aprobar`).send({ mensaje: "  Texto corregido para San Isidro  " }).expect(200);
    expect(r.body).toMatchObject({ id_notificacion: borrador.id_notificacion, estado: "simulada", mensaje: "Texto corregido para San Isidro", aprobada_por: "Planeación (demo)" });
    expect(Number.isNaN(Date.parse(r.body.fecha_aprobacion))).toBe(false);
    expect((await planeacion().post(`/api/v1/notificaciones/${borrador.id_notificacion}/aprobar`).send({}).expect(409)).body.error).toMatch(/ya fue aprobado/);
    await planeacion().post(`/api/v1/notificaciones/${borrador.id_notificacion}/descartar`).expect(409);
    await prueba.como("campo").post(`/api/v1/notificaciones/${borrador.id_notificacion}/aprobar`).send({}).expect(403);
  });

  it("descartar quita el borrador de la bandeja y ya no se puede aprobar", async () => {
    const borrador = (await bandeja()).find((n) => n.id_zona === "ZI-04" && n.canal === "whatsapp")!;
    await planeacion().post(`/api/v1/notificaciones/${borrador.id_notificacion}/descartar`).expect(204);
    expect((await bandeja()).some((n) => n.id_notificacion === borrador.id_notificacion)).toBe(false);
    expect((await planeacion().post(`/api/v1/notificaciones/${borrador.id_notificacion}/aprobar`).send({}).expect(409)).body.error).toMatch(/descartado/);
    await planeacion().post("/api/v1/notificaciones/NOT-99999/descartar").expect(404);
  });

  it("todo queda en la auditoría, sin teléfonos ni datos de hogares", async () => {
    const auditoria: EntradaAuditoria[] = (await planeacion().get("/api/v1/auditoria").expect(200)).body;
    const avisos = auditoria.filter((e) => e.accion === "notificacion");
    expect(avisos.map((e) => e.detalle)).toEqual([
      expect.stringMatching(/^NOT-\d{5} descartada: a toda la zona ZI-04 por whatsapp$/),
      expect.stringMatching(/^NOT-\d{5} aprobada: a toda la zona ZI-01 por whatsapp, simulada$/),
      "10 borradores por 10 alertas de lluvia, por aprobar",
    ]);
    expect(avisos.at(-1)!.usuario).toBe("sistema");
    expect(JSON.stringify(auditoria)).not.toMatch(/HOG-|\*\*\*/);
  });
});

describe("Telegram y correo reales", () => {
  let prueba: Prueba;
  const llamadas: { url: string; init: RequestInit }[] = [];
  let respuesta = 200;

  beforeAll(async () => {
    // Nada sale a internet: fetch se reemplaza y se anota cada llamada.
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      llamadas.push({ url: String(url), init: init ?? {} });
      return new Response("{}", { status: respuesta });
    });
    prueba = await crearPrueba({ TELEGRAM_BOT_TOKEN: "token-de-prueba", TELEGRAM_CHAT_ID: "-1001234", BREVO_API_KEY: "clave-de-prueba", CORREO_REMITENTE: "cauce@ejemplo.test", CORREO_DESTINO: "avisos@ejemplo.test" });
  });
  afterEach(() => {
    llamadas.length = 0;
    respuesta = 200;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await prueba.app.close();
  });

  /** Telegram, correo y SMS ya no salen de las alertas: se prueban con un aviso a la zona escrito a mano. */
  const borradorDe = async (canal: string): Promise<Notificacion> =>
    (await prueba.como("planeacion").post("/api/v1/notificaciones").send({ tipo: "alerta_zona", canal, id_zona: "ZI-01", mensaje: `Aviso de prueba por ${canal}` }).expect(201)).body;

  it("aunque Telegram y correo estén configurados, las alertas dejan solo borradores de WhatsApp", async () => {
    const lista: Notificacion[] = (await prueba.como("planeacion").get("/api/v1/notificaciones").expect(200)).body;
    expect(lista).toHaveLength(10);
    expect(new Set(lista.map((n) => n.canal))).toEqual(new Set(["whatsapp"]));
  });

  it("Telegram sale al chat configurado con el texto aprobado", async () => {
    const n = await borradorDe("telegram");
    const r = await prueba.como("planeacion").post(`/api/v1/notificaciones/${n.id_notificacion}/aprobar`).send({}).expect(200);
    expect(r.body.estado).toBe("enviada");
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]!.url).toBe("https://api.telegram.org/bottoken-de-prueba/sendMessage");
    expect(JSON.parse(String(llamadas[0]!.init.body))).toEqual({ chat_id: "-1001234", text: n.mensaje });
    // El token no aparece en la respuesta.
    expect(JSON.stringify(r.body)).not.toContain("token-de-prueba");
  });

  it("el correo sale por Brevo al buzón de prueba, con asunto", async () => {
    const n = await borradorDe("correo");
    const r = await prueba.como("planeacion").post(`/api/v1/notificaciones/${n.id_notificacion}/aprobar`).send({}).expect(200);
    expect(r.body.estado).toBe("enviada");
    expect(llamadas[0]!.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((llamadas[0]!.init.headers as Record<string, string>)["api-key"]).toBe("clave-de-prueba");
    const cuerpo = JSON.parse(String(llamadas[0]!.init.body));
    expect(cuerpo).toMatchObject({ sender: { email: "cauce@ejemplo.test" }, to: [{ email: "avisos@ejemplo.test" }], textContent: n.mensaje });
    expect(cuerpo.subject).toMatch(/^Alerta de /);
  });

  it("si el servicio falla queda como fallida; SMS y avisos a hogares nunca salen a internet", async () => {
    respuesta = 500;
    const n = await borradorDe("telegram");
    expect((await prueba.como("planeacion").post(`/api/v1/notificaciones/${n.id_notificacion}/aprobar`).send({}).expect(200)).body.estado).toBe("fallida");

    llamadas.length = 0;
    const sms = await borradorDe("sms");
    expect((await prueba.como("planeacion").post(`/api/v1/notificaciones/${sms.id_notificacion}/aprobar`).send({}).expect(200)).body.estado).toBe("simulada");
    await prueba.como("planeacion").post("/api/v1/notificaciones").send({ tipo: "hogar", canal: "sms", id_zona: "ZI-01", mensaje: "Aviso de prueba" }).expect(201);
    const hogar = ((await prueba.como("planeacion").get("/api/v1/notificaciones").expect(200)).body as Notificacion[]).find((x) => x.tipo === "hogar")!;
    expect((await prueba.como("planeacion").post(`/api/v1/notificaciones/${hogar.id_notificacion}/aprobar`).send({}).expect(200)).body.estado).toBe("simulada");
    expect(llamadas).toEqual([]);
  });
});

describe("WhatsApp real (Cloud API de Meta)", () => {
  let prueba: Prueba;
  const llamadas: { url: string; init: RequestInit }[] = [];
  let respuestas: number[] = [];

  beforeAll(async () => {
    // Nada sale a internet: fetch se reemplaza y se anota cada llamada.
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      llamadas.push({ url: String(url), init: init ?? {} });
      return new Response("{}", { status: respuestas.shift() ?? 200 });
    });
    prueba = await crearPrueba({ WHATSAPP_TOKEN: "token-meta-de-prueba", WHATSAPP_PHONE_NUMBER_ID: "1098765", WHATSAPP_DESTINOS: "+57 300 111 2222, 573003334444" });
  });
  afterEach(() => {
    llamadas.length = 0;
    respuestas = [];
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await prueba.app.close();
  });

  const bandeja = async (): Promise<Notificacion[]> => (await prueba.como("planeacion").get("/api/v1/notificaciones").expect(200)).body;
  const borradorWhatsapp = async (): Promise<Notificacion> => (await bandeja()).find((n) => n.canal === "whatsapp" && n.estado === "borrador")!;

  it("cada alerta deja un solo borrador de WhatsApp, aunque el canal salga de verdad", async () => {
    const lista = await bandeja();
    expect(lista).toHaveLength(10);
    expect(lista.every((n) => n.canal === "whatsapp")).toBe(true);
  });

  it("sale a cada número de prueba, con el asunto en negrita y sin el token en la respuesta", async () => {
    const n = await borradorWhatsapp();
    const r = await prueba.como("planeacion").post(`/api/v1/notificaciones/${n.id_notificacion}/aprobar`).send({}).expect(200);
    expect(r.body.estado).toBe("enviada");
    expect(llamadas.map((l) => l.url)).toEqual(["https://graph.facebook.com/v23.0/1098765/messages", "https://graph.facebook.com/v23.0/1098765/messages"]);
    expect((llamadas[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer token-meta-de-prueba");
    const cuerpos = llamadas.map((l) => JSON.parse(String(l.init.body)));
    expect(cuerpos.map((c) => c.to)).toEqual(["573001112222", "573003334444"]);
    expect(cuerpos[0]).toMatchObject({ messaging_product: "whatsapp", type: "text" });
    expect(cuerpos[0].text.body).toMatch(/^\*Alerta de .+\*\n\n/);
    expect(cuerpos[0].text.body.endsWith(n.mensaje)).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain("token-meta-de-prueba");
  });

  it("basta con que Meta acepte un número; si rechaza todos, queda fallida", async () => {
    respuestas = [500, 200];
    expect((await prueba.como("planeacion").post(`/api/v1/notificaciones/${(await borradorWhatsapp()).id_notificacion}/aprobar`).send({}).expect(200)).body.estado).toBe("enviada");
    respuestas = [401, 401];
    expect((await prueba.como("planeacion").post(`/api/v1/notificaciones/${(await borradorWhatsapp()).id_notificacion}/aprobar`).send({}).expect(200)).body.estado).toBe("fallida");
  });

  it("un aviso de WhatsApp a hogares nunca sale a internet", async () => {
    await prueba.como("planeacion").post("/api/v1/notificaciones").send({ tipo: "hogar", canal: "whatsapp", id_zona: "ZI-01", mensaje: "Aviso de prueba" }).expect(201);
    const hogar = (await bandeja()).find((x) => x.tipo === "hogar")!;
    expect((await prueba.como("planeacion").post(`/api/v1/notificaciones/${hogar.id_notificacion}/aprobar`).send({}).expect(200)).body.estado).toBe("simulada");
    expect(llamadas).toEqual([]);
  });
});

describe("configuración de WhatsApp", () => {
  it("sin alguna de las tres variables el canal queda simulado", () => {
    expect(leerConfig({ WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1" }).whatsapp).toBeNull();
    expect(leerConfig({ WHATSAPP_TOKEN: "t", WHATSAPP_DESTINOS: "573001112222" }).whatsapp).toBeNull();
  });

  it("limpia los números, quita repetidos y no arranca con uno que no se entiende", () => {
    const w = leerConfig({ WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_DESTINOS: "+57 (300) 111-2222, 573001112222", WHATSAPP_API_VERSION: "v24.0" }).whatsapp;
    expect(w).toEqual({ token: "t", idNumero: "1", destinos: ["573001112222"], version: "v24.0" });
    expect(() => leerConfig({ WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_DESTINOS: "300-abc" })).toThrow(/WHATSAPP_DESTINOS/);
  });
});
