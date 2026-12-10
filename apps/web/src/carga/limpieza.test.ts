import { describe, expect, it } from "vitest";
import type { ZonasGeoJSON } from "@cauce/contrato";
import { columnasRepetidas, diferenciaCargas, filasConNombre, fusionarCambios, leerCsv, limpiarInmuebles } from "./limpieza";

const zonas = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [[[-74.85, 10.95], [-74.75, 10.95], [-74.75, 11.05], [-74.85, 11.05], [-74.85, 10.95]]] },
      properties: { id_zona: "ZI-01", barrios: ["La Playa"] },
    },
  ],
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

describe("archivos reales: nombres, separador y valores ilegibles", () => {
  const cuadro = (x0: number, y0: number, x1: number, y1: number) => ({ type: "Polygon" as const, coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
  const zonasReales = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: cuadro(-74.82, 11.0, -74.8, 11.02), properties: { id_zona: "ZI-01", tipo_amenaza: "inundacion", fuente: "Cauce", elemento: "zona", nivel_amenaza: "alta", barrios: ["La Playa"] } },
      { type: "Feature", geometry: cuadro(-74.84, 10.98, -74.78, 11.04), properties: { id_zona: "ZI-01", tipo_amenaza: "inundacion", fuente: "Cauce", elemento: "zona", nivel_amenaza: "media", barrios: ["La Playa"] } },
    ],
  } as unknown as ZonasGeoJSON;

  // Excel en español: punto y coma, decimales con coma, cabeceras con mayúsculas y espacios.
  const csvExcel = [
    "ID Inmueble;Latitud;Longitud;Id Zona;Tipo Amenaza;Nivel Amenaza;Barrio;Localidad;Num Personas;Estrato;Material Predominante",
    "INM-1;11,01;-74,81;zi-01;Inundación;Alto;La Playa;Riomar;4;2;Bloque / Concreto",
    "INM-2;11,03;-74,79;ZI-01;inundacion;???;La Playa;Riomar;tres;2;Adobe",
    "INM-3;11,01;-74,81;ZI-01;inundacion;alta;La Playa;Riomar;6;2;Madera",
    "INM-4;4,6;-74,08;ZI-01;inundacion;alta;La Playa;Bogotá;2;2;Madera",
    "INM-5;11,01;-74,81;ZX-99;inundacion;alta;La Playa;Riomar;2;2;Madera",
  ].join("\r\n");
  const r = limpiarInmuebles(leerCsv(csvExcel), zonasReales);
  const por = (id: string) => r.inmuebles.find((i) => i.id_inmueble === id)!;

  it("reconoce columnas con otro nombre y el separador punto y coma", () => {
    expect(r.columnasFaltantes).toEqual([]);
    expect(por("INM-1")).toMatchObject({ latitud: 11.01, longitud: -74.81, id_zona: "ZI-01", tipo_amenaza: "inundacion", nivel_amenaza: "alta", material_predominante: "Bloque/concreto" });
  });

  it("imputa lo ilegible y calcula el nivel por el polígono donde cae", () => {
    const inm = por("INM-2");
    expect(inm.nivel_amenaza).toBe("media"); // fuera del polígono alto, dentro del medio
    expect(inm.num_personas).toBe(5); // mediana de la zona (4 y 6) sin contar el ilegible
    expect(inm.material_predominante).not.toBe(null);
    expect(inm.marcas).toEqual(expect.arrayContaining(["valor_corregido", "material_imputado"]));
    expect(r.hallazgos.find((h) => h.tipo === "valor_corregido")?.ids).toEqual(["INM-2"]);
  });

  it("descarta lo que queda fuera del territorio de las zonas o de una zona que no existe", () => {
    expect(r.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["INM-4", "INM-5"]);
  });

  it("de dos filas repetidas distintas conserva la más completa", () => {
    const dup = limpiarInmuebles(leerCsv([cabecera, "INM-9,11.01,-74.81,ZI-01,inundacion,alta,La Playa,Riomar,,,2001,", "INM-9,11.01,-74.81,ZI-01,inundacion,alta,La Playa,Riomar,Madera,bueno,2001,2025-01-01"].join("\n")), zonasReales);
    expect(dup.inmuebles).toHaveLength(1);
    expect(dup.inmuebles[0]!.material_predominante).toBe("Madera");
    expect(dup.inmuebles[0]!.marcas).not.toContain("material_imputado");
  });

  it("«solo cambios» agrega y reemplaza sin retirar", () => {
    const base = r.inmuebles;
    const cambios = [{ ...por("INM-1"), num_personas: 9 }, { ...por("INM-3"), id_inmueble: "INM-7" }];
    const mezcla = fusionarCambios(base, cambios);
    expect(mezcla.map((i) => i.id_inmueble).sort()).toEqual(["INM-1", "INM-2", "INM-3", "INM-7"]);
    expect(mezcla.find((i) => i.id_inmueble === "INM-1")!.num_personas).toBe(9);
  });
});

describe("valores absurdos, vacíos que pesan y encabezados en español", () => {
  const cab = "ID Inmueble;Latitud;Longitud;ID Zona;Barrio;Localidad;Número de personas;Año de construcción;Número de pisos;Estrato";
  const filas = [
    cab,
    "A-1;11,01;-74,80;ZI-01;La Playa;Riomar;4;2001;2;2",
    "A-2;11,01;-74,80;ZI-01;La Playa;Riomar;4;2003;2;2",
    "A-3;11,01;-74,80;ZI-01;La Playa;Riomar;1e6;3025;500;9",
    "A-4;11,01;-74,80;ZI-01;La Playa;Riomar;;2026;Infinity;2",
  ].join(String.fromCharCode(10));
  const r = limpiarInmuebles(leerCsv(filas), zonas);
  const por = (id: string) => r.inmuebles.find((i) => i.id_inmueble === id)!;

  it("reconoce «Año de construcción» y «Número de pisos»", () => {
    expect(por("A-1").anio_construccion_aprox).toBe(2001);
    expect(por("A-1").num_pisos).toBe(2);
    expect(por("A-1").num_personas).toBe(4);
  });

  it("lo que está fuera de rango o no es una cifra se imputa con la zona y se marca", () => {
    const a3 = por("A-3");
    expect(a3.num_personas).toBe(4);
    expect(a3.num_pisos).toBe(2);
    expect(a3.estrato).toBe(2);
    expect(a3.anio_construccion_aprox).toBeLessThanOrEqual(new Date().getFullYear());
    expect(a3.marcas).toContain("valor_corregido");
    expect(por("A-4").num_pisos).toBe(2);
  });

  it("personas vacío no queda en 0: se imputa", () => {
    expect(por("A-4").num_personas).toBe(4);
    expect(por("A-4").marcas).toContain("valor_corregido");
  });

  it("avisa las columnas que pesan y no vinieron", () => {
    const h = r.hallazgos.find((x) => x.tipo === "columna_ausente");
    expect(h?.ids).toContain("material_predominante");
    expect(h?.ids).not.toContain("num_personas");
  });
});

describe("cabeceras repetidas y archivos sin filas", () => {
  it("de una columna repetida toma el primer valor no vacío, no el de la última columna", () => {
    const filas = leerCsv(
      [
        "id_inmueble,latitud,longitud,id_zona,barrio,localidad,Barrio",
        "INM-1,11.01,-74.80,ZI-01,La Playa,Riomar,", // la última viene vacía: no borra la primera
        "INM-2,11.01,-74.80,ZI-01,,Riomar,La Playa", // la primera viene vacía: se usa la segunda
      ].join("\n"),
    );
    expect(filas.map((f) => f.barrio)).toEqual(["La Playa", "La Playa"]);
    expect(columnasRepetidas(filas)).toEqual(["barrio"]);
    const r = limpiarInmuebles(filas, zonas);
    expect(r.inmuebles.map((i) => i.barrio)).toEqual(["La Playa", "La Playa"]);
    expect(r.hallazgos.find((h) => h.tipo === "columna_repetida")).toMatchObject({ cantidad: 1, ids: ["barrio"] });
  });

  it("dos nombres que quieren decir lo mismo («lat» y «latitud») cuentan como repetidos", () => {
    const filas = filasConNombre(["lat", "Latitud", "id"], [["", "11.01", "INM-1"]]);
    expect(filas).toEqual([{ latitud: "11.01", id_inmueble: "INM-1" }]);
    expect(columnasRepetidas(filas)).toEqual(["latitud"]);
    expect(columnasRepetidas(leerCsv(cabecera + "\nINM-1"))).toEqual([]);
  });

  it("un archivo con cabecera y sin filas dice que no tiene filas, no que faltan columnas", () => {
    const r = limpiarInmuebles(leerCsv(cabecera + "\n"), zonas);
    expect(r.columnasFaltantes).toEqual([]);
    expect(r.inmuebles).toEqual([]);
    expect(r.hallazgos).toMatchObject([{ tipo: "fila_invalida", cantidad: 0 }]);
    expect(r.hallazgos[0]!.accion).toMatch(/no tiene filas de datos/);
    expect(limpiarInmuebles(leerCsv(""), zonas).columnasFaltantes).toEqual([]);
  });
});

