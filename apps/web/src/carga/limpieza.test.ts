import { describe, expect, it } from "vitest";
import type { ZonasGeoJSON } from "@cauce/contrato";
import { diferenciaCargas, leerCsv, limpiarInmuebles } from "./limpieza";

const zonas = {
  type: "FeatureCollection",
  features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [] }, properties: { id_zona: "ZI-01", barrios: ["La Playa"] } }],
} as unknown as ZonasGeoJSON;

const cabecera = "id_inmueble,latitud,longitud,id_zona,tipo_amenaza,nivel_amenaza,barrio,localidad,material_predominante,estado_estructural,anio_construccion_aprox,fecha_ultima_visita";
const csv = [
  cabecera,
  "INM-1,11.01,-74.80,ZI-01,inundacion,alta,La Playa,Riomar,Madera,bueno,2001,2025-01-01",
  "INM-1,11.01,-74.80,ZI-01,inundacion,alta,La Playa,Riomar,Madera,bueno,2001,2025-01-01",
  "INM-2,-74.81,11.02,ZI-01,inundacion,alta,la playa,Riomar,,bueno,2026,",
  ",11.03,-74.82,ZI-01,inundacion,alta,La Playa,Riomar,Madera,bueno,2001,2025-01-01",
].join("\n");

describe("limpieza de una carga", () => {
  const r = limpiarInmuebles(leerCsv(csv), zonas);
  const hallazgo = (tipo: string) => r.hallazgos.find((h) => h.tipo === tipo);

  it("descarta filas repetidas e inválidas y lo reporta", () => {
    expect(r.filasLeidas).toBe(4);
    expect(r.inmuebles.map((i) => i.id_inmueble)).toEqual(["INM-1", "INM-2"]);
    expect(hallazgo("duplicado")?.ids).toEqual(["INM-1"]);
    expect(hallazgo("fila_invalida")?.ids).toEqual(["fila 5"]);
  });

  it("corrige coordenadas invertidas, normaliza el barrio e imputa vacíos con marca", () => {
    const inm = r.inmuebles[1]!;
    expect([inm.latitud, inm.longitud]).toEqual([11.02, -74.81]);
    expect(inm.barrio).toBe("La Playa");
    expect(inm.material_predominante).toBe("Madera");
    expect(inm.marcas).toEqual(expect.arrayContaining(["coordenadas_invertidas_corregidas", "barrio_normalizado", "material_imputado", "construccion_nueva", "sin_visita_tecnica"]));
  });

  it("no usa ninguna fila si faltan columnas obligatorias", () => {
    const sinZona = limpiarInmuebles(leerCsv("id_inmueble,latitud,longitud\nINM-1,11,-74.8"), zonas);
    expect(sinZona.inmuebles).toEqual([]);
    expect(sinZona.columnasFaltantes).toContain("id_zona");
  });

  it("compara dos versiones", () => {
    const antes = r.inmuebles;
    const despues = [{ ...antes[0]!, num_pisos: 3 }, { ...antes[1]!, id_inmueble: "INM-3" }];
    const d = diferenciaCargas("carga-001", antes, "carga-002", despues);
    expect(d.inmuebles_nuevos).toEqual(["INM-3"]);
    expect(d.inmuebles_retirados).toEqual(["INM-2"]);
    expect(d.inmuebles_cambiados).toEqual(["INM-1"]);
    expect(d.construcciones_nuevas).toEqual(["INM-3"]);
  });
});
