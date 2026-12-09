import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EstacionLluvia, LecturaLluvia, ZonasGeoJSON } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

let prueba: Prueba;
const api = () => prueba.como("campo");

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("lluvia del sample", () => {
  it("pide sesión", async () => {
    await prueba.publico().get("/api/v1/lluvia/estaciones").expect(401);
    await prueba.publico().get("/api/v1/lluvia").expect(401);
  });

  it("las estaciones traen las zonas que cubren, y son zonas que existen", async () => {
    const estaciones: EstacionLluvia[] = (await api().get("/api/v1/lluvia/estaciones").expect(200)).body;
    const zonas: ZonasGeoJSON = (await api().get("/api/v1/zonas").expect(200)).body;
    const ids = new Set(zonas.features.map((f) => f.properties.id_zona));

    expect(estaciones).toHaveLength(4);
    expect(estaciones[0]).toEqual({ id_estacion: "EST-01", nombre: "Estación Suroccidente", latitud: 10.945, longitud: -74.825, zonas_cubiertas: ["ZI-04", "ZI-05", "ZD-02", "ZD-03", "ZD-04", "ZD-05", "ZF-01"] });
    for (const estacion of estaciones) {
      expect(estacion.zonas_cubiertas.length).toBeGreaterThan(0);
      for (const zona of estacion.zonas_cubiertas) expect(ids.has(zona)).toBe(true);
    }
  });

  it("devuelve la lluvia horaria de septiembre de todas las estaciones", async () => {
    const lecturas: LecturaLluvia[] = (await api().get("/api/v1/lluvia").expect(200)).body;
    expect(lecturas).toHaveLength(4 * 30 * 24);
    expect(lecturas[0]).toEqual({ id_estacion: "EST-01", fecha_hora: "2026-09-01 00:00", lluvia_mm: 0 });
    expect(lecturas.some((l) => l.lluvia_mm > 0)).toBe(true);
  });

  it("filtra por estación y por fechas; un día en «hasta» incluye el día completo", async () => {
    const dia: LecturaLluvia[] = (await api().get("/api/v1/lluvia").query({ id_estacion: "EST-02", desde: "2026-09-10", hasta: "2026-09-10" }).expect(200)).body;
    expect(dia).toHaveLength(24);
    expect(new Set(dia.map((l) => l.id_estacion))).toEqual(new Set(["EST-02"]));
    expect(dia[0]!.fecha_hora).toBe("2026-09-10 00:00");
    expect(dia.at(-1)!.fecha_hora).toBe("2026-09-10 23:00");

    const horas: LecturaLluvia[] = (await api().get("/api/v1/lluvia").query({ id_estacion: "EST-02", desde: "2026-09-10 06:00", hasta: "2026-09-10 08:00" }).expect(200)).body;
    expect(horas.map((l) => l.fecha_hora)).toEqual(["2026-09-10 06:00", "2026-09-10 07:00", "2026-09-10 08:00"]);

    expect((await api().get("/api/v1/lluvia").query({ id_estacion: "EST-99" }).expect(200)).body).toEqual([]);
    // Un filtro vacío cuenta como no enviado.
    expect((await api().get("/api/v1/lluvia").query({ id_estacion: "", desde: "" }).expect(200)).body).toHaveLength(4 * 30 * 24);
  });

  it("rechaza fechas con otro formato", async () => {
    const r = await api().get("/api/v1/lluvia").query({ desde: "10/09/2026" }).expect(400);
    expect(r.body.error).toMatch(/AAAA-MM-DD/);
  });
});
