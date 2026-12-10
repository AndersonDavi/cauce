import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Carga, DiferenciaCargas, TipoHallazgo } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");
const sample = (nombre: string) => readFileSync(join(SAMPLE, nombre));

let prueba: Prueba;
// Planeación puede subir y consultar cargas.
const api = () => prueba.como("planeacion");
const subir = (contenido: Buffer | string, nombre: string, campos: Record<string, string> = {}) => {
  const r = api().post("/api/v1/cargas").attach("archivo", Buffer.from(contenido), nombre);
  for (const [k, v] of Object.entries(campos)) r.field(k, v);
  return r;
};
const cantidad = (carga: Carga, tipo: TipoHallazgo) => carga.reporte.hallazgos.find((h) => h.tipo === tipo)?.cantidad ?? 0;

beforeAll(async () => {
  prueba = await crearPrueba();
});
afterAll(() => prueba.app.close());

describe("carga inicial del sample", () => {
  let cargas: Carga[];
  beforeAll(async () => {
    cargas = (await api().get("/api/v1/cargas").expect(200)).body;
  });

  it("deja una versión lista de cada conjunto", () => {
    expect(cargas.map((c) => c.conjunto)).toEqual(["zonas", "inmuebles", "hogares", "eventos", "costos"]);
    expect(cargas.every((c) => c.estado === "lista" && c.usuario === "sistema")).toBe(true);
    expect(cargas.map((c) => c.registros)).toEqual([35, 910, 1220, 140, 8]);
  });

  it("limpia los inmuebles y reporta los errores intencionales del sample", () => {
    const inmuebles = cargas.find((c) => c.conjunto === "inmuebles")!;
    expect(inmuebles.reporte).toMatchObject({ archivo: "inmuebles.csv", filas_leidas: 915, filas_validas: 910 });
    expect(cantidad(inmuebles, "duplicado")).toBe(5);
    expect(cantidad(inmuebles, "coordenadas_invertidas")).toBe(3);
    expect(cantidad(inmuebles, "barrio_inconsistente")).toBe(6);
    expect(cantidad(inmuebles, "vacio_material")).toBe(15);
    expect(cantidad(inmuebles, "vacio_estado")).toBe(22);
    expect(cantidad(inmuebles, "construccion_nueva")).toBe(41);
    expect(cantidad(inmuebles, "sin_visita_tecnica")).toBe(290);
    expect(inmuebles.reporte.hallazgos.find((h) => h.tipo === "coordenadas_invertidas")!.ids.sort()).toEqual(["INM-00067", "INM-00142", "INM-00259"]);
  });

  it("cuenta los inmuebles y hogares que quedan vigentes", () => {
    const ultima = cargas.at(-1)!;
    expect(ultima.inmuebles).toBe(910);
    expect(ultima.hogares).toBe(1220);
  });

  it("entrega una carga por su id", async () => {
    const r = await api().get(`/api/v1/cargas/${cargas[1]!.id_carga}`).expect(200);
    expect(r.body).toEqual(cargas[1]);
  });
});

describe("subir una carga", () => {
  const csv = sample("inmuebles.csv").toString("utf8");
  const [cabecera, ...filas] = csv.trimEnd().split(/\r?\n/);

  it("el mismo archivo completo no cambia nada frente a la versión vigente", async () => {
    const nueva: Carga = (await subir(csv, "inmuebles.csv", { conjunto: "inmuebles", modo: "completo" }).expect(201)).body;
    expect(nueva).toMatchObject({ conjunto: "inmuebles", estado: "lista", registros: 910, usuario: "Planeación (demo)" });
    const d: DiferenciaCargas = (await api().get("/api/v1/cargas/diferencia").query({ desde: "carga-002", hasta: nueva.id_carga }).expect(200)).body;
    expect([d.inmuebles_nuevos, d.inmuebles_retirados, d.inmuebles_cambiados, d.construcciones_nuevas]).toEqual([[], [], [], []]);
  });

  it("en modo cambios agrega y corrige sin retirar ninguno", async () => {
    const columnas = cabecera!.split(",");
    const primera = filas[0]!.split(",");
    const corregida = [...primera];
    corregida[columnas.indexOf("estado_estructural")] = primera[columnas.indexOf("estado_estructural")] === "Malo" ? "Bueno" : "Malo";
    const nuevo = [...primera];
    nuevo[columnas.indexOf("id_inmueble")] = "INM-99001";
    const cambios = [cabecera, corregida.join(","), nuevo.join(",")].join("\n");

    const antes: Carga[] = (await api().get("/api/v1/cargas").expect(200)).body;
    const vigente = antes.filter((c) => c.conjunto === "inmuebles" && c.estado === "lista").at(-1)!;
    const carga: Carga = (await subir(cambios, "cambios.csv", { conjunto: "inmuebles", modo: "cambios" }).expect(201)).body;
    expect(carga).toMatchObject({ estado: "lista", registros: 911, inmuebles: 911 });
    expect(carga.reporte).toMatchObject({ filas_leidas: 2, filas_validas: 2 });

    const d: DiferenciaCargas = (await api().get("/api/v1/cargas/diferencia").query({ desde: vigente.id_carga, hasta: carga.id_carga }).expect(200)).body;
    expect(d.inmuebles_nuevos).toEqual(["INM-99001"]);
    expect(d.inmuebles_cambiados).toEqual([primera[columnas.indexOf("id_inmueble")]]);
    expect(d.inmuebles_retirados).toEqual([]);
  });

  it("una carga completa que retiraría más del 20 % queda con errores y la versión vigente no cambia", async () => {
    const vigente = (await api().get("/api/v1/cargas").expect(200)).body.filter((c: Carga) => c.conjunto === "inmuebles" && c.vigente).at(-1) as Carga;
    const parcial = [cabecera, ...filas.slice(0, 5)].join("\n");
    const carga: Carga = (await subir(parcial, "pocos.csv", { conjunto: "inmuebles", modo: "completo" }).expect(201)).body;
    expect(carga).toMatchObject({ estado: "con_errores", registros: 0, vigente: false, inmuebles: vigente.inmuebles });
    expect(carga.reporte.filas_validas).toBe(5);
    expect(cantidad(carga, "retiro_excesivo")).toBe(vigente.inmuebles - 5);
    expect(carga.reporte.hallazgos.find((h) => h.tipo === "retiro_excesivo")!.accion).toMatch(/Solo cambios/);
    // La vigente sigue siendo la misma.
    expect((await api().get(`/api/v1/cargas/${vigente.id_carga}`).expect(200)).body.vigente).toBe(true);

    // El mismo archivo como «solo cambios» sí queda listo: no retira nada.
    const cambios: Carga = (await subir(parcial, "pocos.csv", { conjunto: "inmuebles", modo: "cambios" }).expect(201)).body;
    expect(cambios).toMatchObject({ estado: "lista", registros: vigente.inmuebles });
    expect(cantidad(cambios, "retiro_excesivo")).toBe(0);
  });

  it("lee XLSX igual que CSV", async () => {
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet("inmuebles");
    hoja.addRow(cabecera!.split(","));
    for (const fila of filas.slice(0, 25)) hoja.addRow(fila.split(",").map((v) => (v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v)));
    const xlsx = Buffer.from(await libro.xlsx.writeBuffer());

    const deXlsx: Carga = (await subir(xlsx, "inmuebles.xlsx", { conjunto: "inmuebles", modo: "cambios" }).expect(201)).body;
    const deCsv: Carga = (await subir([cabecera, ...filas.slice(0, 25)].join("\n"), "inmuebles.csv", { conjunto: "inmuebles", modo: "cambios" }).expect(201)).body;
    expect(deXlsx.estado).toBe("lista");
    expect(deXlsx.reporte.filas_validas).toBe(25);
    expect(deXlsx.reporte.hallazgos).toEqual(deCsv.reporte.hallazgos);
  });

  it("conserva las tildes del nombre del archivo", async () => {
    const carga: Carga = (await subir(sample("costos_referencia.csv"), "costos año 2027.csv", { conjunto: "costos" }).expect(201)).body;
    expect(carga.reporte.archivo).toBe("costos año 2027.csv");
    expect(carga).toMatchObject({ conjunto: "costos", estado: "lista", registros: 8 });
  });

  it("sin columnas obligatorias queda con errores y no reemplaza la versión vigente", async () => {
    const carga: Carga = (await subir("nombre,valor\na,1\n", "otra-cosa.csv", { conjunto: "inmuebles" }).expect(201)).body;
    expect(carga).toMatchObject({ estado: "con_errores", registros: 0 });
    expect(carga.reporte.hallazgos[0]).toMatchObject({ tipo: "fila_invalida" });
    expect(carga.inmuebles).toBeGreaterThanOrEqual(910);
    await api().get("/api/v1/cargas/diferencia").query({ desde: "carga-002", hasta: carga.id_carga }).expect(409);
  });

  it("enmascara un teléfono completo de un hogar y lo reporta", async () => {
    const [cabeceraHogares, primerHogar] = sample("hogares.csv").toString("utf8").split(/\r?\n/);
    const columnas = cabeceraHogares!.split(",");
    const hogar = primerHogar!.split(",");
    hogar[columnas.indexOf("telefono_enmascarado")] = "3001234567";
    const carga: Carga = (await subir([cabeceraHogares, hogar.join(",")].join("\n"), "hogares.csv", { conjunto: "hogares", modo: "cambios" }).expect(201)).body;
    expect(carga.estado).toBe("lista");
    expect(cantidad(carga, "dato_sensible")).toBe(1);
    expect(JSON.stringify(carga)).not.toContain("3001234567");
  });

  it("rechaza con un mensaje claro lo que no se puede procesar", async () => {
    const sinArchivo = await api().post("/api/v1/cargas").field("conjunto", "inmuebles").expect(400);
    expect(sinArchivo.body.error).toMatch(/archivo/);
    expect((await subir("x", "datos.pdf", { conjunto: "inmuebles" }).expect(400)).body.error).toMatch(/CSV o XLSX/);
    expect((await subir(csv, "inmuebles.csv", { conjunto: "lluvia" }).expect(400)).body.error).toMatch(/conjunto/);
    expect((await subir(csv, "zonas.csv", { conjunto: "zonas" }).expect(400)).body.error).toMatch(/GeoJSON/);
    expect((await api().get("/api/v1/cargas/carga-999").expect(404)).body).toEqual({ error: "No existe la carga carga-999" });
    await api().get("/api/v1/cargas/diferencia").expect(400);
    await api().get("/api/v1/cargas/diferencia").query({ desde: "carga-001", hasta: "carga-002" }).expect(400);
  });
});
