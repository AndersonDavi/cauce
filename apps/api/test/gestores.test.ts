import { Logger } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EntradaAuditoria, Gestor, Invitacion, Sesion } from "@cauce/contrato";
import { correoDeInvitacion } from "../src/auth/correo-invitacion.js";
import { leerConfig } from "../src/config.js";
import { CLAVE_DE_PRUEBA, CORREO_SUPERADMIN, crearPrueba, type Prueba } from "./ayudas.js";

const HORA = 60 * 60_000;
const TOKEN_FALSO = "A".repeat(43);

describe("gestores: el superadministrador crea las cuentas", () => {
  let prueba: Prueba;
  const correos: { para: string; asunto: string; texto: string; html: string }[] = [];
  /** Con esto se hace fallar a Brevo en un test. */
  let estadoBrevo = 201;
  const enlaceDe = (para: string) => /https?:\/\/\S+/.exec(correos.filter((c) => c.para === para).at(-1)?.texto ?? "")?.[0];
  const tokenDe = (para: string) => enlaceDe(para)?.split("/#/invitacion/")[1];
  const invitar = (datos: unknown) => prueba.como("superadmin").post("/api/v1/usuarios").send(datos as object);
  const lista = async (): Promise<Gestor[]> => (await prueba.como("superadmin").get("/api/v1/usuarios").expect(200)).body;
  const consultar = (token: unknown) => prueba.publico().post("/api/v1/auth/invitacion").send({ token });
  const aceptar = (token: unknown, nueva = "clave-nueva-2026") => prueba.publico().post("/api/v1/auth/invitacion/aceptar").send({ token, nueva });
  const ingresar = (usuario: string, clave: string) => prueba.publico().post("/api/v1/auth/login").send({ usuario, clave });

  beforeAll(async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (estadoBrevo !== 201) return new Response("{}", { status: estadoBrevo });
      const cuerpo = JSON.parse(String(init?.body)) as { to: { email: string }[]; subject: string; textContent: string; htmlContent: string };
      correos.push({ para: cuerpo.to[0]!.email, asunto: cuerpo.subject, texto: cuerpo.textContent, html: cuerpo.htmlContent });
      return new Response("{}", { status: 201 });
    });
    prueba = await crearPrueba({ BREVO_API_KEY: "clave-de-prueba", CORREO_REMITENTE: "cauce@ejemplo.test", URL_WEB: "https://cauce.ejemplo.test/" });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await prueba.app.close();
  });

  it("solo el superadministrador ve y crea cuentas", async () => {
    await prueba.publico().get("/api/v1/usuarios").expect(401);
    for (const rol of ["planeacion", "campo", "admin_datos"] as const) {
      await prueba.como(rol).get("/api/v1/usuarios").expect(403);
      await prueba.como(rol).post("/api/v1/usuarios").send({ nombre: "Ana Ruiz", correo: "ana@ejemplo.test", rol: "campo" }).expect(403);
      await prueba.como(rol).post("/api/v1/usuarios/u-campo/invitacion").expect(403);
    }
    expect(correos).toHaveLength(0);
  });

  it("el superadministrador entra a las rutas de los demás roles", async () => {
    const yo = (await prueba.como("superadmin").get("/api/v1/auth/yo").expect(200)).body;
    expect(yo).toEqual({ id_usuario: "u-superadmin", nombre: "Superadministrador", rol: "superadmin", correo: CORREO_SUPERADMIN, foto_url: null });
    await prueba.como("superadmin").get("/api/v1/cargas").expect(200);
    await prueba.como("superadmin").get("/api/v1/auditoria").expect(200);
    // Simular el plan es solo de planeación; el superadministrador también pasa.
    await prueba.como("campo").post("/api/v1/planes/simular").send({}).expect(403);
    await prueba.como("superadmin").post("/api/v1/planes/simular").send({}).expect(200);
  });

  it("la lista trae las cuentas con su estado, sin claves", async () => {
    const cuentas = await lista();
    expect(cuentas.map((c) => c.rol).sort()).toEqual(["admin_datos", "campo", "planeacion", "superadmin"]);
    expect(cuentas.every((c) => c.estado === "activo" && c.invitacion_vence === null)).toBe(true);
    expect(Object.keys(cuentas[0]!).sort()).toEqual(["correo", "estado", "foto_url", "id_usuario", "invitacion_vence", "nombre", "rol"]);
  });

  it("crea la cuenta con el rol pedido y manda el enlace al correo, sin devolver el token", async () => {
    const r = await invitar({ nombre: "  Ana Ruiz ", correo: " Ana.Ruiz@Ejemplo.test ", rol: "campo" }).expect(201);
    const gestor = r.body as Gestor;
    expect(gestor).toMatchObject({ nombre: "Ana Ruiz", correo: "ana.ruiz@ejemplo.test", rol: "campo", estado: "invitado", foto_url: null });
    const faltan = Date.parse(gestor.invitacion_vence!) - Date.now();
    expect(faltan).toBeGreaterThan(47 * HORA);
    expect(faltan).toBeLessThanOrEqual(48 * HORA);

    const correo = correos.at(-1)!;
    expect(correo.para).toBe("ana.ruiz@ejemplo.test");
    expect(correo.asunto).toBe("Tu cuenta en Cauce: elige tu clave");
    expect(correo.texto).toContain("Hola, Ana Ruiz:");
    expect(correo.texto).toContain("Superadministrador te creó una cuenta en Cauce con el rol Funcionario de campo.");
    expect(enlaceDe("ana.ruiz@ejemplo.test")).toMatch(/^https:\/\/cauce\.ejemplo\.test\/#\/invitacion\/[A-Za-z0-9_-]{43}$/);
    // Lleva también el HTML con el formato de la app: el botón abre el mismo enlace del texto y el logo sale de URL_WEB.
    expect(correo.html).toContain(`<a href="${enlaceDe("ana.ruiz@ejemplo.test")}" target="_blank"`);
    expect(correo.html).toContain(">Elegir mi clave</a>");
    expect(correo.html).toContain('src="https://cauce.ejemplo.test/correo/logo.png"');
    expect(r.text).not.toContain(tokenDe("ana.ruiz@ejemplo.test")!);
    expect(JSON.stringify(await lista())).not.toContain(tokenDe("ana.ruiz@ejemplo.test")!);
    expect((await lista()).find((c) => c.correo === "ana.ruiz@ejemplo.test")).toEqual(gestor);
  });

  it("mientras no elija su clave, la cuenta no entra ni puede pedir un código de recuperación", async () => {
    await ingresar("ana.ruiz@ejemplo.test", "").expect(400);
    await ingresar("ana.ruiz@ejemplo.test", "cualquiera-123").expect(401);
    const antes = correos.length;
    await prueba.publico().post("/api/v1/auth/recuperar").send({ correo: "ana.ruiz@ejemplo.test" }).expect(204);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(correos).toHaveLength(antes);
  });

  it("no acepta un correo que ya tiene cuenta, ni un rol que no sea de gestor, ni datos incompletos", async () => {
    const antes = correos.length;
    expect((await invitar({ nombre: "Otra Ana", correo: "ANA.RUIZ@ejemplo.test", rol: "planeacion" }).expect(409)).body).toEqual({ error: "Ese correo ya lo usa otra cuenta" });
    await invitar({ nombre: "Campo dos", correo: "campo@cauce.example", rol: "campo" }).expect(409);
    await invitar({ nombre: "Otro jefe", correo: "jefe@ejemplo.test", rol: "superadmin" }).expect(400);
    await invitar({ nombre: "Sin rol", correo: "sinrol@ejemplo.test" }).expect(400);
    await invitar({ nombre: "A", correo: "corto@ejemplo.test", rol: "campo" }).expect(400);
    await invitar({ nombre: "Mal correo", correo: "no-es-correo", rol: "campo" }).expect(400);
    await invitar({ nombre: "Ana\nVisita http://malo.test", correo: "salto@ejemplo.test", rol: "campo" }).expect(400);
    expect(correos).toHaveLength(antes);
    expect(await lista()).toHaveLength(5);
  });

  it("el enlace dice de quién es la invitación; un token que no existe o mal formado no sirve", async () => {
    const r = await consultar(tokenDe("ana.ruiz@ejemplo.test")).expect(200);
    const invitacion = r.body as Invitacion;
    expect(invitacion).toMatchObject({ nombre: "Ana Ruiz", correo: "ana.ruiz@ejemplo.test", rol: "campo" });
    expect(Object.keys(invitacion).sort()).toEqual(["correo", "nombre", "rol", "vence"]);
    expect((await consultar(TOKEN_FALSO).expect(400)).body.error).toMatch(/no es válido o ya venció/);
    expect((await consultar("corto").expect(400)).body.error).toMatch(/incompleto/);
    await consultar(undefined).expect(400);
    expect((await aceptar(TOKEN_FALSO).expect(400)).body.error).toMatch(/no es válido o ya venció/);
  });

  it("no se manda otro enlace antes de un minuto; el nuevo deja sin efecto al anterior", async () => {
    const id = (await lista()).find((c) => c.correo === "ana.ruiz@ejemplo.test")!.id_usuario;
    const reenviar = () => prueba.como("superadmin").post(`/api/v1/usuarios/${id}/invitacion`);
    const primero = tokenDe("ana.ruiz@ejemplo.test")!;
    expect((await reenviar().expect(429)).body.error).toMatch(/Espera un minuto/);

    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 61_000);
    const r = await reenviar().expect(200);
    reloj.mockRestore();
    expect((r.body as Gestor).estado).toBe("invitado");
    const segundo = tokenDe("ana.ruiz@ejemplo.test")!;
    expect(segundo).not.toBe(primero);
    await consultar(primero).expect(400);
    await consultar(segundo).expect(200);

    await prueba.como("superadmin").post("/api/v1/usuarios/u-no-existe/invitacion").expect(404);
    expect((await prueba.como("superadmin").post("/api/v1/usuarios/u-campo/invitacion").expect(409)).body.error).toMatch(/ya eligió su clave/);
  });

  it("con el enlace elige su clave, queda con la sesión abierta y el enlace no sirve dos veces", async () => {
    const token = tokenDe("ana.ruiz@ejemplo.test")!;
    expect((await aceptar(token, "corta1").expect(400)).body.error).toMatch(/al menos 8 caracteres/);
    expect((await aceptar(token, "sinnumeros").expect(400)).body.error).toMatch(/al menos 8 caracteres/);

    const r = await aceptar(token).expect(200);
    const sesion = r.body as Sesion;
    expect(sesion.usuario).toMatchObject({ nombre: "Ana Ruiz", correo: "ana.ruiz@ejemplo.test", rol: "campo" });
    expect(r.text).not.toContain("clave-nueva-2026");
    const conSesion = () => prueba.publico().set("Authorization", `Bearer ${sesion.token}`);
    expect((await conSesion().get("/api/v1/auth/yo").expect(200)).body).toEqual(sesion.usuario);
    // Entra con el rol que le dieron: campo consulta las cargas, pero no ve las cuentas.
    await conSesion().get("/api/v1/cargas").expect(200);
    await conSesion().get("/api/v1/usuarios").expect(403);

    await aceptar(token, "otra-clave-2026").expect(400);
    await consultar(token).expect(400);
    expect((await ingresar("Ana.Ruiz@ejemplo.test", "clave-nueva-2026").expect(200)).body.usuario.rol).toBe("campo");
    await ingresar("ana.ruiz@ejemplo.test", "otra-clave-2026").expect(401);
    expect((await lista()).find((c) => c.correo === "ana.ruiz@ejemplo.test")).toMatchObject({ estado: "activo", invitacion_vence: null });
  });

  it("deja en la auditoría quién invitó a quién y la activación, sin el token", async () => {
    const entradas = ((await prueba.como("planeacion").get("/api/v1/auditoria").expect(200)).body as EntradaAuditoria[]).filter((e) => e.accion === "cuenta");
    expect(entradas.map((e) => [e.usuario, e.detalle])).toEqual([
      ["Ana Ruiz", "Eligió su clave y activó la cuenta"],
      ["Superadministrador", "Reenvió la invitación a ana.ruiz@ejemplo.test"],
      ["Superadministrador", "Invitó a ana.ruiz@ejemplo.test con el rol campo"],
    ]);
  });

  it("el enlace vence a las 48 horas", async () => {
    await invitar({ nombre: "Luis Peña", correo: "luis@ejemplo.test", rol: "admin_datos" }).expect(201);
    const token = tokenDe("luis@ejemplo.test")!;
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 47 * HORA);
    await consultar(token).expect(200);
    reloj.mockReturnValue(ahora + 49 * HORA);
    await consultar(token).expect(400);
    expect((await aceptar(token).expect(400)).body.error).toMatch(/no es válido o ya venció/);
    reloj.mockRestore();
    await ingresar("luis@ejemplo.test", "clave-nueva-2026").expect(401);
  });

  it("si el correo no sale, la cuenta no queda creada y se puede volver a intentar", async () => {
    const antes = (await lista()).length;
    estadoBrevo = 400;
    expect((await invitar({ nombre: "Marta Gil", correo: "marta@ejemplo.test", rol: "planeacion" }).expect(502)).body.error).toMatch(/No se pudo enviar el correo/);
    expect(await lista()).toHaveLength(antes);
    estadoBrevo = 201;
    await invitar({ nombre: "Marta Gil", correo: "marta@ejemplo.test", rol: "planeacion" }).expect(201);
    expect(await lista()).toHaveLength(antes + 1);
    expect((await consultar(tokenDe("marta@ejemplo.test")).expect(200)).body.rol).toBe("planeacion");
  });
});

describe("gestores sin Brevo", () => {
  const avisos: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    avisos.length = 0;
  });
  const conAvisos = () => vi.spyOn(Logger.prototype, "warn").mockImplementation((mensaje: unknown) => void avisos.push(String(mensaje)));
  const NUEVO = { nombre: "Ana Ruiz", correo: "ana@ejemplo.test", rol: "campo" };

  it("en desarrollo el enlace sale en el log, para poder probar en local", async () => {
    conAvisos();
    const prueba = await crearPrueba();
    await prueba.como("superadmin").post("/api/v1/usuarios").send(NUEVO).expect(201);
    const enlace = /solo en desarrollo.*(http:\/\/localhost:5173\/#\/invitacion\/[A-Za-z0-9_-]{43})/.exec(avisos.join("\n"))?.[1];
    expect(enlace).toBeDefined();
    await prueba.publico().post("/api/v1/auth/invitacion/aceptar").send({ token: enlace!.split("/invitacion/")[1], nueva: "clave-nueva-2026" }).expect(200);
    await prueba.app.close();
  });

  it("en producción no se puede invitar: ni cuenta ni enlace en el log", async () => {
    conAvisos();
    const prueba = await crearPrueba({ NODE_ENV: "production" });
    const r = await prueba.como("superadmin").post("/api/v1/usuarios").send(NUEVO).expect(503);
    expect(r.body.error).toMatch(/correo no está configurado/);
    expect(avisos.join("\n")).not.toMatch(/invitacion\//);
    expect((await prueba.como("superadmin").get("/api/v1/usuarios").expect(200)).body).toHaveLength(4);
    await prueba.app.close();
  });
});

describe("límite de intentos con los enlaces", () => {
  it("después del máximo por conexión responde 429", async () => {
    // El límite de los enlaces es cuatro veces el de los pedidos de código.
    const prueba = await crearPrueba({ LIMITE_RECUPERACION: "1" });
    const consultar = () => prueba.publico().post("/api/v1/auth/invitacion").send({ token: TOKEN_FALSO });
    for (let i = 0; i < 4; i++) await consultar().expect(400);
    expect((await consultar().expect(429)).body.error).toMatch(/Demasiados intentos/);
    await prueba.publico().post("/api/v1/auth/invitacion/aceptar").send({ token: TOKEN_FALSO, nueva: "clave-nueva-2026" }).expect(429);
    await prueba.app.close();
  });
});

describe("configuración del superadministrador", () => {
  const SUPER = { SUPERADMIN_CORREO: " Jefe@Ejemplo.test ", SUPERADMIN_CLAVE: "una-clave-larga-2026" };

  it("sale de SUPERADMIN_CORREO y SUPERADMIN_CLAVE", () => {
    expect(leerConfig({ NODE_ENV: "production", ...SUPER }).superadmin).toEqual({ correo: "jefe@ejemplo.test", clave: "una-clave-larga-2026" });
  });

  it("sin esas variables, en desarrollo hay uno de prueba y en producción ninguno", () => {
    expect(leerConfig({ CLAVE_DEMO: "demo-123" }).superadmin).toEqual({ correo: "superadmin@cauce.example", clave: "demo-123" });
    expect(leerConfig({ NODE_ENV: "production" }).superadmin).toBeNull();
  });

  it("no arranca con una sola de las dos, ni en producción con una clave débil", () => {
    expect(() => leerConfig({ SUPERADMIN_CORREO: "jefe@ejemplo.test" })).toThrow(/van juntas/);
    expect(() => leerConfig({ SUPERADMIN_CLAVE: "una-clave-larga-2026" })).toThrow(/van juntas/);
    expect(() => leerConfig({ NODE_ENV: "production", SUPERADMIN_CORREO: "jefe@ejemplo.test", SUPERADMIN_CLAVE: "cauce" })).toThrow(/al menos 8 caracteres/);
  });

  it("sin superadministrador, en producción nadie entra como tal", async () => {
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { crearApp } = await import("../src/app.js");
    const { default: request } = await import("supertest");
    const app = await crearApp(leerConfig({ NODE_ENV: "production", ALMACEN: "memoria", SECRETO_SESION: "secreto-de-prueba", CLAVE_DEMO: CLAVE_DE_PRUEBA }), { silenciosa: true });
    await app.init();
    await request(app.getHttpServer()).post("/api/v1/auth/login").send({ usuario: "superadmin", clave: CLAVE_DE_PRUEBA }).expect(401);
    await request(app.getHttpServer()).post("/api/v1/auth/login").send({ usuario: "superadmin@cauce.example", clave: CLAVE_DE_PRUEBA }).expect(401);
    await app.close();
    vi.restoreAllMocks();
  });
});

describe("gestores: cambiar el rol y quitar o devolver el acceso (#74)", () => {
  let prueba: Prueba;
  const enlaces = new Map<string, string>();
  const lista = async (): Promise<Gestor[]> => (await prueba.como("superadmin").get("/api/v1/usuarios").expect(200)).body;
  const gestor = async (correo: string) => (await lista()).find((g) => g.correo === correo)!;
  const ingresar = (usuario: string, clave: string) => prueba.publico().post("/api/v1/auth/login").send({ usuario, clave });
  const conToken = (token: string) => prueba.publico().set("Authorization", `Bearer ${token}`);
  /** Invita y acepta: devuelve el id y la sesión del gestor nuevo. */
  const gestorActivo = async (correo: string, rol: string) => {
    const g = (await prueba.como("superadmin").post("/api/v1/usuarios").send({ nombre: "Eva Mora", correo, rol }).expect(201)).body as Gestor;
    const token = enlaces.get(correo)!.split("/#/invitacion/")[1];
    const sesion = (await prueba.publico().post("/api/v1/auth/invitacion/aceptar").send({ token, nueva: "clave-de-eva-2026" }).expect(200)).body as Sesion;
    return { id: g.id_usuario, token: sesion.token };
  };

  beforeAll(async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const cuerpo = JSON.parse(String(init?.body)) as { to: { email: string }[]; textContent: string };
      const enlace = /https?:\/\/\S+/.exec(cuerpo.textContent)?.[0];
      if (enlace) enlaces.set(cuerpo.to[0]!.email, enlace);
      return new Response("{}", { status: 201 });
    });
    prueba = await crearPrueba({ BREVO_API_KEY: "clave-de-prueba", CORREO_REMITENTE: "cauce@ejemplo.test", URL_WEB: "https://cauce.ejemplo.test" });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await prueba.app.close();
  });

  it("solo el superadministrador, y nunca sobre otro superadministrador ni sobre sí mismo", async () => {
    for (const rol of ["planeacion", "campo", "admin_datos"] as const) {
      await prueba.como(rol).patch("/api/v1/usuarios/u-campo").send({ rol: "planeacion" }).expect(403);
      await prueba.como(rol).post("/api/v1/usuarios/u-campo/desactivar").expect(403);
      await prueba.como(rol).post("/api/v1/usuarios/u-campo/reactivar").expect(403);
    }
    expect((await prueba.como("superadmin").post("/api/v1/usuarios/u-superadmin/desactivar").expect(403)).body.error).toMatch(/superadministrador ni la propia/);
    await prueba.como("superadmin").patch("/api/v1/usuarios/u-superadmin").send({ rol: "campo" }).expect(403);
    await prueba.como("superadmin").post("/api/v1/usuarios/u-no-existe/desactivar").expect(404);
    await prueba.como("superadmin").patch("/api/v1/usuarios/u-campo").send({ rol: "superadmin" }).expect(400);
    await prueba.como("superadmin").patch("/api/v1/usuarios/u-campo").send({}).expect(400);
  });

  it("el rol nuevo vale desde la siguiente llamada, con la misma sesión", async () => {
    const eva = await gestorActivo("eva@ejemplo.test", "campo");
    await conToken(eva.token).post("/api/v1/planes/simular").send({}).expect(403);
    const r = await prueba.como("superadmin").patch(`/api/v1/usuarios/${eva.id}`).send({ rol: "planeacion" }).expect(200);
    expect(r.body).toMatchObject({ rol: "planeacion", estado: "activo" });
    expect((await conToken(eva.token).get("/api/v1/auth/yo").expect(200)).body.rol).toBe("planeacion");
    await conToken(eva.token).post("/api/v1/planes/simular").send({}).expect(200);
  });

  it("sin acceso no entra, no recupera la clave y su sesión abierta deja de valer; al devolvérselo vuelve a ingresar", async () => {
    const eva = (await gestor("eva@ejemplo.test")).id_usuario;
    const sesion = (await ingresar("eva@ejemplo.test", "clave-de-eva-2026").expect(200)).body as Sesion;
    const r = await prueba.como("superadmin").post(`/api/v1/usuarios/${eva}/desactivar`).expect(200);
    expect(r.body).toMatchObject({ estado: "desactivada", invitacion_vence: null });
    await prueba.como("superadmin").post(`/api/v1/usuarios/${eva}/desactivar`).expect(200);

    await conToken(sesion.token).get("/api/v1/auth/yo").expect(401);
    expect((await ingresar("eva@ejemplo.test", "clave-de-eva-2026").expect(401)).body.error).toBe("Usuario o clave incorrectos");
    const antes = enlaces.size;
    await prueba.publico().post("/api/v1/auth/recuperar").send({ correo: "eva@ejemplo.test" }).expect(204);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(enlaces.size).toBe(antes);

    expect((await prueba.como("superadmin").post(`/api/v1/usuarios/${eva}/reactivar`).expect(200)).body.estado).toBe("activo");
    // La sesión de antes no vuelve a valer; con un ingreso nuevo, sí (aunque sea en el mismo segundo).
    await conToken(sesion.token).get("/api/v1/auth/yo").expect(401);
    const nueva = (await ingresar("eva@ejemplo.test", "clave-de-eva-2026").expect(200)).body as Sesion;
    await conToken(nueva.token).get("/api/v1/auth/yo").expect(200);
  });

  it("a una cuenta invitada se le anula el enlace; al devolverle el acceso queda invitada y se le manda otro", async () => {
    const g = (await prueba.como("superadmin").post("/api/v1/usuarios").send({ nombre: "Leo Díaz", correo: "leo@ejemplo.test", rol: "campo" }).expect(201)).body as Gestor;
    const primero = enlaces.get("leo@ejemplo.test")!.split("/#/invitacion/")[1];
    await prueba.como("superadmin").post(`/api/v1/usuarios/${g.id_usuario}/desactivar`).expect(200);
    await prueba.publico().post("/api/v1/auth/invitacion").send({ token: primero }).expect(400);
    expect((await prueba.como("superadmin").post(`/api/v1/usuarios/${g.id_usuario}/invitacion`).expect(409)).body.error).toMatch(/no tiene acceso/);

    expect((await prueba.como("superadmin").post(`/api/v1/usuarios/${g.id_usuario}/reactivar`).expect(200)).body).toMatchObject({ estado: "invitado", invitacion_vence: null });
    await prueba.publico().post("/api/v1/auth/invitacion").send({ token: primero }).expect(400);
    await prueba.como("superadmin").post(`/api/v1/usuarios/${g.id_usuario}/invitacion`).expect(200);
    const segundo = enlaces.get("leo@ejemplo.test")!.split("/#/invitacion/")[1];
    expect(segundo).not.toBe(primero);
    await prueba.publico().post("/api/v1/auth/invitacion").send({ token: segundo }).expect(200);
  });

  it("no expone datos internos de la cuenta tras quitar y devolver el acceso, ni el secreto de la verificación en dos pasos", async () => {
    await prueba.como("superadmin").post("/api/v1/usuarios/u-datos/desactivar").expect(200);
    await prueba.como("superadmin").post("/api/v1/usuarios/u-datos/reactivar").expect(200);
    for (const c of await lista()) expect(Object.keys(c).sort()).toEqual(["correo", "estado", "foto_url", "id_usuario", "invitacion_vence", "nombre", "rol"]);
    const yo = (await prueba.como("superadmin").get("/api/v1/auth/yo").expect(200)).body;
    expect(Object.keys(yo).sort()).toEqual(["correo", "foto_url", "id_usuario", "nombre", "rol"]);
  });

  it("deja en la auditoría el cambio de rol y quién quitó o devolvió el acceso", async () => {
    const detalles = ((await prueba.como("superadmin").get("/api/v1/auditoria").expect(200)).body as EntradaAuditoria[])
      .filter((e) => e.accion === "cuenta" && e.usuario === "Superadministrador")
      .map((e) => e.detalle);
    expect(detalles).toContain("Cambió el rol de eva@ejemplo.test: Funcionario de campo → Planeación");
    expect(detalles).toContain("Le quitó el acceso a eva@ejemplo.test");
    expect(detalles).toContain("Le devolvió el acceso a eva@ejemplo.test");
    // Quitar el acceso dos veces deja una sola entrada.
    expect(detalles.filter((d) => d === "Le quitó el acceso a eva@ejemplo.test")).toHaveLength(1);
  });
});

describe("plantilla del correo de invitación (#73)", () => {
  const enlace = `https://cauce.ejemplo.test/#/invitacion/${"Ab_-".repeat(10)}xyz`;
  const base = { nombre: "Ana Ruiz", por: "Superadministrador", rol: "Funcionario de campo", enlace, vigencia: "48 horas", urlWeb: "http://127.0.0.1:8080" };

  it("el texto plano sigue igual que antes, para quien no ve el HTML", () => {
    const { asunto, texto } = correoDeInvitacion(base);
    expect(asunto).toBe("Tu cuenta en Cauce: elige tu clave");
    expect(texto).toBe(
      [
        "Hola, Ana Ruiz:",
        "Superadministrador te creó una cuenta en Cauce con el rol Funcionario de campo.",
        `Para elegir tu clave y entrar, abre este enlace:\n${enlace}`,
        "El enlace vence en 48 horas y sirve una sola vez. Después ingresas con este correo y la clave que elijas.",
        "Si no esperabas este correo, ignóralo: sin el enlace nadie puede usar la cuenta.",
      ].join("\n\n"),
    );
  });

  it("el HTML trae el título, quién la creó y con qué rol, el botón con el enlace, la vigencia y el enlace en letra pequeña", () => {
    const { html } = correoDeInvitacion(base);
    expect(html).toContain(">Te crearon una cuenta en Cauce</h1>");
    expect(html).toContain("Hola, Ana Ruiz.");
    expect(html).toContain("Superadministrador te creó una cuenta en Cauce con el rol <strong");
    expect(html).toContain(">Funcionario de campo</strong>");
    expect(html).toContain(`<a href="${enlace}" target="_blank" style="display:inline-block;`);
    expect(html).toMatch(/>Elegir mi clave<\/a>/);
    expect(html).toContain("48 horas</strong> · sirve una sola vez");
    // El enlace también va como texto, en letra pequeña, por si el botón no abre.
    expect(html).toContain(`>${enlace}</a>`);
    expect(html).toContain("Si no esperabas este correo, ignóralo");
  });

  it("con URL_WEB pública pide el logo a la web; en local, la marca va sin imagen", () => {
    expect(correoDeInvitacion({ ...base, urlWeb: "https://demo.ejemplo.test" }).html).toContain('src="https://demo.ejemplo.test/correo/logo.png"');
    expect(correoDeInvitacion(base).html).not.toContain("<img");
    expect(correoDeInvitacion({ ...base, urlWeb: "http://localhost:5173" }).html).not.toContain("<img");
  });

  it("escapa el nombre del invitado y el de quien lo invitó, que cada quien escribe en su perfil", () => {
    const { html, texto } = correoDeInvitacion({ ...base, nombre: '<img src=x onerror="alert(1)">', por: "Jefa <b>& Cía</b>" });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>");
    expect(html).toContain("Hola, &lt;img src=x onerror=&quot;alert(1)&quot;&gt;.");
    expect(html).toContain("Jefa &lt;b&gt;&amp; Cía&lt;/b&gt; te creó una cuenta");
    expect(texto).toContain("Hola, <img"); // el texto plano no se interpreta
  });
});
