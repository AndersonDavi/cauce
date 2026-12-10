import { describe, expect, it } from "vitest";
import type { Inmueble, ZonasGeoJSON } from "@cauce/contrato";
import { diferenciaPor, enmascarar, fusionarPor, LIMITE_RETIRO, limpiarCostos, limpiarEventos, limpiarHogares, limpiarZonas, retiraDemasiado, revisarRetiro } from "./conjuntos";
import { leerCsv, limpiarInmuebles } from "./limpieza";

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

describe("teléfonos: nunca todos los dígitos a la vista", () => {
  it("un fijo de 7 dígitos se enmascara (antes quedaba completo)", () => {
    expect(enmascarar("3456789")).toEqual({ valor: "***6789", cambio: true });
  });

  it("un teléfono con un asterisco suelto pero con todos sus dígitos se enmascara de nuevo", () => {
    expect(enmascarar("300*1234567")).toEqual({ valor: "300***4567", cambio: true });
    expect(enmascarar("30012345*67").valor).toBe("300***4567");
  });

  it("los cortos muestran a lo sumo los últimos y esconden al menos 3", () => {
    expect(enmascarar("1234").valor).toBe("***4");
    expect(enmascarar("123456").valor).toBe("***456");
    expect(enmascarar("12").valor).toBe("***");
    expect(enmascarar("300 123 4567").valor).toBe("300***4567");
  });

  it("lo ya enmascarado, el vacío y el texto sin dígitos no cambian", () => {
    expect(enmascarar("300***1234")).toEqual({ valor: "300***1234", cambio: false });
    expect(enmascarar("***1234")).toEqual({ valor: "***1234", cambio: false });
    expect(enmascarar("")).toEqual({ valor: "", cambio: false });
    expect(enmascarar("no tiene")).toEqual({ valor: "no tiene", cambio: false });
  });

  it("en una carga de hogares ninguno queda con sus dígitos completos y se reporta", () => {
    const r = limpiarHogares(leerCsv("id_hogar,id_inmueble,telefono_enmascarado\nHOG-1,INM-1,3456789\nHOG-2,INM-2,300*1234567\nHOG-3,INM-1,300***1111"), inmuebles);
    expect(r.datos.map((h) => h.telefono_enmascarado)).toEqual(["***6789", "300***4567", "300***1111"]);
    expect(r.hallazgos.find((h) => h.tipo === "dato_sensible")?.ids).toEqual(["HOG-1", "HOG-2"]);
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

  it("JSON válido sin forma de GeoJSON (null, una lista, un texto) se reporta en vez de fallar", () => {
    for (const texto of ["null", "[1,2,3]", '"texto"', "5", '{"features":5}']) {
      const z = limpiarZonas(texto);
      expect(z.validos, texto).toBe(0);
      expect(z.columnasFaltantes, texto).toEqual(["features"]);
    }
  });

  it("un elemento que no es un objeto (null, un número) se descarta y se reporta", () => {
    const z = limpiarZonas(JSON.stringify({ features: [null, 5, "x", { type: "Feature", geometry: null, properties: null }] }));
    expect(z.validos).toBe(0);
    expect(z.filasLeidas).toBe(4);
    expect(z.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["elemento 1", "elemento 2", "elemento 3", "elemento 4"]);
  });

  it("valida todos los anillos del polígono, no solo el primero", () => {
    const hueco = [[-74.808, 10.972], [-74.806, 10.972], [-74.806, 10.974], [-74.808, 10.972]];
    const poligono = (coordinates: unknown, id_zona: string) => ({ type: "Feature", geometry: { type: "Polygon", coordinates }, properties: { id_zona, nivel_amenaza: "alta" } });
    const z = limpiarZonas(
      JSON.stringify({
        features: [
          poligono([anillo, 5], "ZI-01"), // segundo anillo que no es una lista
          poligono([anillo, [[-74.8, 10.97]]], "ZI-02"), // segundo anillo con un solo punto
          poligono([anillo, [[-74.8, 10.97], [-74.8, 999], [-74.81, 10.98], [-74.8, 10.97]]], "ZI-03"), // latitud imposible
          poligono([anillo, hueco], "ZI-04"), // borde y hueco bien formados
        ],
      }),
    );
    expect(z.datos.features.map((f) => f.properties.id_zona)).toEqual(["ZI-04"]);
    expect(z.hallazgos.find((h) => h.tipo === "fila_invalida")?.ids).toEqual(["ZI-01", "ZI-02", "ZI-03"]);
    // Con las zonas que quedan se pueden limpiar inmuebles: el área del territorio no se cae.
    expect(() => limpiarInmuebles(leerCsv("id_inmueble,latitud,longitud,id_zona,barrio,localidad\nINM-1,10.975,-74.805,ZI-04,A,B"), z.datos)).not.toThrow();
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

describe("tablas: cabeceras repetidas y archivos sin filas", () => {
  it("una columna repetida queda en el reporte y gana el primer valor no vacío", () => {
    const r = limpiarCostos(leerCsv("intervencion,costo_referencia_cop,Costo Referencia COP\nMuro,3200000,\nVisita,,350000"));
    expect(r.datos.map((c) => c.costo_referencia_cop)).toEqual([3_200_000, 350_000]);
    expect(r.hallazgos.find((h) => h.tipo === "columna_repetida")).toMatchObject({ cantidad: 1, ids: ["costo_referencia_cop"] });
    const h = limpiarHogares(leerCsv("id_hogar,id_inmueble,ID Hogar\nHOG-1,INM-1,"), inmuebles);
    expect(h.datos.map((x) => x.id_hogar)).toEqual(["HOG-1"]);
    expect(h.hallazgos.find((x) => x.tipo === "columna_repetida")?.ids).toEqual(["id_hogar"]);
  });

  it("cabecera sin filas: dice que no tiene filas, no que faltan columnas", () => {
    const zonas = { type: "FeatureCollection", features: [] } as ZonasGeoJSON;
    for (const r of [
      limpiarHogares(leerCsv("id_hogar,id_inmueble\n"), inmuebles),
      limpiarEventos(leerCsv("id_evento,fecha,id_zona\n"), zonas),
      limpiarCostos(leerCsv("intervencion,costo_referencia_cop\n")),
    ]) {
      expect(r.columnasFaltantes).toEqual([]);
      expect(r.validos).toBe(0);
      expect(r.hallazgos).toMatchObject([{ tipo: "fila_invalida", cantidad: 0 }]);
      expect(r.hallazgos[0]!.accion).toMatch(/no tiene filas de datos/);
    }
  });
});

describe("carga completa que retira demasiado", () => {
  const ids = (n: number, desde = 0) => Array.from({ length: n }, (_, i) => ({ id_inmueble: `INM-${desde + i}` }) as Inmueble);

  it("5 filas buenas de 910 no reemplazan la versión: el hallazgo lista las que se retirarían", () => {
    const h = revisarRetiro("inmuebles", ids(910), ids(5));
    expect(h).toMatchObject({ tipo: "retiro_excesivo", cantidad: 905 });
    expect(h!.ids).toHaveLength(905);
    expect(h!.accion).toMatch(/905 de los 910/);
  });

  it("el límite es el mismo de la vista (20 %) y no cuenta lo que se agrega", () => {
    expect(LIMITE_RETIRO).toBe(0.2);
    expect(revisarRetiro("inmuebles", ids(100), ids(80))).toBeNull(); // retira 20: justo en el límite
    expect(revisarRetiro("inmuebles", ids(100), ids(79))).not.toBeNull(); // retira 21
    expect(revisarRetiro("inmuebles", ids(100), [...ids(80), ...ids(500, 1000)])).toBeNull();
    expect(revisarRetiro("inmuebles", [], ids(5))).toBeNull(); // sin versión vigente no hay qué retirar
    expect(retiraDemasiado(21, 100)).toBe(true);
    expect(retiraDemasiado(0, 0)).toBe(false);
  });

  it("funciona con las zonas (sus registros son los elementos)", () => {
    const zona = (id: string) => ({ type: "Feature", id, geometry: { type: "Polygon", coordinates: [] }, properties: { id_zona: id } });
    const coleccion = (n: number) => ({ type: "FeatureCollection", features: Array.from({ length: n }, (_, i) => zona(`ZI-${i}`)) }) as unknown as ZonasGeoJSON;
    expect(revisarRetiro("zonas", coleccion(10), coleccion(7))).toMatchObject({ tipo: "retiro_excesivo", ids: ["ZI-7", "ZI-8", "ZI-9"] });
    expect(revisarRetiro("zonas", coleccion(10), coleccion(8))).toBeNull();
  });
});
