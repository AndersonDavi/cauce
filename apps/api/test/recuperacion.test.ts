import { Logger } from "@nestjs/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Sesion } from "@cauce/contrato";
import { coincide, huellaDe } from "../src/auth/claves.js";
import { correoDeRecuperacion, esDireccionPublica } from "../src/auth/correo-recuperacion.js";
import { CLAVE_DE_PRUEBA, crearPrueba, type Prueba } from "./ayudas.js";

describe("huellas de las claves", () => {
  it("la misma clave da huellas distintas (sal propia) y aun así se reconoce", () => {
    const a = huellaDe("cauce-demo");
    const b = huellaDe("cauce-demo");
    expect(a.valor.equals(b.valor)).toBe(false);
    expect(coincide("cauce-demo", a) && coincide("cauce-demo", b)).toBe(true);
    expect(coincide("otra-clave", a)).toBe(false);
  });
});

describe("recuperar la clave por correo", () => {
  let prueba: Prueba;
  const correos: { para: string; asunto: string; texto: string; html: string }[] = [];
  const codigoDe = (para: string) => /\b(\d{6})\b/.exec(correos.filter((c) => c.para === para).at(-1)?.texto ?? "")?.[1];
  const recuperar = (correo: string) => prueba.publico().post("/api/v1/auth/recuperar").send({ correo });
  const confirmar = (correo: string, codigo: string, nueva = "nueva-clave-2026") => prueba.publico().post("/api/v1/auth/recuperar/confirmar").send({ correo, codigo, nueva });

  beforeAll(async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const cuerpo = JSON.parse(String(init?.body)) as { to: { email: string }[]; subject: string; textContent: string; htmlContent: string };
      correos.push({ para: cuerpo.to[0]!.email, asunto: cuerpo.subject, texto: cuerpo.textContent, html: cuerpo.htmlContent });
      return new Response("{}", { status: 201 });
    });
    prueba = await crearPrueba({ BREVO_API_KEY: "clave-de-prueba", CORREO_REMITENTE: "cauce@ejemplo.test" });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await prueba.app.close();
  });

  it("manda un código de 6 dígitos al correo de la cuenta y no lo devuelve", async () => {
    const r = await recuperar("Campo@Cauce.example").expect(204);
    expect(r.text).toBe("");
    await vi.waitFor(() => expect(codigoDe("campo@cauce.example")).toMatch(/^\d{6}$/));
    const ultimo = correos.at(-1)!;
    const codigo = codigoDe("campo@cauce.example")!;
    // El código va en el asunto y en la primera frase (así Gmail ofrece copiarlo) y el correo lleva HTML y texto.
    expect(ultimo.asunto).toBe(`${codigo} es tu código de verificación de Cauce`);
    expect(ultimo.texto.split("\n")[0]).toBe(`Tu código de verificación de Cauce es ${codigo}.`);
    expect(ultimo.html).toContain(`<strong>${codigo}</strong>`);
  });

  it("responde igual si el correo no existe, y no manda nada", async () => {
    const antes = correos.length;
    await recuperar("nadie@cauce.example").expect(204);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(correos).toHaveLength(antes);
  });

  it("no manda otro código antes de un minuto", async () => {
    const antes = correos.length;
    await recuperar("campo@cauce.example").expect(204);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(correos).toHaveLength(antes);
  });

  it("con el código correcto cambia la clave y abre la sesión; el código no sirve dos veces", async () => {
    const codigo = codigoDe("campo@cauce.example")!;
    const otro = codigo === "000000" ? "111111" : "000000";
    expect((await confirmar("campo@cauce.example", otro).expect(400)).body.error).toMatch(/no es válido/);

    const r = await confirmar("campo@cauce.example", codigo).expect(200);
    expect((r.body as Sesion).usuario.rol).toBe("campo");
    await prueba.publico().post("/api/v1/auth/login").send({ usuario: "campo", clave: "nueva-clave-2026" }).expect(200);
    await prueba.publico().post("/api/v1/auth/login").send({ usuario: "campo", clave: CLAVE_DE_PRUEBA }).expect(401);
    await confirmar("campo@cauce.example", codigo, "otra-clave-2026").expect(400);
  });

  it("después de 5 intentos fallidos el código deja de servir", async () => {
    await recuperar("datos@cauce.example").expect(204);
    await vi.waitFor(() => expect(codigoDe("datos@cauce.example")).toBeDefined());
    const codigo = codigoDe("datos@cauce.example")!;
    const malo = codigo === "999999" ? "888888" : "999999";
    for (let i = 0; i < 5; i++) await confirmar("datos@cauce.example", malo).expect(400);
    expect((await confirmar("datos@cauce.example", codigo).expect(400)).body.error).toMatch(/agotaron/);
  });

  it("el código vence a los 10 minutos", async () => {
    await recuperar("planeacion@cauce.example").expect(204);
    await vi.waitFor(() => expect(codigoDe("planeacion@cauce.example")).toBeDefined());
    const codigo = codigoDe("planeacion@cauce.example")!;
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 11 * 60_000);
    await confirmar("planeacion@cauce.example", codigo).expect(400);
    reloj.mockRestore();
  });

  it("rechaza datos que no tienen la forma pedida", async () => {
    await recuperar("no-es-correo").expect(400);
    await confirmar("campo@cauce.example", "12ab56").expect(400);
    await confirmar("campo@cauce.example", "123456", "corta1").expect(400);
  });
});

describe("sin Brevo", () => {
  const avisos: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    avisos.length = 0;
  });
  const conAvisos = () => vi.spyOn(Logger.prototype, "warn").mockImplementation((mensaje: unknown) => void avisos.push(String(mensaje)));

  it("en desarrollo el código sale en el log, para poder probar en local", async () => {
    conAvisos();
    const prueba = await crearPrueba();
    await prueba.publico().post("/api/v1/auth/recuperar").send({ correo: "campo@cauce.example" }).expect(204);
    await vi.waitFor(() => expect(avisos.join("\n")).toMatch(/solo en desarrollo.*\d{6}/));
    await prueba.app.close();
  });

  it("en producción el código no sale en ningún lado", async () => {
    conAvisos();
    const prueba = await crearPrueba({ NODE_ENV: "production" });
    await prueba.publico().post("/api/v1/auth/recuperar").send({ correo: "campo@cauce.example" }).expect(204);
    await vi.waitFor(() => expect(avisos.join("\n")).toMatch(/sin Brevo/));
    expect(avisos.join("\n")).not.toMatch(/\d{6}/);
    await prueba.app.close();
  });
});

describe("límite de intentos por conexión", () => {
  let prueba: Prueba;
  beforeAll(async () => {
    // crearPrueba ya hace 4 ingresos (uno por rol): con un límite de 6 quedan 2.
    prueba = await crearPrueba({ LIMITE_INGRESOS_POR_MINUTO: "6", LIMITE_RECUPERACION: "2" });
  });
  afterAll(() => prueba.app.close());

  it("después del máximo de ingresos por minuto responde 429, aunque la clave sea correcta", async () => {
    const ingresar = (clave: string) => prueba.publico().post("/api/v1/auth/login").send({ usuario: "planeacion", clave });
    await ingresar("mala-1").expect(401);
    await ingresar("mala-2").expect(401);
    expect((await ingresar(CLAVE_DE_PRUEBA).expect(429)).body.error).toMatch(/Demasiados intentos/);
  });

  it("cuenta por dirección del cliente, tomada de X-Forwarded-For detrás de nginx", async () => {
    await prueba.publico().post("/api/v1/auth/login").set("X-Forwarded-For", "203.0.113.7").send({ usuario: "planeacion", clave: CLAVE_DE_PRUEBA }).expect(200);
  });

  it("también limita los pedidos de código", async () => {
    const pedir = () => prueba.publico().post("/api/v1/auth/recuperar").send({ correo: "nadie@cauce.example" });
    await pedir().expect(204);
    await pedir().expect(204);
    await pedir().expect(429);
  });
});

describe("plantilla del correo de recuperación", () => {
  const base = { nombre: "Campo", codigo: "482913", minutos: 10, intentos: 5, urlWeb: "http://127.0.0.1:8080" };

  it("con URL_WEB pública pide el logo a la web; en local, la marca va sin imagen", () => {
    expect(correoDeRecuperacion({ ...base, urlWeb: "https://demo.ejemplo.test" }).html).toContain('src="https://demo.ejemplo.test/correo/logo.png"');
    expect(correoDeRecuperacion(base).html).not.toContain("<img");
  });

  it("reconoce qué direcciones no puede pedir un cliente de correo", () => {
    for (const local of ["http://localhost:5173", "http://127.0.0.1:8080", "http://[::1]:8080", "http://192.168.1.20", "http://10.0.0.5", "http://172.20.0.3", "http://cauce.localhost", "ftp://ejemplo.test", "no es url"]) {
      expect(esDireccionPublica(local), local).toBe(false);
    }
    for (const publica of ["https://demo-cauce.andersonrueda.com", "https://cauce.ejemplo.test", "http://172.32.0.1"]) expect(esDireccionPublica(publica), publica).toBe(true);
  });

  it("escapa el nombre, que cada quien escribe en su perfil", () => {
    const { html, texto } = correoDeRecuperacion({ ...base, nombre: '<img src=x onerror="alert(1)">' });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(texto).toContain("Hola, <img"); // el texto plano no se interpreta
  });

  it("el código va en una sola pieza y es el único número: la vigencia y los intentos van en letras", () => {
    const { asunto, html, texto } = correoDeRecuperacion(base);
    expect(html).toMatch(/>482913</);
    expect(texto).toContain("Vence en diez minutos");
    expect(texto).toContain("Después de cinco intentos");
    for (const parte of [asunto, texto, html.replace(/<[^>]*>/g, " ")]) expect(parte.match(/\d+/g)?.every((n) => n === "482913")).toBe(true);
  });
});
