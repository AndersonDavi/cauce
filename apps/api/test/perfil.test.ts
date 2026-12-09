import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Sesion, Usuario } from "@cauce/contrato";
import { CLAVE_DE_PRUEBA, crearPrueba, type Prueba } from "./ayudas.js";

// PNG mínimo válido de 1×1.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

let prueba: Prueba;
beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("perfil propio", () => {
  it("cambia nombre y correo, y el cambio se ve en la sesión", async () => {
    const r = await prueba.como("campo").patch("/api/v1/auth/yo").send({ nombre: "  Ana Campo ", correo: "Ana.Campo@cauce.example" }).expect(200);
    expect(r.body).toMatchObject({ id_usuario: "u-campo", nombre: "Ana Campo", correo: "ana.campo@cauce.example", rol: "campo" });
    expect((await prueba.como("campo").get("/api/v1/auth/yo").expect(200)).body.nombre).toBe("Ana Campo");
    // El correo nuevo también sirve para ingresar.
    await prueba.publico().post("/api/v1/auth/login").send({ usuario: "ana.campo@cauce.example", clave: CLAVE_DE_PRUEBA }).expect(200);
  });

  it("no acepta datos inválidos, un correo ajeno ni cambiar el rol", async () => {
    await prueba.como("campo").patch("/api/v1/auth/yo").send({}).expect(400);
    await prueba.como("campo").patch("/api/v1/auth/yo").send({ correo: "no-es-correo" }).expect(400);
    expect((await prueba.como("campo").patch("/api/v1/auth/yo").send({ correo: "planeacion@cauce.example" }).expect(409)).body.error).toMatch(/correo/);
    const r = await prueba.como("campo").patch("/api/v1/auth/yo").send({ nombre: "Ana Campo", rol: "planeacion" }).expect(200);
    expect((r.body as Usuario).rol).toBe("campo");
    await prueba.publico().patch("/api/v1/auth/yo").send({ nombre: "Nadie" }).expect(401);
  });

  it("sube y quita la foto; solo acepta imágenes de verdad", async () => {
    const conFoto = await prueba.como("planeacion").put("/api/v1/auth/yo/foto").attach("foto", PNG, "yo.png").expect(200);
    expect((conFoto.body as Usuario).foto_url).toMatch(/^data:image\/png;base64,/);
    const falsa = await prueba.como("planeacion").put("/api/v1/auth/yo/foto").attach("foto", Buffer.from("<script>alert(1)</script>"), "yo.png").expect(400);
    expect(falsa.body.error).toMatch(/JPG, PNG o WebP/);
    await prueba.como("planeacion").put("/api/v1/auth/yo/foto").attach("foto", Buffer.alloc(2 * 1024 * 1024 + 10, 1), "grande.png").expect(413);
    expect(((await prueba.como("planeacion").delete("/api/v1/auth/yo/foto").expect(200)).body as Usuario).foto_url).toBeNull();
  });

  it("cambia la clave solo con la actual y con una nueva que cumpla", async () => {
    const datos = prueba.como("admin_datos");
    expect((await datos.post("/api/v1/auth/yo/clave").send({ actual: "otra", nueva: "nueva-clave-2026" }).expect(400)).body.error).toMatch(/actual/);
    await datos.post("/api/v1/auth/yo/clave").send({ actual: CLAVE_DE_PRUEBA, nueva: "corta1" }).expect(400);
    await datos.post("/api/v1/auth/yo/clave").send({ actual: CLAVE_DE_PRUEBA, nueva: "sololetrasaqui" }).expect(400);
    await datos.post("/api/v1/auth/yo/clave").send({ actual: CLAVE_DE_PRUEBA, nueva: "nueva-clave-2026" }).expect(204);
    await prueba.publico().post("/api/v1/auth/login").send({ usuario: "datos", clave: CLAVE_DE_PRUEBA }).expect(401);
    const r = await prueba.publico().post("/api/v1/auth/login").send({ usuario: "datos", clave: "nueva-clave-2026" }).expect(200);
    expect((r.body as Sesion).usuario.rol).toBe("admin_datos");
    // La clave de los demás no cambió.
    await prueba.publico().post("/api/v1/auth/login").send({ usuario: "campo", clave: CLAVE_DE_PRUEBA }).expect(200);
  });
});
