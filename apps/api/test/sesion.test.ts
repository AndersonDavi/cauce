import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Sesion } from "@cauce/contrato";
import { CLAVE_DE_PRUEBA, crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("ingreso", () => {
  it("entrega un token y el usuario, sin datos de más", async () => {
    const r = await prueba.publico().post("/api/v1/auth/login").send({ usuario: "Planeacion ", clave: CLAVE_DE_PRUEBA }).expect(200);
    const sesion = r.body as Sesion;
    expect(sesion.usuario).toEqual({ id_usuario: "u-planeacion", nombre: "Planeación (demo)", rol: "planeacion", correo: "planeacion@cauce.example", foto_url: null });
    expect(sesion.token.split(".")).toHaveLength(3);
    expect(JSON.stringify(r.body)).not.toContain(CLAVE_DE_PRUEBA);
  });

  it("no dice si falló el usuario o la clave", async () => {
    const malaClave = await prueba.publico().post("/api/v1/auth/login").send({ usuario: "planeacion", clave: "otra" }).expect(401);
    const malUsuario = await prueba.publico().post("/api/v1/auth/login").send({ usuario: "nadie", clave: CLAVE_DE_PRUEBA }).expect(401);
    expect(malaClave.body).toEqual({ error: "Usuario o clave incorrectos" });
    expect(malUsuario.body).toEqual(malaClave.body);
    await prueba.publico().post("/api/v1/auth/login").send({ usuario: "planeacion" }).expect(400);
  });

  it("GET /auth/yo devuelve el usuario de la sesión", async () => {
    expect((await prueba.como("campo").get("/api/v1/auth/yo").expect(200)).body).toMatchObject({ id_usuario: "u-campo", nombre: "Campo (demo)", rol: "campo" });
    const conCorreo = await prueba.publico().post("/api/v1/auth/login").send({ usuario: "campo@cauce.example", clave: CLAVE_DE_PRUEBA }).expect(200);
    expect((conCorreo.body as Sesion).usuario.rol).toBe("campo");
  });
});

describe("roles según el contrato", () => {
  it("sin sesión solo pasan las rutas públicas", async () => {
    await prueba.publico().get("/api/v1/salud").expect(200);
    expect((await prueba.publico().get("/api/v1/cargas").expect(401)).body).toEqual({ error: "Hay que iniciar sesión" });
    expect((await prueba.publico().get("/api/v1/auth/yo").expect(401)).body).toEqual({ error: "Hay que iniciar sesión" });
  });

  it("un token inválido o manipulado no sirve", async () => {
    const r = await prueba.publico().get("/api/v1/cargas").set("Authorization", "Bearer no.es.un-token").expect(401);
    expect(r.body.error).toMatch(/sesión/);
    const bueno = ((await prueba.publico().post("/api/v1/auth/login").send({ usuario: "campo", clave: CLAVE_DE_PRUEBA })).body as Sesion).token;
    const [cabecera, , firma] = bueno.split(".");
    const comoPlaneacion = Buffer.from(JSON.stringify({ sub: "u-planeacion", rol: "planeacion" })).toString("base64url");
    await prueba.publico().get("/api/v1/cargas").set("Authorization", `Bearer ${cabecera}.${comoPlaneacion}.${firma}`).expect(401);
  });

  it("campo consulta las cargas pero no puede subir", async () => {
    await prueba.como("campo").get("/api/v1/cargas").expect(200);
    const r = await prueba.como("campo").post("/api/v1/cargas").attach("archivo", Buffer.from("a,b\n1,2\n"), "a.csv").field("conjunto", "costos").expect(403);
    expect(r.body).toEqual({ error: "Tu rol no tiene permiso para esto" });
  });

  it("admin de datos y planeación sí suben, y la carga queda a su nombre", async () => {
    const csv = "intervencion,unidad,costo_referencia_cop\nVisita técnica de evaluación,visita,350000\n";
    const r = await prueba.como("admin_datos").post("/api/v1/cargas").attach("archivo", Buffer.from(csv), "costos.csv").field("conjunto", "costos").field("modo", "cambios").expect(201);
    expect(r.body.usuario).toBe("Datos (demo)");
  });
});
