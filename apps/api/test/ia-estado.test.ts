// GET /ia/estado con un servidor de QVAC de prueba que contesta como llama.cpp (usage y timings).

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EstadoIA } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";
import { ubicacionQvac } from "../src/ai/qvac.cliente.js";

const TOKEN = "token-secreto-de-prueba";
const servidor: { http?: Server; modelos: number; autorizaciones: (string | undefined)[] } = { modelos: 0, autorizaciones: [] };

let conQvac: Prueba;
let sinQvac: Prueba;

beforeAll(async () => {
  servidor.http = createServer((peticion, respuesta) => {
    servidor.autorizaciones.push(peticion.headers.authorization);
    respuesta.setHeader("Content-Type", "application/json");
    if (peticion.method === "GET" && peticion.url === "/v1/models") {
      servidor.modelos++;
      respuesta.end(JSON.stringify({ object: "list", data: [{ id: "qwen4-mtp", object: "model", owned_by: "llamacpp" }] }));
      return;
    }
    peticion.resume();
    peticion.on("end", () =>
      respuesta.end(
        JSON.stringify({
          model: "qwen4-mtp",
          choices: [{ finish_reason: "stop", message: { role: "assistant", content: "Texto de la zona que no debe salir en el estado." } }],
          usage: { prompt_tokens: 29, completion_tokens: 20 },
          timings: { prompt_ms: 82.5, predicted_ms: 1277.6, predicted_per_second: 256.43 },
        }),
      ),
    );
  });
  await new Promise<void>((listo) => servidor.http!.listen(0, "127.0.0.1", listo));
  const url = `http://127.0.0.1:${(servidor.http.address() as AddressInfo).port}`;
  conQvac = await crearPrueba({ QVAC_URL: url, QVAC_API_KEY: TOKEN });
  sinQvac = await crearPrueba();
});

afterAll(async () => {
  await Promise.all([conQvac.app.close(), sinQvac.app.close()]);
  await new Promise((listo) => servidor.http!.close(listo));
});

describe("estado de la IA", () => {
  it("sin servidor configurado: no disponible y sin modelo", async () => {
    expect((await sinQvac.como("planeacion").get("/api/v1/ia/estado").expect(200)).body).toEqual({ modelo: "Sin modelo: respuestas de plantilla", servidor: "Sin servidor de QVAC configurado", ubicacion: null, disponible: false, ultima: null });
  });

  it("con QVAC: el modelo y quién lo sirve, antes de cualquier respuesta", async () => {
    const estado: EstadoIA = (await conQvac.como("campo").get("/api/v1/ia/estado").expect(200)).body;
    expect(estado).toEqual({ modelo: "qwen4-mtp", servidor: "QVAC (llama.cpp)", ubicacion: "local", disponible: true, ultima: null });
    expect(servidor.autorizaciones.at(-1)).toBe(`Bearer ${TOKEN}`);
  });

  it("después de una respuesta trae sus tokens y tiempos, sin el texto ni el token", async () => {
    await conQvac.como("planeacion").post("/api/v1/ia/redactar").send({ tipo: "zona", id: "ZI-01" }).expect(200);
    const r = await conQvac.como("admin_datos").get("/api/v1/ia/estado").expect(200);
    const estado = r.body as EstadoIA;
    expect(estado.ultima).toMatchObject({ ms_total: 1360, tokens_entrada: 29, tokens_salida: 20, tokens_por_segundo: 256.4 });
    expect(Number.isNaN(Date.parse(estado.ultima!.fecha))).toBe(false);
    expect(r.text).not.toContain("Texto de la zona");
    expect(r.text).not.toContain(TOKEN);
  });

  it("no le pregunta al servidor por sus modelos en cada consulta", async () => {
    const antes = servidor.modelos;
    await conQvac.como("planeacion").get("/api/v1/ia/estado").expect(200);
    await conQvac.como("planeacion").get("/api/v1/ia/estado").expect(200);
    expect(servidor.modelos).toBe(antes);
  });

  it("solo para funcionarios", async () => {
    await conQvac.publico().get("/api/v1/ia/estado").expect(401);
  });
});

describe("dónde corre QVAC", () => {
  it("local, en la red o remoto según la dirección", () => {
    expect(ubicacionQvac("http://127.0.0.1:11435")).toBe("local");
    expect(ubicacionQvac("http://localhost:11435")).toBe("local");
    expect(ubicacionQvac("http://host.docker.internal:11435")).toBe("local");
    expect(ubicacionQvac("http://[::1]:11435")).toBe("local");
    expect(ubicacionQvac("http://192.168.1.20:11435")).toBe("red");
    expect(ubicacionQvac("http://10.0.0.5:11435")).toBe("red");
    expect(ubicacionQvac("http://172.20.0.3:11435")).toBe("red");
    expect(ubicacionQvac("http://gunter.local:11435")).toBe("red");
    expect(ubicacionQvac("https://qvac.ejemplo.org")).toBe("remoto");
    expect(ubicacionQvac("no es una url")).toBe("remoto");
  });
});
