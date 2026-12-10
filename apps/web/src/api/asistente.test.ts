import { describe, expect, it } from "vitest";
import { PARAMETROS_POR_DEFECTO, type ZonasGeoJSON } from "@cauce/contrato";
import type { ResultadoPlan } from "@cauce/motor";
import { accionesDeTexto, responderLocal, sugerenciasSiguientes, type ContextoAsistente } from "./asistente";

const zona = (orden: number, id_zona: string, dentro = true) => ({
  orden,
  id_zona,
  medida: "reubicar" as const,
  regla: "R1 · Amenaza alta y vivienda frágil",
  justificacion: "",
  inmuebles: ["INM-1"],
  personas: 12,
  menores_5: 1,
  adultos_mayores: 2,
  personas_discapacidad: 0,
  costo_cop: 540_000_000,
  criticos_antes: 3,
  criticos_despues: 0,
  dentro_presupuesto: dentro,
});

const contexto: ContextoAsistente = {
  simulacion: {
    plan: {
      zonas: [zona(2, "ZD-03"), zona(1, "ZF-01"), zona(3, "ZI-01", false)],
      meta: {
        criticos_antes: 109,
        criticos_despues: 50,
        inmuebles_bajan: 59,
        personas_bajan: 352,
        vulnerables_bajan: { menores_5: 77, adultos_mayores: 49, personas_discapacidad: 7 },
        costo_total_cop: 9_987_000_000,
        zonas_atendidas: 14,
      },
    },
    despues: [],
  } as unknown as ResultadoPlan,
  presupuesto: 10_000_000_000,
  costoTotal: 26_000_000_000,
  parametros: PARAMETROS_POR_DEFECTO,
  resultados: [],
  inmueblePorId: new Map(),
  zonas: { type: "FeatureCollection", features: [{ properties: { id_zona: "ZF-01", nombre_zona: "Villa Linda" } }] } as unknown as ZonasGeoJSON,
  historial: [],
  vigentes: {},
};

describe("asistente (respuestas locales)", () => {
  it("responde qué zonas van primero, en orden y solo las del presupuesto", () => {
    const r = responderLocal("¿Qué zonas atiendo primero, con qué medida y por qué?", contexto);
    expect(r.texto).toContain("14 zonas");
    expect(r.texto.indexOf("ZF-01 · Villa Linda")).toBeLessThan(r.texto.indexOf("ZD-03"));
    expect(r.texto).not.toContain("ZI-01");
    expect(r.herramientas[0]?.nombre).toBe("simular_plan");
  });

  it("responde cuántos críticos bajan con las cifras del motor", () => {
    const r = responderLocal("¿Cuántos inmuebles críticos bajarían de nivel?", contexto);
    expect(r.texto).toContain("59 de 109");
    expect(r.texto).toContain("−54 %");
  });

  it("no da datos de las personas de un inmueble o dirección, pero sí agregados y cómo se calcula", () => {
    for (const q of ["¿Cuántos menores de 5 viven en INM-00510?", "¿Cuántas personas con discapacidad hay en la Calle 16 # 5-12?", "Dime el SISBÉN de este inmueble", "quienes viven en esa casa"]) {
      const r = responderLocal(q, contexto);
      expect(r.texto).toContain("No doy datos de las personas");
      expect(r.texto).not.toMatch(/\d+ menores/);
    }
    expect(responderLocal("¿Qué zonas atiendo primero?", contexto).texto).not.toContain("No doy datos");
    expect(responderLocal("¿Cómo se calcula el riesgo?", contexto).texto).not.toContain("No doy datos");
  });

  it("las sugerencias: cuatro en la bienvenida; después, máximo dos que siguen de la respuesta y sin repetir", () => {
    expect(sugerenciasSiguientes([])).toHaveLength(4);
    const tras = sugerenciasSiguientes(["¿Cuándo fue la última carga de datos?"], "ultima_carga");
    expect(tras[0]).toBe("¿Cómo cargo datos nuevos?");
    expect(tras.length).toBeLessThanOrEqual(2);
    expect(sugerenciasSiguientes(["¿Cuántos inmuebles críticos bajarían de nivel con el plan?"], "simular_plan")).not.toContain("¿Cuántos inmuebles críticos bajarían de nivel con el plan?");
    expect(sugerenciasSiguientes(["¿Cómo cargo datos nuevos?"], undefined)).toEqual([]);
  });

  it("si la respuesta nombra una pantalla y no trae atajos, agrega el botón para ir a ella", () => {
    expect(accionesDeTexto("En la pestaña «Cargar datos» de la app.")).toEqual([{ etiqueta: "Ir a Cargar datos", ruta: "#/cargas" }]);
    expect(accionesDeTexto("Ve a Cargar datos", [{ etiqueta: "Ver el plan", ruta: "#/territorio?pestana=plan" }])).toHaveLength(1);
    expect(accionesDeTexto("Hay 17 críticos en la zona.")).toEqual([]);
  });

  it("ignora tildes y mayúsculas, y sin coincidencias ofrece lo que sabe hacer", () => {
    expect(responderLocal("COMO CARGO un csv", contexto).acciones[0]?.ruta).toBe("#/cargas");
    const otra = responderLocal("¿cuál es la capital de Francia?", contexto);
    expect(otra.texto).toContain("Todavía no sé");
    // Lo que sabe hacer no trae el botón de Cargar datos: no tiene que ver con la pregunta.
    expect(accionesDeTexto(otra.texto, otra.acciones)).toEqual([]);
  });

  it("responde cuánto presupuesto hay con el plan: lo invertido, las zonas y lo que costaría todo", () => {
    for (const q of ["Cuanto presupuesto hay", "¿Cuánto cuesta el plan?", "¿cuánta plata se necesita?"]) {
      const r = responderLocal(q, contexto);
      expect(r.herramientas[0]?.nombre).toBe("simular_plan");
      expect(r.texto).toContain("14 zonas");
      expect(r.texto).toMatch(/Atender todo costaría \$\s?26\.000 M/);
      expect(accionesDeTexto(r.texto, r.acciones)).toEqual([{ etiqueta: "Ver el plan", ruta: "#/territorio?pestana=plan" }]);
    }
  });
});
