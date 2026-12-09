import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AlertaLluvia } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");

describe("alertas por lluvia", () => {
  let prueba: Prueba;
  let alertas: AlertaLluvia[];
  beforeAll(async () => {
    prueba = await crearPrueba();
    alertas = (await prueba.publico().get("/api/v1/alertas").expect(200)).body;
  });
  afterAll(() => prueba.app.close());

  it("con la lluvia de septiembre del sample, 10 zonas pasan su umbral: una alerta por zona", () => {
    expect(alertas.map((a) => a.id_zona).sort()).toEqual(["ZD-01", "ZD-03", "ZD-04", "ZI-01", "ZI-02", "ZI-03", "ZI-04", "ZI-05", "ZI-06", "ZI-07"]);
    for (const a of alertas) {
      expect(Object.keys(a).sort()).toEqual(["fecha_hora", "id_alerta", "id_estacion", "id_zona", "lluvia_mm_h", "umbral_mm_h"]);
      expect(a.lluvia_mm_h).toBeGreaterThan(a.umbral_mm_h);
      expect(a.fecha_hora).toMatch(/^2026-09-\d{2} \d{2}:00$/);
    }
  });

  it("van de la que más pasó su umbral a la que menos, con la lectura más alta de la zona", () => {
    const razon = alertas.map((a) => a.lluvia_mm_h / a.umbral_mm_h);
    expect(razon).toEqual([...razon].sort((x, y) => y - x));
    // ZI-01: estación Suroriente, umbral 25. Pasó a la 1 p. m. (32,5 mm) y a las 2 p. m. (38 mm): queda la más alta.
    expect(alertas.find((a) => a.id_zona === "ZI-01")).toEqual({ id_alerta: "ALR-ZI-01-202609161400", id_zona: "ZI-01", id_estacion: "EST-02", fecha_hora: "2026-09-16 14:00", lluvia_mm_h: 38, umbral_mm_h: 25 });
  });

  it("las ve el público y los funcionarios, igual", async () => {
    expect((await prueba.como("campo").get("/api/v1/alertas").expect(200)).body).toEqual(alertas);
  });
});

describe("sin zonas cargadas", () => {
  let prueba: Prueba;
  beforeAll(async () => {
    prueba = await crearPrueba({ CARPETA_SAMPLE: join(SAMPLE, "no-existe") });
  });
  afterAll(() => prueba.app.close());

  it("no hay alertas ni borradores", async () => {
    expect((await prueba.publico().get("/api/v1/alertas").expect(200)).body).toEqual([]);
    expect((await prueba.como("planeacion").get("/api/v1/notificaciones").expect(200)).body).toEqual([]);
  });
});
