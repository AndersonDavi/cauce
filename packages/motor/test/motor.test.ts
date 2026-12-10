import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MINIMO_INMUEBLES_VULNERABLES, PARAMETROS_POR_DEFECTO, type Inmueble } from "@cauce/contrato";
import { alternativaDe, asignarMedida, calcularIndicadores, concluir, calcularRiesgo, crearContexto, evaluarInmueble, generarPlan, mejorCombinacion, nivelDe, PARAMETROS_PLAN_POR_DEFECTO, puntajeDe, reponderar, type DatosMotor } from "../src/index.js";

const MOCK = join(import.meta.dirname, "..", "..", "..", "apps", "web", "public", "mock");
const leer = (n: string) => JSON.parse(readFileSync(join(MOCK, `${n}.json`), "utf8"));
const datos: DatosMotor = { inmuebles: leer("inmuebles"), hogares: leer("hogares"), zonas: leer("zonas"), eventos: leer("eventos"), costos: leer("costos") };
const ids = { id_plan: "plan-test", id_carga: "carga-001", autor: "test", fecha: "2026-12-09" };

describe("fórmula", () => {
  it("R = 100 × A × (wf·Vf + ws·Vs) × E", () => {
    expect(puntajeDe(0.8, 0.6, 0.4, 1, { wf: 0.5, ws: 0.5 })).toBe(40);
    expect(puntajeDe(1, 1, 1, 1, { wf: 0.5, ws: 0.5 })).toBe(100);
    expect(puntajeDe(0.9, 0.9, 0.9, 0, { wf: 0.5, ws: 0.5 })).toBe(0);
  });

  it("niveles por cortes, incluyendo los bordes", () => {
    const c = PARAMETROS_POR_DEFECTO.cortes;
    expect(nivelDe(c.critico, c)).toBe("critico");
    expect(nivelDe(c.critico - 0.1, c)).toBe("alto");
    expect(nivelDe(c.alto, c)).toBe("alto");
    expect(nivelDe(c.medio, c)).toBe("medio");
    expect(nivelDe(0, c)).toBe("bajo");
  });
});

describe("riesgo sobre el sample", () => {
  const resultados = calcularRiesgo(datos, PARAMETROS_POR_DEFECTO);

  it("un resultado por inmueble, con posiciones 1..n en orden de puntaje", () => {
    expect(resultados).toHaveLength(910);
    expect(resultados.map((r) => r.posicion)).toEqual(resultados.map((_, i) => i + 1));
    for (let i = 1; i < resultados.length; i++) expect(resultados[i - 1]!.puntaje).toBeGreaterThanOrEqual(resultados[i]!.puntaje);
  });

  it("puntajes en [0,100] y factores en [0,1]", () => {
    for (const r of resultados) {
      expect(r.puntaje).toBeGreaterThanOrEqual(0);
      expect(r.puntaje).toBeLessThanOrEqual(100);
      for (const f of [r.A, r.Vf, r.Vs, r.E]) expect(f).toBeGreaterThanOrEqual(0), expect(f).toBeLessThanOrEqual(1);
    }
  });

  it("los aportes de cada factor suman el valor del factor", () => {
    for (const r of resultados.slice(0, 50)) {
      const suma = (f: string) => r.contribuciones.filter((c) => c.factor === f).reduce((s, c) => s + c.aporte, 0);
      expect(suma("amenaza")).toBeCloseTo(r.A, 2);
      expect(suma("fisica")).toBeCloseTo(r.Vf, 2);
      expect(suma("social")).toBeCloseTo(r.Vs, 2);
    }
  });

  it("los datos imputados quedan marcados en el porqué", () => {
    const imputado = datos.inmuebles.find((i) => i.marcas.includes("material_imputado"))!;
    const r = resultados.find((x) => x.id_inmueble === imputado.id_inmueble)!;
    expect(r.contribuciones.find((c) => c.variable === "material_predominante")!.imputado).toBe(true);
  });

  it("hay inmuebles en los cuatro niveles", () => {
    const ind = calcularIndicadores(datos, resultados);
    for (const n of ["bajo", "medio", "alto", "critico"] as const) expect(ind[n].inmuebles).toBeGreaterThan(0);
    expect(Object.values(ind).reduce((s, c) => s + c.inmuebles, 0)).toBe(910);
  });

  it("es determinista", () => {
    expect(calcularRiesgo(datos, PARAMETROS_POR_DEFECTO)).toEqual(resultados);
  });

  it("reponderar cambia puntajes sin necesitar hogares", () => {
    const soloFisica = { ...PARAMETROS_POR_DEFECTO, pesos: { wf: 1, ws: 0 } };
    const r = reponderar(resultados, soloFisica);
    for (const x of r.slice(0, 20)) expect(x.puntaje).toBeCloseTo(100 * x.A * x.Vf * x.E, 0);
    expect(r.map((x) => x.posicion)).toEqual(r.map((_, i) => i + 1));
    // Con los mismos pesos queda igual, posiciones incluidas: el desempate es la posición que ya traía.
    expect(reponderar(resultados, PARAMETROS_POR_DEFECTO)).toEqual(resultados);
  });

  it("las etiquetas del factor social no dicen quién vive en el inmueble", () => {
    for (const r of resultados.slice(0, 50))
      for (const c of r.contribuciones.filter((x) => x.factor === "social")) expect(c.etiqueta).not.toMatch(/\d+ (menores|adultos|personas|con discapacidad)|SISBÉN [A-D]|Tenencia:/);
  });

  it("reubicar lleva el puntaje a 0", () => {
    const ctx = crearContexto(datos);
    const r = evaluarInmueble(datos.inmuebles[0]!, ctx, PARAMETROS_POR_DEFECTO, { E: 0 });
    expect(r.puntaje).toBe(0);
    expect(r.nivel).toBe("bajo");
  });
});

describe("reglas de medida", () => {
  const base = datos.inmuebles.find((i) => i.tipo_amenaza === "deslizamiento" && i.nivel_amenaza === "alta")!;
  const con = (cambios: Partial<Inmueble>): Inmueble => ({ ...base, marcas: [], ...cambios });

  it("R1: deslizamiento alto con vivienda frágil se reubica", () => {
    expect(asignarMedida(con({}), { nivel: "critico", Vf: 0.7, Vs: 0.5 })?.medida).toBe("reubicar");
  });
  it("deslizamiento en riesgo alto con vivienda resistente se mitiga con obra", () => {
    expect(asignarMedida(con({}), { nivel: "alto", Vf: 0.3, Vs: 0.5 })?.medida).toBe("mitigar_obra");
  });
  it("una construcción nueva sin riesgo alto se vigila", () => {
    expect(asignarMedida(con({ marcas: ["construccion_nueva"] }), { nivel: "medio", Vf: 0.3, Vs: 0.3 })?.medida).toBe("vigilar");
  });
  it("riesgo medio con familias vulnerables: comunicar", () => {
    expect(asignarMedida(con({}), { nivel: "medio", Vf: 0.3, Vs: 0.7 })?.medida).toBe("comunicar");
  });
  it("riesgo bajo sin hallazgos: ninguna medida", () => {
    expect(asignarMedida(con({}), { nivel: "bajo", Vf: 0.2, Vs: 0.2 })).toBeNull();
  });
});

describe("plan", () => {
  const antes = calcularRiesgo(datos, PARAMETROS_POR_DEFECTO);

  it("respeta el presupuesto", () => {
    const { plan } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, ids, antes);
    const gastado = plan.zonas.filter((z) => z.dentro_presupuesto).reduce((s, z) => s + z.costo_cop, 0);
    expect(gastado).toBe(plan.meta.costo_total_cop);
    expect(gastado).toBeLessThanOrEqual(PARAMETROS_PLAN_POR_DEFECTO.presupuesto_cop);
  });

  it("elige la combinación que más puntos suma: nunca menos que llenar el presupuesto en orden de rendimiento", () => {
    for (const presupuesto_cop of [1_000_000_000, 2_500_000_000, 3_000_000_000, 7_500_000_000, 10_000_000_000, 15_000_000_000]) {
      const { plan } = generarPlan(datos, { ...PARAMETROS_PLAN_POR_DEFECTO, presupuesto_cop }, ids, antes);
      const deCriticos = plan.zonas.filter((z) => z.puntos! > 0);
      const elegidos = deCriticos.filter((z) => z.dentro_presupuesto).reduce((s, z) => s + z.puntos!, 0);
      let restante = presupuesto_cop;
      let enOrden = 0;
      for (const z of deCriticos) {
        if (z.costo_cop > restante) continue;
        restante -= z.costo_cop;
        enOrden += z.puntos!;
      }
      expect(elegidos).toBeGreaterThanOrEqual(enOrden - 1e-9);
    }
    // Con $2.500 M el orden se queda corto: llenar en orden no alcanza el óptimo.
    const { plan } = generarPlan(datos, { ...PARAMETROS_PLAN_POR_DEFECTO, presupuesto_cop: 2_500_000_000 }, ids, antes);
    expect(plan.meta.inmuebles_bajan).toBeGreaterThan(16);
  });

  it("mejorCombinacion coincide con probar todas las combinaciones", () => {
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
    for (let caso = 0; caso < 200; caso++) {
      const grupos = Array.from({ length: 1 + Math.floor(azar() * 9) }, () => ({ costo_cop: Math.round(1 + azar() * 3_000) * 1_000_000, beneficio: Math.round(azar() * 40) / 2 }));
      const presupuesto_cop = Math.round(azar() * 8_000) * 1_000_000;
      let mejor = 0;
      for (let m = 0; m < 1 << grupos.length; m++) {
        let costo = 0;
        let beneficio = 0;
        grupos.forEach((g, i) => {
          if (m & (1 << i)) {
            costo += g.costo_cop;
            beneficio += g.beneficio;
          }
        });
        if (costo <= presupuesto_cop) mejor = Math.max(mejor, beneficio);
      }
      const toma = mejorCombinacion(grupos, presupuesto_cop);
      expect(grupos.filter((_, i) => toma[i]).reduce((s, g) => s + g.costo_cop, 0)).toBeLessThanOrEqual(presupuesto_cop);
      expect(grupos.filter((_, i) => toma[i]).reduce((s, g) => s + g.beneficio, 0)).toBeCloseTo(mejor, 9);
    }
  });

  it("primero van las intervenciones que bajan críticos; después, las que solo alivian", () => {
    const { plan } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, ids, antes);
    const bajan = (z: (typeof plan.zonas)[number]) => z.criticos_antes > z.criticos_despues;
    const primeras = plan.zonas.filter(bajan);
    expect(primeras.length).toBeGreaterThan(0);
    expect(plan.zonas.slice(0, primeras.length)).toEqual(primeras);
  });

  it("ninguna intervención dice cuántas personas o vulnerables tiene (una sola casa quedaría señalada)", () => {
    const { plan } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, ids, antes);
    expect(plan.zonas.some((z) => z.inmuebles.length === 1)).toBe(true);
    for (const z of plan.zonas) {
      for (const campo of ["personas", "menores_5", "adultos_mayores", "personas_discapacidad", "vulnerables_bajan", "puntos", "puntos_por_mil_millones"]) expect(z).not.toHaveProperty(campo);
      expect(z.justificacion).not.toMatch(/personas|menores|adultos mayores|discapacidad/);
    }
    // El total del plan sí, si bajan suficientes inmuebles; con muy pocos, no.
    expect(plan.meta.inmuebles_bajan).toBeGreaterThanOrEqual(MINIMO_INMUEBLES_VULNERABLES);
    expect(plan.meta.vulnerables_bajan.menores_5).toBeGreaterThan(0);
    const corto = generarPlan(datos, { ...PARAMETROS_PLAN_POR_DEFECTO, presupuesto_cop: 300_000_000 }, ids, antes).plan;
    expect(corto.meta.inmuebles_bajan).toBeLessThan(MINIMO_INMUEBLES_VULNERABLES);
    expect(corto.meta.vulnerables_bajan).toEqual({ menores_5: null, adultos_mayores: null, personas_discapacidad: null });
  });

  it("los indicadores no dan vulnerables con filtros ni en niveles con muy pocos inmuebles", () => {
    expect(calcularIndicadores(datos, antes).critico.menores_5).toBeGreaterThan(0);
    const conFiltros = calcularIndicadores(datos, antes.slice(0, 40), { conFiltros: true });
    expect(conFiltros.critico).toMatchObject({ inmuebles: 40, menores_5: null, adultos_mayores: null, personas_discapacidad: null });
    const pocos = calcularIndicadores(datos, antes.slice(0, 3));
    expect(pocos.critico).toMatchObject({ inmuebles: 3, menores_5: null });
  });

  it("sin presupuesto no baja ningún crítico", () => {
    const { plan } = generarPlan(datos, { ...PARAMETROS_PLAN_POR_DEFECTO, presupuesto_cop: 0 }, ids, antes);
    expect(plan.meta.inmuebles_bajan).toBe(0);
    expect(plan.meta.criticos_despues).toBe(plan.meta.criticos_antes);
  });

  it("más presupuesto nunca baja menos críticos", () => {
    let previo = -1;
    for (const p of [0, 2e9, 5e9, 10e9, 20e9, 1e15]) {
      const { plan } = generarPlan(datos, { ...PARAMETROS_PLAN_POR_DEFECTO, presupuesto_cop: p }, ids, antes);
      expect(plan.meta.inmuebles_bajan).toBeGreaterThanOrEqual(previo);
      previo = plan.meta.inmuebles_bajan;
    }
  });

  it("primero va lo que baja críticos, cada inmueble en un solo grupo", () => {
    const { plan } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, ids, antes);
    const bajan = plan.zonas.map((z) => z.criticos_antes > z.criticos_despues);
    expect(bajan.indexOf(false)).toBeGreaterThan(bajan.lastIndexOf(true));
    const todos = plan.zonas.flatMap((z) => z.inmuebles);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it("el después coincide con la meta", () => {
    const { plan, despues } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, ids, antes);
    expect(despues.filter((r) => r.nivel === "critico")).toHaveLength(plan.meta.criticos_despues);
    expect(plan.meta.criticos_antes - plan.meta.criticos_despues).toBe(plan.meta.inmuebles_bajan);
  });
});

describe("mitigar vs. reubicar", () => {
  const antes = calcularRiesgo(datos, PARAMETROS_POR_DEFECTO);
  const { plan } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, ids, antes);

  it("compara solo mitigar y reubicar, siempre con la otra opción", () => {
    for (const z of plan.zonas) {
      const otra = alternativaDe(z.medida);
      if (!otra) expect(z.alternativa).toBeUndefined();
      else {
        expect(z.alternativa?.medida).toBe(otra);
        expect(z.alternativa!.costo_cop).toBeGreaterThan(0);
        expect(z.alternativa!.conclusion.length).toBeGreaterThan(20);
      }
    }
    expect(plan.zonas.some((z) => z.medida === "reubicar" && z.alternativa)).toBe(true);
  });

  it("reubicar deja a todos los inmuebles fuera de riesgo crítico", () => {
    for (const z of plan.zonas.filter((z) => z.alternativa?.medida === "reubicar")) expect(z.alternativa!.criticos_despues).toBe(0);
  });

  it("la conclusión dice por qué se queda la medida elegida", () => {
    const elegida = { medida: "mitigar_obra" as const, costo_cop: 100e6, criticos_antes: 4, criticos_despues: 0 };
    expect(concluir(elegida, { medida: "reubicar", costo_cop: 500e6, criticos_despues: 0 })).toMatch(/logra lo mismo por menos/);
    expect(concluir(elegida, { medida: "reubicar", costo_cop: 90e6, criticos_despues: 0 })).toMatch(/no saca a las familias/);
    expect(concluir({ ...elegida, criticos_despues: 2 }, { medida: "reubicar", costo_cop: 500e6, criticos_despues: 0 })).toMatch(/presupuesto alcanza/);
    expect(concluir({ ...elegida, medida: "reubicar" }, { medida: "mitigar_obra", costo_cop: 50e6, criticos_despues: 0 })).toMatch(/regla R1/);
    expect(concluir({ ...elegida, criticos_antes: 1 }, { medida: "reubicar", costo_cop: 500e6, criticos_despues: 0 })).toMatch(/el mismo inmueble crítico/);
  });
});

describe("costos del plan desde la referencia", () => {
  it("toma cada costo de su intervención y deja el resto por defecto", async () => {
    const { costosDesde, COSTOS } = await import("../src/plan");
    const t = costosDesde([
      { intervencion: "Reubicación de vivienda (VIP/VIS)", unidad: "vivienda", costo_referencia_cop: 150_000_000 },
      { intervencion: "Limpieza y mantenimiento de cauce", unidad: "metro lineal/año", costo_referencia_cop: 120_000 },
    ]);
    expect(t.reubicacion_vivienda).toBe(150_000_000);
    expect(t.muro_m).toBe(COSTOS.muro_m);
    expect(t.comunicacion_hogar).toBe(COSTOS.comunicacion_hogar);
  });
});
