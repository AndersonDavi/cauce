// Archivos como llegan de verdad: Excel con otras cabeceras, CSV en Windows-1252, GeoJSON dañado, sample ausente.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Carga } from "@cauce/contrato";
import { leerFilas, leerTexto } from "../src/cleaning/archivo.js";
import { limpiarCostos } from "../src/cleaning/referencia.js";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");
const sample = (nombre: string) => readFileSync(join(SAMPLE, nombre));

async function xlsx(filas: (string | number | null | object)[][]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet("datos");
  for (const fila of filas) hoja.addRow(fila);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

describe("lectura de archivos", () => {
  it("lee un CSV guardado por Excel en Windows-1252 sin dañar tildes ni eñes", () => {
    const latin1 = Buffer.from("barrio;costo\nSanta Inés;1,5\nLa Peña;2\n", "latin1");
    expect(leerTexto({ nombre: "a.csv", contenido: latin1 })).toContain("Santa Inés");
    expect(leerTexto({ nombre: "a.csv", contenido: Buffer.from("﻿Santa Inés", "utf8") })).toBe("Santa Inés");
  });

  it("da a las cabeceras de XLSX los mismos nombres que a las de CSV", async () => {
    const contenido = await xlsx([
      ["ID Inmueble", "Latitud", " LONGITUD ", "Código-Predial"],
      ["INM-1", 10.96, -74.78, null],
    ]);
    expect(await leerFilas({ nombre: "a.xlsx", contenido })).toEqual([{ id_inmueble: "INM-1", latitud: "10.96", longitud: "-74.78", codigo_predial: "" }]);
  });

  it("en un XLSX con una columna repetida toma el primer valor no vacío, igual que en un CSV", async () => {
    const contenido = await xlsx([
      ["intervencion", "Costo Referencia COP", "costo_referencia_cop"],
      ["Visita", null, 350000],
      ["Muro", 3200000, ""],
    ]);
    const filas = await leerFilas({ nombre: "a.xlsx", contenido });
    expect(filas).toEqual([
      { intervencion: "Visita", costo_referencia_cop: "350000" },
      { intervencion: "Muro", costo_referencia_cop: "3200000" },
    ]);
    expect(limpiarCostos(filas).hallazgos).toMatchObject([{ tipo: "columna_repetida", ids: ["costo_referencia_cop"] }]);
  });

  it("una fórmula sin resultado guardado queda vacía, no como texto basura", async () => {
    const contenido = await xlsx([
      ["intervencion", "costo_referencia_cop"],
      ["Visita", { formula: "A1*2" }],
    ]);
    expect(await leerFilas({ nombre: "a.xlsx", contenido })).toEqual([{ intervencion: "Visita", costo_referencia_cop: "" }]);
  });

  it("rechaza un archivo sin filas de datos", async () => {
    await expect(leerFilas({ nombre: "a.csv", contenido: Buffer.from("id_inmueble,latitud\n") })).rejects.toThrow(/no tiene filas/);
    await expect(leerFilas({ nombre: "a.xlsx", contenido: Buffer.from("esto no es un xlsx") })).rejects.toThrow(/XLSX/);
  });
});

describe("cargas con archivos difíciles", () => {
  let prueba: Prueba;
  const subir = (contenido: Buffer | string, nombre: string, campos: Record<string, string>, campo = "archivo") => {
    const r = prueba.como("admin_datos").post("/api/v1/cargas").attach(campo, Buffer.from(contenido), nombre);
    for (const [k, v] of Object.entries(campos)) r.field(k, v);
    return r;
  };

  beforeAll(async () => {
    prueba = await crearPrueba();
  });
  afterAll(() => prueba.app.close());

  it("acepta inmuebles en XLSX con cabeceras escritas de otra forma", async () => {
    const [cabecera, ...filas] = sample("inmuebles.csv").toString("utf8").trimEnd().split(/\r?\n/);
    const otras = cabecera!.split(",").map((c) => c.replace(/_/g, " ").toUpperCase());
    const contenido = await xlsx([otras, ...filas.slice(0, 10).map((f) => f.split(","))]);
    const carga: Carga = (await subir(contenido, "INMUEBLES.XLSX", { conjunto: "inmuebles", modo: "cambios" }).expect(201)).body;
    expect(carga.estado).toBe("lista");
    expect(carga.reporte.filas_validas).toBe(10);
  });

  it("sube una versión nueva de zonas", async () => {
    const carga: Carga = (await subir(sample("zonas_amenaza.geojson"), "zonas.geojson", { conjunto: "zonas" }).expect(201)).body;
    expect(carga).toMatchObject({ conjunto: "zonas", estado: "lista", registros: 35 });
  });

  it("un GeoJSON que no tiene la forma esperada es un error de quien sube, no un 500", async () => {
    for (const cuerpo of ["null", '{"features":[null]}', "[1,2,3]", '"texto"']) {
      const r = await subir(cuerpo, "zonas.geojson", { conjunto: "zonas" });
      expect(r.status, cuerpo).toBeLessThan(500);
      if (r.status === 201) expect((r.body as Carga).estado, cuerpo).toBe("con_errores");
      else expect(r.body.error, cuerpo).toMatch(/zonas/);
    }
    const noJson: Carga = (await subir("esto no es json", "zonas.geojson", { conjunto: "zonas" }).expect(201)).body;
    expect(noJson.estado).toBe("con_errores");
    // Las zonas vigentes siguen siendo las buenas: se pueden seguir cargando inmuebles.
    await subir(sample("inmuebles.csv"), "inmuebles.csv", { conjunto: "inmuebles" }).expect(201);
  });

  it("explica cuando el archivo va en otro campo del formulario", async () => {
    const r = await subir("a,b\n1,2\n", "datos.csv", { conjunto: "costos" }, "file").expect(400);
    expect(r.body.error).toMatch(/campo «archivo»/);
  });

  it("rechaza un CSV que solo trae la cabecera", async () => {
    const r = await subir("id_inmueble,latitud,longitud\n", "vacio.csv", { conjunto: "inmuebles" }).expect(400);
    expect(r.body.error).toMatch(/no tiene filas/);
  });
});

describe("arranque sin sample", () => {
  let prueba: Prueba;
  beforeAll(async () => {
    prueba = await crearPrueba({ CARPETA_SAMPLE: join(SAMPLE, "no-existe") });
  });
  afterAll(() => prueba.app.close());

  it("la API arranca vacía y pide los datos en orden", async () => {
    const api = prueba.como("admin_datos");
    expect((await api.get("/api/v1/cargas").expect(200)).body).toEqual([]);
    const sinZonas = await api.post("/api/v1/cargas").attach("archivo", sample("inmuebles.csv"), "inmuebles.csv").field("conjunto", "inmuebles").expect(409);
    expect(sinZonas.body.error).toMatch(/zonas/);
    await api.post("/api/v1/cargas").attach("archivo", sample("zonas_amenaza.geojson"), "zonas.geojson").field("conjunto", "zonas").expect(201);
    const inmuebles: Carga = (await api.post("/api/v1/cargas").attach("archivo", sample("inmuebles.csv"), "inmuebles.csv").field("conjunto", "inmuebles").expect(201)).body;
    expect(inmuebles).toMatchObject({ id_carga: "carga-002", estado: "lista", registros: 910 });
  });
});
