import { describe, expect, it } from "vitest";
import type { Posicion, ZonasGeoJSON } from "@cauce/contrato";
import { cascoConMargen, cascoConvexo, contornoSeleccion } from "./geometrias";

const cuadro = (x: number, y: number, lado = 0.01): Posicion[] => [[x, y], [x + lado, y], [x + lado, y + lado], [x, y + lado], [x, y]];

const zona = (id_zona: string, nivel: "alta" | "media", coordinates: Posicion[], localidad: string, barrios: string[]) => ({
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [coordinates] },
  properties: { id_zona, elemento: "zona", nivel_amenaza: nivel, nombre_zona: id_zona, tipo_amenaza: "inundacion", fuente: "", localidad, barrios, umbral_lluvia_mm_h: null },
});

const zonas = {
  type: "FeatureCollection",
  features: [
    zona("ZI-01", "media", cuadro(-74.85, 10.95), "Localidad Norte", ["Puerto Nuevo"]),
    zona("ZI-01", "alta", cuadro(-74.845, 10.955, 0.005), "Localidad Norte", ["Puerto Nuevo"]),
    zona("ZI-02", "media", cuadro(-74.8, 10.95), "Localidad Norte", ["Las Garzas"]),
    zona("ZD-01", "media", cuadro(-74.7, 11.05), "Localidad Sur", ["Loma Verde"]),
  ],
} as unknown as ZonasGeoJSON;

const sel = (parcial: Partial<{ localidad: string; barrio: string; id_zona: string }>) => ({ localidad: "", barrio: "", id_zona: "", ...parcial });

describe("casco convexo", () => {
  it("descarta los puntos interiores y los alineados", () => {
    const casco = cascoConvexo([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1], [1, 0], [2, 1]]);
    expect(casco).toHaveLength(4);
    expect(casco).toEqual(expect.arrayContaining([[0, 0], [2, 0], [2, 2], [0, 2]]));
  });

  it("devuelve lo que haya con menos de tres puntos distintos", () => {
    expect(cascoConvexo([])).toEqual([]);
    expect(cascoConvexo([[1, 1], [1, 1]])).toEqual([[1, 1]]);
    expect(cascoConvexo([[0, 0], [1, 1]])).toHaveLength(2);
  });
});

describe("casco con margen", () => {
  it("sin puntos no hay contorno", () => {
    expect(cascoConMargen([], 60)).toBeNull();
  });

  it("es un anillo cerrado que rebasa el casco unos 60 m", () => {
    const anillo = cascoConMargen(cuadro(-74.8, 11).slice(0, 4), 60)!;
    expect(anillo[0]).toEqual(anillo[anillo.length - 1]);
    const lons = anillo.map((p) => p[0]);
    const lats = anillo.map((p) => p[1]);
    // 60 m son ~0,00054° de latitud; en longitud algo más, por el coseno de la latitud.
    expect(Math.max(...lats) - 11.01).toBeCloseTo(60 / 110_540, 5);
    expect(11 - Math.min(...lats)).toBeCloseTo(60 / 110_540, 5);
    expect(Math.min(...lons)).toBeLessThan(-74.8);
    expect(Math.max(...lons)).toBeGreaterThan(-74.79);
    expect(-74.8 - Math.min(...lons)).toBeGreaterThan(60 / 111_320);
  });

  it("un solo punto da un círculo alrededor", () => {
    const anillo = cascoConMargen([[-74.8, 11]], 60)!;
    expect(anillo.length).toBeGreaterThan(8);
    expect(anillo[0]).toEqual(anillo[anillo.length - 1]);
  });
});

describe("contorno de la selección", () => {
  it("sin zona, localidad ni barrio no hay contorno", () => {
    expect(contornoSeleccion(zonas, sel({})).features).toHaveLength(0);
  });

  it("una zona se delimita con su polígono de amenaza media", () => {
    const c = contornoSeleccion(zonas, sel({ id_zona: "ZI-01" }));
    expect(c.features).toHaveLength(1);
    expect(c.features[0]!.properties.origen).toBe("zona");
    expect(c.features[0]!.geometry.coordinates).toEqual(cuadro(-74.85, 10.95));
  });

  it("una zona inexistente no dibuja nada", () => {
    expect(contornoSeleccion(zonas, sel({ id_zona: "XX" })).features).toHaveLength(0);
  });

  it("una localidad envuelve todas sus zonas con holgura", () => {
    const c = contornoSeleccion(zonas, sel({ localidad: "Localidad Norte" }));
    const anillo = c.features[0]!.geometry.coordinates;
    expect(c.features[0]!.properties.origen).toBe("area");
    expect(Math.min(...anillo.map((p) => p[0]))).toBeLessThan(-74.85);
    expect(Math.max(...anillo.map((p) => p[0]))).toBeGreaterThan(-74.79);
    // La zona de otra localidad queda fuera.
    expect(Math.max(...anillo.map((p) => p[1]))).toBeLessThan(11);
  });

  it("un barrio envuelve solo las zonas que lo declaran", () => {
    const anillo = contornoSeleccion(zonas, sel({ localidad: "Localidad Norte", barrio: "Las Garzas" })).features[0]!.geometry.coordinates;
    expect(Math.min(...anillo.map((p) => p[0]))).toBeGreaterThan(-74.81);
  });

  it("la zona manda sobre la localidad y el barrio", () => {
    const c = contornoSeleccion(zonas, sel({ localidad: "Localidad Norte", barrio: "Puerto Nuevo", id_zona: "ZI-02" }));
    expect(c.features[0]!.geometry.coordinates).toEqual(cuadro(-74.8, 10.95));
  });

  it("si ninguna zona declara el barrio, usa las zonas de respaldo", () => {
    expect(contornoSeleccion(zonas, sel({ barrio: "Inventado" })).features).toHaveLength(0);
    expect(contornoSeleccion(zonas, sel({ barrio: "Inventado" }), new Set(["ZD-01"])).features).toHaveLength(1);
  });
});
