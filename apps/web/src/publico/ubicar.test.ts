import { describe, expect, it } from "vitest";
import type { ZonasGeoJSON } from "@cauce/contrato";
import { buscarBarrio, leerDireccion, metros, nombreVia, ubicarDireccion, zonasDelPunto, type Esquinas } from "./ubicar";

describe("leerDireccion", () => {
  it("lee las formas de escribir una placa", () => {
    expect(leerDireccion("Calle 72 # 41C-64")).toEqual({ via: "c72", cruce: "k41c", placa: 64 });
    expect(leerDireccion("Cra 41C No. 72-10")).toEqual({ via: "k41c", cruce: "c72", placa: 10 });
    expect(leerDireccion("cl 45d 1f 32")).toEqual({ via: "c45d", cruce: "k1f", placa: 32 });
    expect(leerDireccion("Avenida Carrera 46 # 53-20")).toEqual({ via: "k46", cruce: "c53", placa: 20 });
    expect(leerDireccion("Kr 21B Bis # 30 - 5")).toEqual({ via: "k21bbis", cruce: "c30", placa: 5 });
    expect(leerDireccion("Diagonal 72 n° 41")).toEqual({ via: "d72", cruce: "k41", placa: null });
  });
  it("no inventa una dirección donde no la hay", () => {
    expect(leerDireccion("Las Nieves")).toBeNull();
    expect(leerDireccion("Calle 72")).toBeNull();
  });
});

describe("ubicarDireccion", () => {
  const esquinas: Esquinas = {
    c72: { k41c: [-74.8, 10.99], k42: [-74.799, 10.99], k41: [-74.802, 10.99] },
  };
  it("pone la esquina y corre la placa hacia la siguiente", () => {
    const sin = ubicarDireccion({ via: "c72", cruce: "k41c", placa: null }, esquinas)!;
    expect([sin.lon, sin.lat]).toEqual([-74.8, 10.99]);
    expect(sin.descripcion).toBe("Calle 72 con Carrera 41C");
    expect(sin.exacto).toBe(true);
    const con = ubicarDireccion({ via: "c72", cruce: "k41c", placa: 50 }, esquinas)!;
    expect(metros([-74.8, 10.99], [con.lon, con.lat])).toBeCloseTo(50, 0);
    expect(con.lon).toBeGreaterThan(-74.8);
  });
  it("con otra letra, usa la más parecida y avisa que es aproximado", () => {
    const l = ubicarDireccion({ via: "c72", cruce: "k41b", placa: null }, esquinas)!;
    expect(l.descripcion).toBe("Calle 72 con Carrera 41C");
    expect(l.exacto).toBe(false);
    expect(ubicarDireccion({ via: "c99", cruce: "k41", placa: null }, esquinas)).toBeNull();
  });
});

describe("zonasDelPunto", () => {
  const cuadro = (x: number, y: number, r: number) => [[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]];
  const props = { id_zona: "ZI-01", nombre_zona: "San Isidro", tipo_amenaza: "inundacion", fuente: "", localidad: "", umbral_lluvia_mm_h: 25, elemento: "zona" };
  const zonas = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Polygon", coordinates: cuadro(-74.8, 11, 0.01) }, properties: { ...props, nivel_amenaza: "media" } },
      { type: "Feature", geometry: { type: "Polygon", coordinates: cuadro(-74.8, 11, 0.004) }, properties: { ...props, nivel_amenaza: "alta" } },
    ],
  } as unknown as ZonasGeoJSON;
  it("distingue área alta, media, cerca y lejos", () => {
    expect(zonasDelPunto(zonas, -74.8, 11)[0]?.relacion).toBe("alta");
    expect(zonasDelPunto(zonas, -74.792, 11)[0]?.relacion).toBe("media");
    const cerca = zonasDelPunto(zonas, -74.789, 11)[0]!;
    expect(cerca.relacion).toBe("cerca");
    expect(cerca.distancia).toBeGreaterThan(50);
    expect(zonasDelPunto(zonas, -74.7, 11)).toEqual([]);
  });
});

describe("barrios y nombres", () => {
  it("encuentra el barrio sin tildes", () => {
    const barrios = [{ nombre: "Las Nieves", lon: 1, lat: 2 }, { nombre: "Rebolo", lon: 3, lat: 4 }];
    expect(buscarBarrio("barrio las nieves", barrios)?.nombre).toBe("Las Nieves");
    expect(buscarBarrio("rebol", barrios)?.nombre).toBe("Rebolo");
    expect(buscarBarrio("xx", barrios)).toBeNull();
  });
  it("escribe la vía como en la placa", () => {
    expect(nombreVia("k21bbis")).toBe("Carrera 21B Bis");
  });
});
