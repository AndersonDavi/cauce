import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Hogar, Inmueble, ZonasGeoJSON } from "@cauce/contrato";
import { QvacCliente } from "../src/ai/qvac.cliente.js";
import { cifrasDe } from "../src/ai/revision.js";
import { crearPrueba, datosInternos, type Prueba } from "./ayudas.js";

const RUTA = "/api/v1/ia/redactar";
const TOKEN = "token-de-prueba";
const TEXTO_DEL_MODELO = "Texto redactado por el modelo de prueba, sin cifras propias.";
const HOGAR_QUE_ACEPTA = "HOG-00001";
const HOGAR_QUE_NO_ACEPTA = "HOG-00002";

/** Un servidor de inferencia de mentira en 127.0.0.1, con la misma forma que el de QVAC. */
const qvac = {
  servidor: null as Server | null,
  url: "",
  /** Qué responde: un texto, o una lista de códigos HTTP que se van gastando antes de responder bien. */
  texto: TEXTO_DEL_MODELO,
  fallos: [] as number[],
  peticiones: [] as { autorizacion: string | undefined; cuerpo: { model?: string; messages: { role: string; content: string }[] } }[],
};

let conQvac: Prueba;
let sinQvac: Prueba;
let idZona: string;

beforeAll(async () => {
  qvac.servidor = createServer((peticion, respuesta) => {
    let crudo = "";
    peticion.on("data", (trozo) => (crudo += trozo));
    peticion.on("end", () => {
      qvac.peticiones.push({ autorizacion: peticion.headers.authorization, cuerpo: JSON.parse(crudo) });
      const fallo = qvac.fallos.shift();
      if (fallo) {
        respuesta.writeHead(fallo, { "Content-Type": "application/json" }).end(JSON.stringify({ error: { code: fallo, message: "The server is busy, try again later" } }));
        return;
      }
      respuesta
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ choices: [{ finish_reason: "stop", index: 0, message: { role: "assistant", content: qvac.texto, reasoning_content: "razonamiento que no se muestra: 99999" } }], model: "modelo-de-prueba" }));
    });
  });
  await new Promise<void>((listo) => qvac.servidor!.listen(0, "127.0.0.1", listo));
  qvac.url = `http://127.0.0.1:${(qvac.servidor.address() as AddressInfo).port}`;

  conQvac = await crearPrueba({ QVAC_URL: qvac.url, QVAC_API_KEY: TOKEN, QVAC_MODELO: "modelo-de-prueba" });
  conQvac.app.get(QvacCliente).tiempos = { limiteMs: 2_000, intentos: 2, esperaMs: 5 };
  sinQvac = await crearPrueba();

  const zonas: ZonasGeoJSON = (await sinQvac.como("planeacion").get("/api/v1/zonas").expect(200)).body;
  idZona = zonas.features[0]!.properties.id_zona;
});

afterAll(async () => {
  await conQvac.app.close();
  await sinQvac.app.close();
  await new Promise((listo) => qvac.servidor!.close(listo));
});

beforeEach(() => {
  qvac.texto = TEXTO_DEL_MODELO;
  qvac.fallos = [];
  qvac.peticiones = [];
});

const redactar = (en: Prueba, cuerpo: object, rol: "planeacion" | "campo" | "admin_datos" = "planeacion") => en.como(rol).post(RUTA).send(cuerpo);

describe("quién puede redactar", () => {
  it("pide sesión y solo deja a planeación y campo, como dice el contrato", async () => {
    await sinQvac.publico().post(RUTA).send({ tipo: "zona", id: idZona }).expect(401);
    await redactar(sinQvac, { tipo: "zona", id: idZona }, "admin_datos").expect(403);
    await redactar(sinQvac, { tipo: "zona", id: idZona }, "planeacion").expect(200);
    await redactar(sinQvac, { tipo: "zona", id: idZona }, "campo").expect(200);
  });

  it("rechaza un cuerpo incompleto, un tipo o un canal desconocidos", async () => {
    for (const cuerpo of [{}, { tipo: "zona" }, { tipo: "poema", id: idZona }, { tipo: "mensaje", id: idZona, canal: "paloma" }]) {
      const r = await redactar(sinQvac, cuerpo).expect(400);
      expect(r.body.error).toMatch(/tipo/);
    }
  });

  it("responde 404 si la zona o el hogar no existen", async () => {
    await redactar(sinQvac, { tipo: "zona", id: "ZX-99" }).expect(404);
    await redactar(sinQvac, { tipo: "mensaje", id: "HOG-99999" }).expect(404);
    await redactar(sinQvac, { tipo: "mensaje", id: "NADA" }).expect(404);
  });
});

describe("sin QVAC configurado", () => {
  it("la zona sale de la plantilla, con las cifras del modelo", async () => {
    const r = await redactar(sinQvac, { tipo: "zona", id: idZona }).expect(200);
    expect(r.body.fuente).toBe("plantilla");
    expect(r.body.texto).toContain(idZona);
    expect(r.body.texto).toMatch(/riesgo crítico/);

    const resultados: { nivel: string; id_inmueble: string }[] = (await sinQvac.como("planeacion").get("/api/v1/resultados").query({ id_zona: idZona }).expect(200)).body;
    const criticos = resultados.filter((x) => x.nivel === "critico").length;
    expect(cifrasDe(r.body.texto)).toContain(criticos);
  });

  it("ya no redacta fichas de familia: los datos de un hogar no se le pasan al modelo", async () => {
    const r = await redactar(sinQvac, { tipo: "ficha_familia", id: HOGAR_QUE_ACEPTA }, "campo").expect(400);
    expect(r.body.error).toMatch(/zona o mensaje/);
  });

  it("el mensaje a un hogar no trae nada de las personas que lo forman", async () => {
    const r = await redactar(sinQvac, { tipo: "mensaje", id: HOGAR_QUE_ACEPTA, canal: "whatsapp" }, "campo").expect(200);
    expect(r.body.fuente).toBe("plantilla");
    expect(r.body.texto).toMatch(/el riesgo de su vivienda es (bajo|medio|alto|crítico)/);
    expect(r.body.texto).not.toMatch(/HOG-|INM-|\*\*\*|\d+ personas?|menores|adultos mayores|discapacidad|SISBÉN|arriendo/i);
  });

  it("un SMS cabe en 160 caracteres en todas las zonas", async () => {
    const zonas: ZonasGeoJSON = (await sinQvac.como("planeacion").get("/api/v1/zonas").expect(200)).body;
    const ids = [...new Set(zonas.features.map((f) => f.properties.id_zona))];
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) {
      const r = await redactar(sinQvac, { tipo: "mensaje", id, canal: "sms" }).expect(200);
      expect(r.body.texto.length).toBeLessThanOrEqual(160);
      expect(r.body.texto).toContain("123");
    }
  });

  it("no redacta un mensaje para un hogar que no aceptó notificaciones", async () => {
    await redactar(sinQvac, { tipo: "mensaje", id: HOGAR_QUE_ACEPTA, canal: "whatsapp" }).expect(200);
    const r = await redactar(sinQvac, { tipo: "mensaje", id: HOGAR_QUE_NO_ACEPTA, canal: "whatsapp" }).expect(409);
    expect(r.body.error).toMatch(/notificaciones/);
  });
});

describe("con QVAC", () => {
  it("devuelve el texto del modelo y le manda el token, el modelo y los datos de la zona", async () => {
    const r = await redactar(conQvac, { tipo: "zona", id: idZona }).expect(200);
    expect(r.body).toEqual({ texto: TEXTO_DEL_MODELO, fuente: "qvac" });

    expect(qvac.peticiones).toHaveLength(1);
    const { autorizacion, cuerpo } = qvac.peticiones[0]!;
    expect(autorizacion).toBe(`Bearer ${TOKEN}`);
    expect(cuerpo.model).toBe("modelo-de-prueba");
    expect(cuerpo.messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(cuerpo.messages[1]!.content).toContain(idZona);
  });

  it("no vuelve a preguntar por lo mismo", async () => {
    await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "telegram" }).expect(200);
    const r = await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "telegram" }).expect(200);
    expect(r.body.fuente).toBe("qvac");
    expect(qvac.peticiones).toHaveLength(1);
  });

  it("al servidor no le llegan identificadores, dirección ni teléfono del hogar", async () => {
    // Los hogares no salen por la API: se toman de adentro para revisar que tampoco le lleguen al modelo.
    const internos = await datosInternos(conQvac);
    const ficha: { inmueble: Inmueble; hogares: Hogar[] } = {
      inmueble: internos.inmuebles.find((i) => i.id_inmueble === "INM-00001")!,
      hogares: internos.hogares.filter((h) => h.id_inmueble === "INM-00001"),
    };
    const hogar = ficha.hogares.find((h) => h.id_hogar === HOGAR_QUE_ACEPTA)!;

    await redactar(conQvac, { tipo: "mensaje", id: HOGAR_QUE_ACEPTA, canal: "llamada" }, "campo").expect(200);
    await redactar(conQvac, { tipo: "mensaje", id: HOGAR_QUE_ACEPTA, canal: "sms" }).expect(200);
    expect(qvac.peticiones).toHaveLength(2);
    const enviado = JSON.stringify(qvac.peticiones.map((p) => p.cuerpo));
    for (const privado of [hogar.id_hogar, ficha.inmueble.id_inmueble, ficha.inmueble.direccion_aprox, hogar.telefono_enmascarado, hogar.tenencia, `SISBÉN`, hogar.canal_contacto_preferido]) {
      expect(privado).toBeTruthy();
      expect(enviado).not.toContain(privado);
    }
    // Ni cuántas personas son.
    expect(enviado).not.toMatch(/\d+ personas?\b|menores de 5|adultos? mayor/);
  });

  it("si el modelo escribe una cifra que no estaba en los datos, sale la plantilla", async () => {
    qvac.texto = "En esta zona viven 987.654 personas y debe atenderse primero.";
    const r = await redactar(conQvac, { tipo: "zona", id: "ZD-01" }, "campo").expect(200);
    expect(r.body.fuente).toBe("plantilla");
    expect(r.body.texto).not.toContain("987");
  });

  it("si el modelo se pasa del largo de un SMS, sale la plantilla", async () => {
    qvac.texto = "Mensaje preventivo demasiado largo. ".repeat(8);
    const r = await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "sms" }).expect(200);
    expect(r.body.fuente).toBe("plantilla");
    expect(r.body.texto.length).toBeLessThanOrEqual(160);
  });

  it("quita el formato que agrega el modelo", async () => {
    qvac.texto = "**Aviso:** la zona debe atenderse pronto por su nivel de riesgo.";
    const r = await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "correo" }).expect(200);
    expect(r.body).toEqual({ texto: "Aviso: la zona debe atenderse pronto por su nivel de riesgo.", fuente: "qvac" });
  });

  it("reintenta si el servidor está ocupado", async () => {
    qvac.fallos = [503];
    const r = await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "whatsapp" }).expect(200);
    expect(r.body.fuente).toBe("qvac");
    expect(qvac.peticiones).toHaveLength(2);
  });

  it("si sigue ocupado o rechaza el token, sale la plantilla y la API no falla", async () => {
    qvac.fallos = [503, 503];
    const ocupado = await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "llamada" }).expect(200);
    expect(ocupado.body.fuente).toBe("plantilla");
    expect(qvac.peticiones).toHaveLength(2);

    qvac.fallos = [401];
    const rechazado = await redactar(conQvac, { tipo: "mensaje", id: idZona, canal: "llamada" }).expect(200);
    expect(rechazado.body.fuente).toBe("plantilla");
    // Un token rechazado no se reintenta.
    expect(qvac.peticiones).toHaveLength(3);
  });

  it("si el servidor no existe, sale la plantilla", async () => {
    const caido = await crearPrueba({ QVAC_URL: "http://127.0.0.1:9", QVAC_API_KEY: TOKEN });
    caido.app.get(QvacCliente).tiempos = { limiteMs: 1_000, intentos: 1, esperaMs: 0 };
    const r = await redactar(caido, { tipo: "zona", id: idZona }).expect(200);
    expect(r.body.fuente).toBe("plantilla");
    await caido.app.close();
  });
});

describe("QVAC en local (QVAC_SIN_RAZONAR y QVAC_LIMITE_S)", () => {
  it("con QVAC_SIN_RAZONAR=1 agrega /no_think al mensaje de sistema; sin la variable, no", async () => {
    // Otra zona: la de siempre ya quedó redactada (en caché) en las pruebas de arriba.
    const zonas: ZonasGeoJSON = (await conQvac.como("planeacion").get("/api/v1/zonas").expect(200)).body;
    const otra = zonas.features.map((f) => f.properties.id_zona).filter((z) => z !== idZona).at(-1)!;
    await redactar(conQvac, { tipo: "zona", id: otra }).expect(200);
    const normal = qvac.peticiones.at(-1)!.cuerpo.messages.find((m) => m.role === "system")!;
    expect(normal.content).not.toMatch(/\/no_think/);

    const local = await crearPrueba({ QVAC_URL: qvac.url, QVAC_API_KEY: TOKEN, QVAC_SIN_RAZONAR: "1", QVAC_LIMITE_S: "120" });
    try {
      expect(local.app.get(QvacCliente).tiempos.limiteMs).toBe(120_000);
      await redactar(local, { tipo: "zona", id: idZona }).expect(200);
      const mensajes = qvac.peticiones.at(-1)!.cuerpo.messages;
      expect(mensajes.find((m) => m.role === "system")!.content).toMatch(/\n\/no_think$/);
      expect(mensajes.filter((m) => m.role !== "system").some((m) => /no_think/.test(m.content))).toBe(false);
    } finally {
      await local.app.close();
    }
  });
});
