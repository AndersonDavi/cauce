import { describe, expect, it } from "vitest";
import type { Plan } from "@cauce/contrato";
import { PARAMETROS_PLAN_POR_DEFECTO } from "@cauce/motor";
import { planHtml, planMarkdown } from "./planDocumento";

const plan: Plan = {
  id_plan: "plan-001",
  id_carga: "carga-002",
  fecha: "2026-12-09T10:00:00-05:00",
  autor: "Cauce",
  estado: "borrador",
  aprobado_por: null,
  parametros: PARAMETROS_PLAN_POR_DEFECTO,
  zonas: [
    { orden: 1, id_zona: "ZI-07", medida: "mitigar_obra", regla: "r", justificacion: "Baja 17 críticos.", inmuebles: ["A", "B"], personas: 9, menores_5: 2, adultos_mayores: 1, personas_discapacidad: 0, costo_cop: 2_376_000_000, criticos_antes: 2, criticos_despues: 0, dentro_presupuesto: true },
    { orden: 2, id_zona: "ZX-<1>", medida: "comunicar", regla: "r", justificacion: "Alivia.", inmuebles: ["C"], personas: 3, menores_5: 0, adultos_mayores: 0, personas_discapacidad: 0, costo_cop: 1_000_000, criticos_antes: 0, criticos_despues: 0, dentro_presupuesto: false },
  ],
  meta: { criticos_antes: 2, criticos_despues: 0, inmuebles_bajan: 2, personas_bajan: 9, vulnerables_bajan: { menores_5: 2, adultos_mayores: 1, personas_discapacidad: 0 }, costo_total_cop: 2_376_000_000, zonas_atendidas: 1 },
};
const ctx = { nombreZona: new Map([["ZI-07", "Las Garzas"]]) };

describe("documento del plan", () => {
  it("lleva la meta, el orden y separa lo que no cabe en el presupuesto", () => {
    const md = planMarkdown(plan, ctx);
    expect(md).toContain("**2 de 2 inmuebles críticos bajan de nivel** (−100 %)");
    expect(md).toContain("| 1 | Las Garzas (ZI-07) | Mitigar con obra | 2 | 9 | 2 / 1 / 0 | $2.376 M | 2 |");
    expect(md).toContain("## Fuera del presupuesto");
  });

  it("escapa el HTML de los nombres", () => {
    expect(planHtml(plan, ctx)).toContain("ZX-&lt;1&gt;");
  });
});
