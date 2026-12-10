// Ayudas de los tests: una API completa en memoria y agentes que ya ingresaron con cada rol.

import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Rol, Sesion } from "@cauce/contrato";
import { crearApp } from "../src/app.js";
import { leerConfig } from "../src/config.js";

export const CLAVE_DE_PRUEBA = "clave-de-prueba";
const USUARIO_DE: Record<Exclude<Rol, "publico">, string> = { planeacion: "planeacion", campo: "campo", admin_datos: "datos" };

type Agente = ReturnType<typeof request.agent>;

export interface Prueba {
  app: INestApplication;
  /** Peticiones sin sesión. */
  publico: () => Agente;
  /** Peticiones con la sesión de un rol (el token se pide una sola vez). */
  como: (rol: Exclude<Rol, "publico">) => Agente;
}

export async function crearPrueba(env: NodeJS.ProcessEnv = {}): Promise<Prueba> {
  const app = await crearApp(leerConfig({ ALMACEN: "memoria", SECRETO_SESION: "secreto-de-prueba", CLAVE_DEMO: CLAVE_DE_PRUEBA, LIMITE_INGRESOS_POR_MINUTO: "1000", LIMITE_RECUPERACION: "1000", ...env }), { silenciosa: true });
  await app.init();
  const servidor = app.getHttpServer();

  const tokens = new Map<string, string>();
  for (const [rol, usuario] of Object.entries(USUARIO_DE)) {
    const r = await request(servidor).post("/api/v1/auth/login").send({ usuario, clave: CLAVE_DE_PRUEBA }).expect(200);
    tokens.set(rol, (r.body as Sesion).token);
  }

  return {
    app,
    publico: () => request.agent(servidor),
    como: (rol) => request.agent(servidor).set("Authorization", `Bearer ${tokens.get(rol)}`),
  };
}
