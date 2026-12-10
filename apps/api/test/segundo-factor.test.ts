import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DesafioSegundoFactor, EntradaAuditoria, Sesion } from "@cauce/contrato";
import { codigoTotp, pasoDe, pasoDelCodigo, secretoTotp } from "../src/auth/claves.js";
import { CLAVE_DE_PRUEBA, CLAVE_SUPERADMIN, CLAVE_SUPERADMIN_NUEVA, CORREO_SUPERADMIN, codigoAhora, crearPrueba, secretoDe, type Prueba } from "./ayudas.js";

describe("TOTP (RFC 6238)", () => {
  it("da los códigos del vector de prueba del RFC (SHA-1, 6 dígitos)", () => {
    // Secreto ASCII "12345678901234567890" en base32; el RFC da los 8 dígitos, la app muestra los 6 últimos.
    const secreto = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(codigoTotp(secreto, pasoDe(59_000))).toBe("287082");
    expect(codigoTotp(secreto, pasoDe(1_111_111_109_000))).toBe("081804");
    expect(codigoTotp(secreto, pasoDe(1_234_567_890_000))).toBe("005924");
    expect(codigoTotp(secreto, pasoDe(2_000_000_000_000))).toBe("279037");
  });

  it("acepta el código de 30 segundos antes o después, no más", () => {
    const secreto = secretoTotp();
    expect(secreto).toMatch(/^[A-Z2-7]{32}$/);
    const ahora = Date.now();
    const paso = pasoDe(ahora);
    for (const d of [-1, 0, 1]) expect(pasoDelCodigo(secreto, codigoTotp(secreto, paso + d), ahora)).toBe(paso + d);
    for (const d of [-3, 3]) {
      const codigo = codigoTotp(secreto, paso + d);
      // Por azar un código lejano puede coincidir con uno cercano; solo se exige que no valga como el suyo.
      expect(pasoDelCodigo(secreto, codigo, ahora)).not.toBe(paso + d);
    }
  });
});

describe("verificación en dos pasos del superadministrador (#75)", () => {
  let prueba: Prueba;
  const ingresar = (usuario: string, clave: string) => prueba.publico().post("/api/v1/auth/login").send({ usuario, clave });
  const configurar = (desafio: string, codigo: string, nueva = CLAVE_SUPERADMIN_NUEVA) =>
    prueba.publico().post("/api/v1/auth/segundo-factor/configurar").send({ desafio, codigo, nueva });
  const verificar = (desafio: string, codigo: string) => prueba.publico().post("/api/v1/auth/segundo-factor").send({ desafio, codigo });

  beforeAll(async () => {
    prueba = await crearPrueba();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await prueba.app.close();
  });

  it("los demás roles siguen entrando solo con la clave", async () => {
    const r = await ingresar("planeacion", CLAVE_DE_PRUEBA).expect(200);
    expect((r.body as Sesion).token).toBeTruthy();
    expect(r.body).not.toHaveProperty("segundo_factor");
  });

  it("ya configurado, la clave del servidor dejó de servir y la nueva pide el código de la app", async () => {
    // crearPrueba ya hizo el primer ingreso: configuró la app y eligió la clave definitiva.
    await ingresar(CORREO_SUPERADMIN, CLAVE_SUPERADMIN).expect(401);
    const r = await ingresar(CORREO_SUPERADMIN, CLAVE_SUPERADMIN_NUEVA).expect(200);
    const desafio = r.body as DesafioSegundoFactor;
    expect(desafio).toEqual({ segundo_factor: "verificar", desafio: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) });
    expect(r.body).not.toHaveProperty("token");
    // El desafío no es una sesión.
    await prueba.publico().set("Authorization", `Bearer ${desafio.desafio}`).get("/api/v1/auth/yo").expect(401);
  });

  it("con el código de la app entra; el mismo código no sirve dos veces", async () => {
    const primero = ((await ingresar(CORREO_SUPERADMIN, CLAVE_SUPERADMIN_NUEVA).expect(200)).body as DesafioSegundoFactor).desafio;
    const codigo = codigoAhora(prueba.secretoSuperadmin(), 1);
    const sesion = (await verificar(primero, codigo).expect(200)).body as Sesion;
    expect(sesion.usuario.rol).toBe("superadmin");
    await prueba.publico().set("Authorization", `Bearer ${sesion.token}`).get("/api/v1/usuarios").expect(200);
    // El desafío ya se usó, y el código tampoco vale en otro.
    await verificar(primero, codigo).expect(400);
    const segundo = ((await ingresar(CORREO_SUPERADMIN, CLAVE_SUPERADMIN_NUEVA).expect(200)).body as DesafioSegundoFactor).desafio;
    expect((await verificar(segundo, codigo).expect(400)).body.error).toMatch(/no coincide/);
  });

  it("un código equivocado cuenta como intento; al quinto el desafío se anula", async () => {
    const { desafio } = (await ingresar(CORREO_SUPERADMIN, CLAVE_SUPERADMIN_NUEVA).expect(200)).body as DesafioSegundoFactor;
    const bueno = codigoAhora(prueba.secretoSuperadmin());
    const malo = bueno === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) expect((await verificar(desafio, malo).expect(400)).body.error).toMatch(/no coincide/);
    expect((await verificar(desafio, malo).expect(400)).body.error).toMatch(/agotaron/);
    expect((await verificar(desafio, bueno).expect(400)).body.error).toMatch(/venció/);
    await verificar(desafio, "12345").expect(400);
  });

  it("el desafío vence a los 5 minutos", async () => {
    const { desafio } = (await ingresar(CORREO_SUPERADMIN, CLAVE_SUPERADMIN_NUEVA).expect(200)).body as DesafioSegundoFactor;
    const ahora = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: ahora + 5 * 60_000 + 1000 });
    try {
      expect((await verificar(desafio, codigoAhora(prueba.secretoSuperadmin())).expect(400)).body.error).toMatch(/venció/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("el superadministrador no recupera la clave por correo: saltaría el segundo paso", async () => {
    await prueba.publico().post("/api/v1/auth/recuperar").send({ correo: CORREO_SUPERADMIN }).expect(204);
    await prueba.publico().post("/api/v1/auth/recuperar/confirmar").send({ correo: CORREO_SUPERADMIN, codigo: "123456", nueva: "otra-clave-2026" }).expect(400);
  });
});

describe("primer ingreso del superadministrador (API recién iniciada)", () => {
  it("la configuración exige un código válido y una clave nueva que cumpla la regla y no sea la temporal", async () => {
    const { crearApp } = await import("../src/app.js");
    const { leerConfig } = await import("../src/config.js");
    const request = (await import("supertest")).default;
    const app = await crearApp(leerConfig({ ALMACEN: "memoria", SECRETO_SESION: "s", CLAVE_DEMO: CLAVE_DE_PRUEBA, SUPERADMIN_CORREO: CORREO_SUPERADMIN, SUPERADMIN_CLAVE: CLAVE_SUPERADMIN, LIMITE_INGRESOS_POR_MINUTO: "1000", LIMITE_RECUPERACION: "1000" }), { silenciosa: true });
    await app.init();
    try {
      const api = () => request(app.getHttpServer());
      const r = await api().post("/api/v1/auth/login").send({ usuario: "superadmin", clave: CLAVE_SUPERADMIN }).expect(200);
      const desafio = r.body as DesafioSegundoFactor;
      expect(desafio.segundo_factor).toBe("configurar");
      expect(desafio.otpauth_uri).toMatch(/^otpauth:\/\/totp\/Cauce%3Asuperadmin%40cauce\.example\?secret=[A-Z2-7]{32}&issuer=Cauce/);
      const secreto = secretoDe(desafio.otpauth_uri!);
      const configurar = (codigo: string, nueva: string) => api().post("/api/v1/auth/segundo-factor/configurar").send({ desafio: desafio.desafio, codigo, nueva });

      expect((await configurar(codigoAhora(secreto), CLAVE_SUPERADMIN).expect(400)).body.error).toMatch(/distinta de la temporal/);
      await configurar(codigoAhora(secreto), "corta1").expect(400);
      const malo = codigoAhora(secreto) === "000000" ? "111111" : "000000";
      expect((await configurar(malo, CLAVE_SUPERADMIN_NUEVA).expect(400)).body.error).toMatch(/no coincide/);
      // Con espacios, como lo muestran algunas apps ("123 456").
      const codigo = codigoAhora(secreto);
      const sesion = (await configurar(`${codigo.slice(0, 3)} ${codigo.slice(3)}`, CLAVE_SUPERADMIN_NUEVA).expect(200)).body as Sesion;
      expect(sesion.usuario.rol).toBe("superadmin");
      // La temporal ya no sirve; la nueva pide verificar (no configurar otra vez).
      await api().post("/api/v1/auth/login").send({ usuario: "superadmin", clave: CLAVE_SUPERADMIN }).expect(401);
      expect((await api().post("/api/v1/auth/login").send({ usuario: "superadmin", clave: CLAVE_SUPERADMIN_NUEVA }).expect(200)).body.segundo_factor).toBe("verificar");
      // El secreto no queda en la auditoría.
      const auditoria = (await api().get("/api/v1/auditoria").set("Authorization", `Bearer ${sesion.token}`).expect(200)).body as EntradaAuditoria[];
      expect(JSON.stringify(auditoria)).not.toContain(secreto);
    } finally {
      await app.close();
    }
  });
});
