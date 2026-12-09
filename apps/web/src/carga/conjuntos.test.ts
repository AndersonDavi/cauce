import { describe, expect, it } from "vitest";
import type { Inmueble, ZonasGeoJSON } from "@cauce/contrato";
import { diferenciaPor, fusionarPor, limpiarCostos, limpiarEventos, limpiarHogares, limpiarZonas } from "./conjuntos";
import { leerCsv } from "./limpieza";

const inmuebles = [{ id_inmueble: "INM-1" }, { id_inmueble: "INM-2" }] as Inmueble[];

describe("hogares", () => {
  const csv = [
    "ID Hogar;Id Inmueble;Num Personas;Grupo Sisben;Tenencia;Canal Contacto Preferido;Telefono Enmascarado;Acepta Notificaciones;Jefe Hogar Sexo;Jefe Hogar Rango Edad",
    "HOG-1;INM-1;4;A3;posesion sin titulo;whatsapp;3001234567;sí;mujer;29-45",
    "HOG-2;INM-9;2;B;Propia;SMS;300***1111;no;M;60+",
    "HOG-3;INM-2;cinco;??;Arriendo;Llamada;;;M;46-60",
  ].join("\n");
  const r = limpiarHogares(leerCsv(csv), inmuebles);
  const por = (id: string) => r.datos.find((h) => h.id_hogar === id)!;

  it("normaliza categorías y enmascara el teléfono completo", () => {
    expect(por("HOG-1")).toMatchObject({ grupo_sisben: "A", tenencia: "Posesión sin título", canal_contacto_preferido: "WhatsApp", jefe_hogar_sexo: "F", acepta_notificaciones: true, telefono_enmascarado: "300***4567" });
    expect(r.hallazgos.find((h) => h.tipo === "dato_sensible")?.ids).toEqual(["HOG-1"]);
  });

  it("descarta el hogar de un inmueble que no existe", () => {
    expect(r.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["HOG-2"]);
  });

  it("sin consentimiento claro no se notifica; lo ilegible se corrige y se reporta", () => {
    const h = por("HOG-3");
    expect(h.acepta_notificaciones).toBe(false);
    expect(h.grupo_sisben).toBe("Sin encuesta");
    expect(h.num_personas).toBe(4);
    expect(r.hallazgos.find((x) => x.tipo === "valor_corregido")?.ids).toContain("HOG-3");
  });
});

describe("zonas", () => {
  const anillo = [[-74.81, 10.97], [-74.8, 10.97], [-74.8, 10.98], [-74.81, 10.97]];
  const geojson = JSON.stringify({
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Polygon", coordinates: [anillo] }, properties: { "ID Zona": "zi-01", "Tipo Amenaza": "Inundación", "Nivel Amenaza": "Alta", Barrios: "A, B" } },
      { type: "Feature", geometry: { type: "LineString", coordinates: anillo }, properties: { id_zona: "ZI-01" } },
      { type: "Feature", geometry: { type: "Polygon", coordinates: [[["x", 1]]] }, properties: { id_zona: "ZI-02", nivel_amenaza: "media" } },
      { type: "Feature", geometry: { type: "Polygon", coordinates: [anillo] }, properties: { id_zona: "ZD-01" } },
    ],
  });
  const r = limpiarZonas(geojson);

  it("reconoce propiedades con otro nombre e infiere el cauce por su geometría", () => {
    expect(r.datos.features.map((f) => f.id)).toEqual(["ZI-01-zona-alta", "ZI-01-cauce-cauce"]);
    expect(r.datos.features[0]!.properties).toMatchObject({ tipo_amenaza: "inundacion", nivel_amenaza: "alta", barrios: ["A", "B"] });
    expect(r.datos.features[1]!.properties.elemento).toBe("cauce");
  });

  it("descarta geometrías inválidas y polígonos sin nivel", () => {
    expect(r.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["ZI-02", "ZD-01"]);
  });

  it("un archivo que no es GeoJSON no se usa", () => {
    expect(limpiarZonas("hola").columnasFaltantes.length).toBe(1);
  });
});

describe("eventos y costos", () => {
  const zonas = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [] }, properties: { id_zona: "ZI-01", barrios: ["San Isidro"] } }] } as unknown as ZonasGeoJSON;

  it("normaliza fechas y barrios y descarta zonas que no existen", () => {
    const r = limpiarEventos(leerCsv("id_evento,fecha,id_zona,barrio,personas_afectadas\nEVT-1,03/10/2026,zi-01,san isidro,12\nEVT-2,2026-10-04,ZX-9,,1\nEVT-3,ayer,ZI-01,,1"), zonas);
    expect(r.datos).toHaveLength(1);
    expect(r.datos[0]).toMatchObject({ fecha: "2026-10-03", id_zona: "ZI-01", barrio: "San Isidro", personas_afectadas: 12 });
    expect(r.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["EVT-2", "EVT-3"]);
  });

  it("acepta costos con miles y coma decimal, y descarta los ilegibles", () => {
    const r = limpiarCostos(leerCsv("Intervención;Unidad;Costo Referencia COP\nMuro;metro;3.200.000\nVisita;visita;350000,5\nCanal;metro;pendiente"));
    expect(r.datos.map((c) => c.costo_referencia_cop)).toEqual([3_200_000, 350_000.5]);
    expect(r.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["Canal"]);
  });

  it("mezcla y compara versiones por clave", () => {
    const clave = (x: { id: string }) => x.id;
    const antes = [{ id: "a", v: 1 }, { id: "b", v: 1 }];
    const despues = fusionarPor(antes, [{ id: "b", v: 2 }, { id: "c", v: 1 }], clave);
    expect(despues.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(diferenciaPor(antes, despues, clave)).toEqual({ nuevos: 1, retirados: 0, cambiados: 1 });
  });
});
