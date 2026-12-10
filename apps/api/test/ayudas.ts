// Ayudas de los tests: una API completa en memoria y agentes que ya ingresaron con cada rol.

import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { Hogar, Inmueble, Rol, Sesion } from "@cauce/contrato";
import { crearApp } from "../src/app.js";
import { ModeloService } from "../src/model/modelo.service.js";
import { leerConfig } from "../src/config.js";

export const CLAVE_DE_PRUEBA = "clave-de-prueba";
export const CORREO_SUPERADMIN = "superadmin@cauce.example";
/** Con letras y números: en producción la clave del superadministrador tiene que cumplir la regla. */
export const CLAVE_SUPERADMIN = "clave-de-prueba-2026";
const USUARIO_DE: Record<Exclude<Rol, "publico">, string> = { planeacion: "planeacion", campo: "campo", admin_datos: "datos", superadmin: "superadmin" };

type Agente = ReturnType<typeof request.agent>;

export interface Prueba {
  app: INestApplication;
  /** Peticiones sin sesión. */
  publico: () => Agente;
  /** Peticiones con la sesión de un rol (el token se pide una sola vez). */
  como: (rol: Exclude<Rol, "publico">) => Agente;
}

/**
 * Los inmuebles y hogares completos, como los tiene el servidor por dentro. Por la API ya no salen las personas de cada
 * inmueble, así que los tests que comprueban totales los toman de aquí.
 */
export async function datosInternos(prueba: Prueba): Promise<{ inmuebles: Inmueble[]; hogares: Hogar[] }> {
  const calculo = await prueba.app.get(ModeloService).calculo();
  return { inmuebles: calculo.inmuebles, hogares: calculo.hogares };
}

export async function crearPrueba(env: NodeJS.ProcessEnv = {}): Promise<Prueba> {
  // El superadministrador va por variables, como en producción: así existe también en los tests con NODE_ENV=production.
  const base = { ALMACEN: "memoria", SECRETO_SESION: "secreto-de-prueba", CLAVE_DEMO: CLAVE_DE_PRUEBA, SUPERADMIN_CORREO: CORREO_SUPERADMIN, SUPERADMIN_CLAVE: CLAVE_SUPERADMIN, LIMITE_INGRESOS_POR_MINUTO: "1000", LIMITE_RECUPERACION: "1000" };
  const app = await crearApp(leerConfig({ ...base, ...env }), { silenciosa: true });
  await app.init();
  const servidor = app.getHttpServer();

  const tokens = new Map<string, string>();
  for (const [rol, usuario] of Object.entries(USUARIO_DE)) {
    const r = await request(servidor).post("/api/v1/auth/login").send({ usuario, clave: rol === "superadmin" ? CLAVE_SUPERADMIN : CLAVE_DE_PRUEBA }).expect(200);
    tokens.set(rol, (r.body as Sesion).token);
  }

  return {
    app,
    publico: () => request.agent(servidor),
    como: (rol) => request.agent(servidor).set("Authorization", `Bearer ${tokens.get(rol)}`),
  };
}
