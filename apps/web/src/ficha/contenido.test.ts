import { describe, expect, it } from "vitest";
import type { Inmueble, ResultadoInmueble } from "@cauce/contrato";
import { CONTACTOS, QUE_HACER, codigoDeInmueble, construirFicha, frasesPorque, medidaDelPlan, normalizarCodigo, textoMedida } from "./contenido";

const inmueble = (cambios: Partial<Inmueble> = {}): Inmueble => ({
  id_inmueble: "INM-0001",
  codigo_predial: null,
  direccion_aprox: "Cl 45 # 12-30",
  barrio: "La Playa",
  localidad: "Metropolitana",
  latitud: 10.9,
  longitud: -74.8,
  id_zona: "ZI-01",
  tipo_amenaza: "inundacion",
  fuente_amenaza: "POT",
  nivel_amenaza: "alta",
  distancia_cauce_m: 61.2,
  distancia_vegetacion_m: null,
  pendiente_terreno_pct: null,
  uso: "Residencial",
  estrato: 1,
  tipo_ocupacion: "Informal",
  material_predominante: "Materiales recuperados",
  num_pisos: 1,
  anio_construccion_aprox: 1995,
  estado_estructural: "Malo",
  area_construida_m2: 40,
  tiene_alcantarillado: false,
  tiene_muro_contencion: null,
  eventos_previos: 2,
  fecha_ultimo_evento: null,
  num_hogares: 1,
  num_personas: 5,
  menores_5: 2,
  adultos_mayores: 1,
  personas_discapacidad: 1,
  avaluo_catastral_cop: null,
  fecha_ultima_visita: null,
  marcas: [],
  ...cambios,
});

const aporte = (factor: "amenaza" | "fisica" | "social", variable: string, valor: number, imputado = false) => ({ factor, variable, aporte: valor, imputado });

const resultado = (contribuciones: ReturnType<typeof aporte>[]): ResultadoInmueble =>
  ({ id_inmueble: "INM-0001", puntaje: 71.4, nivel: "critico", posicion: 3, A: 0.9, Vf: 0.8, Vs: 0.9, E: 1, contribuciones }) as unknown as ResultadoInmueble;

const CONTRIBUCIONES = [
  aporte("amenaza", "nivel_amenaza", 0.3),
  aporte("amenaza", "distancia_cauce_m", 0.25),
  aporte("amenaza", "eventos_zona", 0.1),
  aporte("fisica", "material_predominante", 0.2),
  aporte("fisica", "estado_estructural", 0.2),
  aporte("fisica", "tiene_alcantarillado", 0.05),
  aporte("fisica", "eventos_previos", 0.1),
  // Vulnerabilidad social: sale de los hogares y nunca llega a la ficha.
  aporte("social", "dependientes", 0.4),
  aporte("social", "grupo_sisben", 0.3),
];

describe("codigoDeInmueble", () => {
  it("tiene 8 caracteres en base 36 y es estable", () => {
    const c = codigoDeInmueble("INM-0001");
    expect(c).toMatch(/^[0-9a-z]{8}$/);
    expect(codigoDeInmueble("INM-0001")).toBe(c);
  });

  it("no repite código entre inmuebles distintos", () => {
    const codigos = new Set(Array.from({ length: 5000 }, (_, i) => codigoDeInmueble(`INM-${String(i + 1).padStart(4, "0")}`)));
    expect(codigos.size).toBe(5000);
  });

  it("normaliza mayúsculas y espacios al leer", () => {
    expect(normalizarCodigo("  AbC123xy ")).toBe("abc123xy");
  });
});

describe("frasesPorque", () => {
  it("redacta frases con los datos reales, de mayor a menor aporte", () => {
    const frases = frasesPorque(inmueble(), CONTRIBUCIONES, 15);
    // Material y estado suman 0,4 juntos; la amenaza del sitio, 0,3; la cercanía al cauce, 0,25.
    expect(frases.slice(0, 3)).toEqual(["Paredes de material recuperado y estado malo", "El sitio tiene amenaza alta de inundación", "La vivienda está a 61 m del cauce"]);
    expect(frases).toContain("En la zona hubo 15 emergencias desde 2015");
    expect(frases.length).toBeLessThanOrEqual(5);
  });

  it("no usa la vulnerabilidad social ni cifras del hogar", () => {
    const todo = frasesPorque(inmueble(), CONTRIBUCIONES, 15).join(" ").toLowerCase();
    for (const prohibido of ["sisb", "menores", "adultos", "discapacidad", "personas", "hogar"])expect(todo).not.toContain(prohibido);
  });

  it("no afirma lo que se imputó", () => {
    const frases = frasesPorque(
      inmueble({ marcas: ["material_imputado", "estado_imputado"] }),
      [aporte("fisica", "material_predominante", 0.2, true), aporte("fisica", "estado_estructural", 0.2, true), aporte("amenaza", "distancia_cauce_m", 0.2, true)],
      0,
    );
    expect(frases).toEqual([]);
  });

  it("omite lo que no suma al riesgo", () => {
    const frases = frasesPorque(inmueble({ material_predominante: "Bloque/concreto", estado_estructural: "Bueno", tiene_alcantarillado: true, eventos_previos: 0 }), [aporte("amenaza", "distancia_cauce_m", 0.1)], 0);
    expect(frases).toEqual(["La vivienda está a 61 m del cauce"]);
  });

  it("usa el singular con una sola emergencia", () => {
    expect(frasesPorque(inmueble(), [aporte("amenaza", "eventos_zona", 0.1)], 1)).toEqual(["En la zona hubo 1 emergencia desde 2015"]);
  });

  it("habla de la pendiente y de la vegetación según el tipo de amenaza", () => {
    const frases = frasesPorque(
      inmueble({ tipo_amenaza: "deslizamiento", distancia_cauce_m: null, pendiente_terreno_pct: 28.4, tiene_muro_contencion: false }),
      [aporte("amenaza", "pendiente_terreno_pct", 0.3), aporte("fisica", "tiene_muro_contencion", 0.1)],
      0,
    );
    expect(frases).toEqual(["El terreno tiene una pendiente de 28 %", "No hay muro de contención"]);
  });
});

describe("textos por amenaza", () => {
  it("tienen antes, durante y después para cada amenaza", () => {
    for (const tipo of ["inundacion", "deslizamiento", "incendio_forestal"] as const) {
      for (const momento of ["antes", "durante", "despues"] as const) expect(QUE_HACER[tipo][momento].length).toBeGreaterThan(2);
    }
  });

  it("solo traen líneas nacionales de emergencia", () => {
    expect(CONTACTOS.map((c) => c.telefono)).toEqual(["123", "119", "144"]);
  });

  it("dicen la medida según la amenaza", () => {
    expect(textoMedida("mitigar_obra", "deslizamiento")).toContain("muro de contención");
    expect(textoMedida("mitigar_obra", "incendio_forestal")).toContain("cortafuego");
  });
});

describe("medidaDelPlan", () => {
  const zonas = [
    { inmuebles: ["INM-0001"], medida: "mitigar_obra" as const, dentro_presupuesto: false },
    { inmuebles: ["INM-0001", "INM-0002"], medida: "vigilar" as const, dentro_presupuesto: true },
  ];
  it("solo cuenta las medidas que caben en el presupuesto", () => {
    expect(medidaDelPlan(zonas, "INM-0001")).toBe("vigilar");
    expect(medidaDelPlan(zonas, "INM-0009")).toBeNull();
  });
});

describe("construirFicha", () => {
  const ficha = construirFicha("abc12345", { inmueble: inmueble(), resultado: resultado(CONTRIBUCIONES), eventosZona: 15, medida: null, actualizado: "2026-12-01T10:00:00.000Z" });

  it("sigue el contrato y no trae punto de encuentro", () => {
    expect(Object.keys(ficha).sort()).toEqual(
      ["actualizado", "barrio", "codigo", "contactos", "direccion_aprox", "id_inmueble", "localidad", "medida", "nivel", "porque", "puntaje", "punto_encuentro", "que_hacer", "texto", "tipo_amenaza"].sort(),
    );
    expect(ficha.punto_encuentro).toBeNull();
    expect(ficha.texto?.fuente).toBe("plantilla");
    expect(ficha.que_hacer).toBe(QUE_HACER.inundacion);
  });

  it("no lleva datos personales ni del hogar", () => {
    const json = JSON.stringify(ficha);
    for (const campo of ["num_personas", "menores_5", "adultos_mayores", "personas_discapacidad", "num_hogares", "sisben", "SISB"]) expect(json).not.toContain(campo);
    // Ni siquiera las cifras del hogar de este inmueble (5 personas, 2 menores, etc.) como número suelto.
    expect(json).not.toMatch(/"(personas|hogares|menores)/i);
  });
});
