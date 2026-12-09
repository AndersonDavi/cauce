// Lo que el servidor no deja pasar aunque la limpieza lo acepte: teléfonos completos y geometrías mal formadas.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Carga, Hogar, ZonasGeoJSON } from "@cauce/contrato";
import { asegurarHogares, asegurarZonas, geometriaValida, telefonoSeguro } from "../src/limpieza/resguardo.js";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");
const sample = (nombre: string) => readFileSync(join(SAMPLE, nombre), "utf8");

describe("teléfonos", () => {
  it("no toca lo que ya viene enmascarado ni lo que no es un teléfono", () => {
    for (const valor of ["300***1234", "***1234", "314***6696", "", "no tiene", "12345"]) expect(telefonoSeguro(valor)).toEqual({ valor, cambio: false });
  });

  it("enmascara cualquier número completo, ocultando al menos 3 dígitos", () => {
    expect(telefonoSeguro("3001234567")).toEqual({ valor: "300***4567", cambio: true });
    expect(telefonoSeguro("+57 300 123 4567")).toEqual({ valor: "573***4567", cambio: true });
    expect(telefonoSeguro("3456789")).toEqual({ valor: "***6789", cambio: true }); // fijo de 7 dígitos
    expect(telefonoSeguro("300*1234567")).toEqual({ valor: "300***4567", cambio: true }); // un asterisco no lo enmascara
    expect(telefonoSeguro("300***12345678")).toEqual({ valor: "300***5678", cambio: true });
  });

  it("deja el cambio en el reporte sin repetir hogares", () => {
    const hogar = (id: string, telefono: string) => ({ id_hogar: id, telefono_enmascarado: telefono }) as Hogar;
    const previos = [{ tipo: "dato_sensible" as const, cantidad: 1, ids: ["HOG-1"], accion: "Teléfono enmascarado" }];
    const r = asegurarHogares([hogar("HOG-1", "300***1234"), hogar("HOG-2", "3456789"), hogar("HOG-3", "300*1234567")], previos);
    expect(r.hogares.map((h) => h.telefono_enmascarado)).toEqual(["300***1234", "***6789", "300***4567"]);
    expect(r.hallazgos).toEqual([{ tipo: "dato_sensible", cantidad: 3, ids: ["HOG-1", "HOG-2", "HOG-3"], accion: "Teléfono enmascarado" }]);
  });
});

describe("geometrías de zonas", () => {
  const anillo = [[-74.78, 10.97], [-74.77, 10.97], [-74.77, 10.96], [-74.78, 10.97]];

  it("acepta polígonos y líneas bien formados y todo el sample", () => {
    expect(geometriaValida({ type: "Polygon", coordinates: [anillo] })).toBe(true);
    expect(geometriaValida({ type: "LineString", coordinates: [anillo[0], anillo[1]] })).toBe(true);
    const zonas = JSON.parse(sample("zonas_amenaza.geojson")) as ZonasGeoJSON;
    expect(zonas.features.every((f) => geometriaValida(f.geometry))).toBe(true);
  });

  it("rechaza anillos rotos, coordenadas que no son números y tipos que no se usan", () => {
    for (const geometria of [
      null,
      { type: "Polygon", coordinates: [anillo, 5] },
      { type: "Polygon", coordinates: [anillo, "x"] },
      { type: "Polygon", coordinates: [[[-74.78, 10.97], [-74.77, 10.97]]] },
      { type: "Polygon", coordinates: [[["a", "b"], [1, 2], [3, 4], [5, 6]]] },
      { type: "Polygon", coordinates: [[[-740, 10.97], [-74.77, 10.97], [-74.77, 10.96], [-740, 10.97]]] },
      { type: "LineString", coordinates: [anillo[0]] },
      { type: "Point", coordinates: [-74.78, 10.97] },
    ])
      expect(geometriaValida(geometria), JSON.stringify(geometria)).toBe(false);
  });

  it("descarta el elemento dañado y conserva los demás", () => {
    const zonas = JSON.parse(sample("zonas_amenaza.geojson")) as ZonasGeoJSON;
    (zonas.features[0]!.geometry as { coordinates: unknown[] }).coordinates.push(5);
    const r = asegurarZonas(zonas, []);
    expect(r.zonas.features).toHaveLength(34);
    expect(r.hallazgos).toMatchObject([{ tipo: "fila_invalida", cantidad: 1 }]);
  });
});

describe("en una carga real", () => {
  let prueba: Prueba;
  const subir = (contenido: string, nombre: string, campos: Record<string, string>) => {
    const r = prueba.como("admin_datos").post("/api/v1/cargas").attach("archivo", Buffer.from(contenido), nombre);
    for (const [k, v] of Object.entries(campos)) r.field(k, v);
    return r;
  };
  beforeAll(async () => {
    prueba = await crearPrueba();
  });
  afterAll(() => prueba.app.close());

  it("un teléfono fijo completo o con un asterisco suelto queda reportado y no sale en la respuesta", async () => {
    const [cabecera, uno, dos] = sample("hogares.csv").split(/\r?\n/);
    const columnas = cabecera!.split(",");
    const con = (fila: string, telefono: string) => {
      const valores = fila.split(",");
      valores[columnas.indexOf("telefono_enmascarado")] = telefono;
      return valores.join(",");
    };
    const csv = [cabecera, con(uno!, "3456789"), con(dos!, "300*1234567")].join("\n");
    const carga: Carga = (await subir(csv, "hogares.csv", { conjunto: "hogares", modo: "cambios" }).expect(201)).body;
    expect(carga.estado).toBe("lista");
    expect(carga.reporte.hallazgos.find((h) => h.tipo === "dato_sensible")).toMatchObject({ cantidad: 2 });
    expect(JSON.stringify(carga)).not.toMatch(/3456789|1234567/);
  });

  it("una zona con un anillo roto no llega a ser vigente ni bloquea las cargas de inmuebles", async () => {
    const zonas = JSON.parse(sample("zonas_amenaza.geojson")) as ZonasGeoJSON;
    (zonas.features[0]!.geometry as { coordinates: unknown[] }).coordinates.push(5);
    const carga: Carga = (await subir(JSON.stringify(zonas), "zonas.geojson", { conjunto: "zonas" }).expect(201)).body;
    expect(carga).toMatchObject({ estado: "lista", registros: 34 });
    expect(carga.reporte.hallazgos.find((h) => h.tipo === "fila_invalida")).toMatchObject({ cantidad: 1 });
    const inmuebles: Carga = (await subir(sample("inmuebles.csv"), "inmuebles.csv", { conjunto: "inmuebles" }).expect(201)).body;
    expect(inmuebles.estado).toBe("lista");
  });
});
