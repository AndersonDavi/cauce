// Ayudas de los tests: una API completa en memoria y agentes que ya ingresaron con cada rol.

import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { DesafioSegundoFactor, Hogar, Inmueble, Rol, Sesion } from "@cauce/contrato";
import { codigoTotp, pasoDe } from "../src/auth/claves.js";
import { crearApp } from "../src/app.js";
import { ModeloService } from "../src/model/modelo.service.js";
import { leerConfig } from "../src/config.js";

export const CLAVE_DE_PRUEBA = "clave-de-prueba";
export const CORREO_SUPERADMIN = "superadmin@cauce.example";
/** Con letras y números: en producción la clave del superadministrador tiene que cumplir la regla. */
export const CLAVE_SUPERADMIN = "clave-de-prueba-2026";
/** La clave que elige el superadministrador al configurar la verificación en dos pasos (la del servidor es temporal). */
export const CLAVE_SUPERADMIN_NUEVA = "clave-definitiva-2026";

/** El secreto de un enlace otpauth:// y el código que mostraría la app en este momento. */
export const secretoDe = (otpauth: string): string => new URL(otpauth).searchParams.get("secret")!;
export const codigoAhora = (secreto: string, desfase = 0): string => codigoTotp(secreto, pasoDe(Date.now()) + desfase);
const USUARIO_DE: Record<Exclude<Rol, "publico">, string> = { planeacion: "planeacion", campo: "campo", admin_datos: "datos", superadmin: "superadmin" };

type Agente = ReturnType<typeof request.agent>;

export interface Prueba {
  app: INestApplication;
  /** Peticiones sin sesión. */
  publico: () => Agente;
  /** Peticiones con la sesión de un rol (el token se pide una sola vez). */
  como: (rol: Exclude<Rol, "publico">) => Agente;
  /** Secreto de la app de autenticación del superadministrador, ya configurada. */
  secretoSuperadmin: () => string;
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
  const base = { ALMACEN: "memoria", SECRETO_SESION: "secreto-de-prueba", CLAVE_DEMO: CLAVE_DE_PRUEBA, SUPERADMIN_CORREO: CORREO_SUPERADMIN, SUPERADMIN_CLAVE: CLAVE_SUPERADMIN, LIMITE_INGRESOS_POR_MINUTO: "1000", LIMITE_RECUPERACION: "1000", CACHE_PUBLICO_S: "0" };
  const app = await crearApp(leerConfig({ ...base, ...env }), { silenciosa: true });
  await app.init();
  const servidor = app.getHttpServer();

  const tokens = new Map<string, string>();
  const secretos = new Map<string, string>();
  for (const [rol, usuario] of Object.entries(USUARIO_DE)) {
    const r = await request(servidor).post("/api/v1/auth/login").send({ usuario, clave: rol === "superadmin" ? CLAVE_SUPERADMIN : CLAVE_DE_PRUEBA }).expect(200);
    if (rol !== "superadmin") {
      tokens.set(rol, (r.body as Sesion).token);
      continue;
    }
    // El superadministrador configura la verificación en dos pasos en su primer ingreso, como en la app.
    const desafio = r.body as DesafioSegundoFactor;
    const secreto = secretoDe(desafio.otpauth_uri!);
    const s = await request(servidor)
      .post("/api/v1/auth/segundo-factor/configurar")
      .send({ desafio: desafio.desafio, codigo: codigoAhora(secreto), nueva: CLAVE_SUPERADMIN_NUEVA })
      .expect(200);
    tokens.set(rol, (s.body as Sesion).token);
    secretos.set(rol, secreto);
  }

  return {
    app,
    publico: () => request.agent(servidor),
    como: (rol) => request.agent(servidor).set("Authorization", `Bearer ${tokens.get(rol)}`),
    secretoSuperadmin: () => secretos.get("superadmin")!,
  };
}
