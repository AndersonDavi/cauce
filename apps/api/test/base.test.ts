import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearApp } from "../src/app.js";
import { leerConfig } from "../src/config.js";

let app: INestApplication;

beforeAll(async () => {
  app = await crearApp(leerConfig({ ALMACEN: "memoria" }), { silenciosa: true });
  await app.init();
});
afterAll(() => app.close());

describe("API base", () => {
  it("responde el estado y carga el motor", async () => {
    const r = await request(app.getHttpServer()).get("/api/v1/salud").expect(200);
    expect(r.body).toEqual({ estado: "ok", almacen: "memoria", motor: true });
  });

  it("los errores salen como { error } en español", async () => {
    const r = await request(app.getHttpServer()).get("/api/v1/no-existe").expect(404);
    expect(r.body).toEqual({ error: "No existe lo que se pidió" });
  });

  it("publica la documentación OpenAPI", async () => {
    const r = await request(app.getHttpServer()).get("/api/v1/docs.json").expect(200);
    expect(r.body.paths["/api/v1/salud"]).toBeDefined();
  });
});
