// Entregable 3: el plan de prevención por zona como documento. Medida, inmuebles y personas que cubre, orden,
// justificación y la meta (cuántos críticos y cuántas personas bajan de nivel). Lo usan el script del repo
// (docs/plan-prevencion.md) y el botón "Imprimir plan" de la vista Plan. Solo cifras agregadas por zona: ningún dato
// de un hogar.

import type { Plan } from "@cauce/contrato";
import { ETIQUETA_MEDIDA, pesos } from "@cauce/motor";

export interface ContextoDocumento {
  nombreZona: ReadonlyMap<string, string>;
  /** Archivo de la carga usada, para citar la fuente. */
  fuente?: string;
}

const num = (n: number) => n.toLocaleString("es-CO");
const millones = pesos;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "0 %");
const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });

interface Fila {
  orden: number;
  zona: string;
  id_zona: string;
  medida: string;
  inmuebles: number;
  personas: number;
  vulnerables: string;
  costo: string;
  bajan: number;
  dentro: boolean;
  justificacion: string;
  /** Mitigar o reubicar: la otra opción, solo en grupos con críticos. */
  comparacion?: { elegida: string; alternativa: string; conclusion: string };
}

function datosDocumento(plan: Plan, ctx: ContextoDocumento) {
  const m = plan.meta;
  const filas: Fila[] = plan.zonas.map((z) => ({
    orden: z.orden,
    zona: ctx.nombreZona.get(z.id_zona) ?? z.id_zona,
    id_zona: z.id_zona,
    medida: ETIQUETA_MEDIDA[z.medida],
    inmuebles: z.inmuebles.length,
    personas: z.personas,
    vulnerables: `${num(z.menores_5)} / ${num(z.adultos_mayores)} / ${num(z.personas_discapacidad)}`,
    costo: millones(z.costo_cop),
    bajan: z.criticos_antes - z.criticos_despues,
    dentro: z.dentro_presupuesto,
    justificacion: z.justificacion,
    ...(z.alternativa && z.criticos_antes
      ? {
          comparacion: {
            elegida: `${ETIQUETA_MEDIDA[z.medida]}: ${millones(z.costo_cop)}, bajan ${z.criticos_antes - z.criticos_despues} de ${z.criticos_antes}`,
            alternativa: `${ETIQUETA_MEDIDA[z.alternativa.medida]}: ${millones(z.alternativa.costo_cop)}, bajan ${z.criticos_antes - z.alternativa.criticos_despues} de ${z.criticos_antes}`,
            conclusion: z.alternativa.conclusion,
          },
        }
      : {}),
  }));
  const pesos = plan.parametros.modelo.pesos;
  const meta = [
    `**${num(m.inmuebles_bajan)} de ${num(m.criticos_antes)} inmuebles críticos bajan de nivel** (−${pct(m.inmuebles_bajan, m.criticos_antes)}); quedan ${num(m.criticos_despues)}.`,
    `**${num(m.personas_bajan)} personas salen de riesgo crítico**: ${num(m.vulnerables_bajan.menores_5)} menores de 5 años, ${num(m.vulnerables_bajan.adultos_mayores)} adultos mayores y ${num(m.vulnerables_bajan.personas_discapacidad)} personas con discapacidad.`,
    `Se invierten **${millones(m.costo_total_cop)}** de un presupuesto de ${millones(plan.parametros.presupuesto_cop)}, en ${num(m.zonas_atendidas)} zonas.`,
  ];
  const supuestos = [
    `Presupuesto: ${millones(plan.parametros.presupuesto_cop)}.`,
    `Pesos del modelo: vulnerabilidad física ${Math.round(pesos.wf * 100)} % y social ${Math.round(pesos.ws * 100)} %.`,
    "Orden: primero las medidas que bajan inmuebles críticos, por beneficio por millón invertido (cada crítico que baja vale más si hay menores, adultos mayores o personas con discapacidad); después, las que solo alivian el riesgo. Con el presupuesto se ejecuta la combinación de medidas que más beneficio suma (aunque deje fuera alguna de más arriba en la fila) y, con lo que sobra, las que solo alivian.",
    "Costos de referencia del sample (costos_referencia.csv) por unidad de cada medida.",
    "Efecto simulado de cada medida: reubicar quita la exposición; la obra baja la amenaza a la mitad; el mejoramiento, la vulnerabilidad física a la mitad; vigilar y comunicar la reducen un 20 %.",
  ];
  const dentro = filas.filter((f) => f.dentro);
  const fuera = filas.filter((f) => !f.dentro);
  const comparadas = filas.filter((f) => f.comparacion);
  return { filas, dentro, fuera, comparadas, meta, supuestos, fecha: fechaLarga(plan.fecha) };
}

const fuenteTexto = (plan: Plan, ctx: ContextoDocumento) => `${plan.id_carga}${ctx.fuente ? ` (${ctx.fuente})` : ""}`;

// ---------- Markdown (repo) ----------

export function planMarkdown(plan: Plan, ctx: ContextoDocumento): string {
  const d = datosDocumento(plan, ctx);
  const tabla = (filas: Fila[]) =>
    [
      "| # | Zona | Medida | Inmuebles | Personas | Menores 5 / mayores / discapacidad | Costo | Críticos que bajan |",
      "| ---: | --- | --- | ---: | ---: | :---: | ---: | ---: |",
      ...filas.map((f) => `| ${f.orden} | ${f.zona} (${f.id_zona}) | ${f.medida} | ${num(f.inmuebles)} | ${num(f.personas)} | ${f.vulnerables} | ${f.costo} | ${f.bajan || "—"} |`),
    ].join("\n");
  return [
    "# Plan de prevención del riesgo por zona",
    "",
    `Generado con Cauce el ${d.fecha} a partir de la carga ${fuenteTexto(plan, ctx)}. Se regenera con \`npm run plan\`.`,
    "",
    "## Meta",
    "",
    ...d.meta.map((x) => `- ${x}`),
    "",
    "## Supuestos",
    "",
    ...d.supuestos.map((x) => `- ${x}`),
    "",
    "## Zonas que se atienden, en orden",
    "",
    tabla(d.dentro),
    "",
    ...(d.fuera.length ? ["## Fuera del presupuesto", "", tabla(d.fuera), ""] : []),
    ...(d.comparadas.length
      ? [
          "## Mitigar o reubicar",
          "",
          "Para cada grupo con inmuebles críticos se compara la medida elegida con la otra opción sobre los mismos inmuebles: su costo y cuántos críticos bajarían.",
          "",
          "| # | Zona | Elegida | Alternativa | Por qué |",
          "| ---: | --- | --- | --- | --- |",
          ...d.comparadas.map((f) => `| ${f.orden} | ${f.zona} (${f.id_zona}) | ${f.comparacion!.elegida} | ${f.comparacion!.alternativa} | ${f.comparacion!.conclusion} |`),
          "",
        ]
      : []),
    "## Por qué, zona por zona",
    "",
    ...d.filas.flatMap((f) => [`${f.orden}. **${f.zona}, ${f.medida.toLowerCase()}.** ${f.justificacion}${f.dentro ? "" : " *(No cabe en el presupuesto.)*"}`]),
    "",
    "El cálculo del riesgo de cada inmueble está en [modelo.md](modelo.md) y el puntaje de cada uno en [resultados.csv](../data/resultados/resultados.csv).",
    "",
  ].join("\n");
}

// ---------- HTML imprimible (app) ----------

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const negritas = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

export function planHtml(plan: Plan, ctx: ContextoDocumento): string {
  const d = datosDocumento(plan, ctx);
  const tabla = (filas: Fila[]) => `<table>
<thead><tr><th>#</th><th>Zona</th><th>Medida</th><th>Inmuebles</th><th>Personas</th><th>Menores 5 / mayores / discap.</th><th>Costo</th><th>Críticos que bajan</th></tr></thead>
<tbody>${filas
    .map(
      (f) =>
        `<tr><td>${f.orden}</td><td>${esc(f.zona)} <small>${esc(f.id_zona)}</small></td><td>${esc(f.medida)}</td><td>${num(f.inmuebles)}</td><td>${num(f.personas)}</td><td>${f.vulnerables}</td><td>${f.costo}</td><td>${f.bajan || "—"}</td></tr>`,
    )
    .join("")}</tbody></table>`;
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Plan de prevención del riesgo por zona</title>
<style>
  @page { margin: 16mm; }
  body { font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #09090b; max-width: 960px; margin: 24px auto; padding: 0 16px; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 22px 0 8px; break-after: avoid; }
  .sub { color: #52525b; margin: 0 0 12px; }
  .meta { border: 1px solid #e4e4e7; border-radius: 12px; padding: 12px 16px; background: #fafafa; }
  .meta p { margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { padding: 6px 8px; border-bottom: 1px solid #e4e4e7; text-align: left; vertical-align: top; }
  th { font-weight: 600; color: #52525b; }
  td:nth-child(n+4), th:nth-child(n+4) { text-align: right; } td:nth-child(6), th:nth-child(6) { text-align: center; }
  tr { break-inside: avoid; } small { color: #71717a; }
  ol li { margin-bottom: 6px; break-inside: avoid; }
  ul { padding-left: 18px; } .fuera { color: #71717a; }
  tr.comparar td { text-align: left !important; }
</style></head><body>
<h1>Plan de prevención del riesgo por zona</h1>
<p class="sub">Generado con Cauce el ${d.fecha} · carga ${esc(fuenteTexto(plan, ctx))}</p>
<div class="meta">${d.meta.map((x) => `<p>${negritas(x)}</p>`).join("")}</div>
<h2>Zonas que se atienden, en orden</h2>
${tabla(d.dentro)}
${d.fuera.length ? `<h2>Fuera del presupuesto</h2>${tabla(d.fuera)}` : ""}
${d.comparadas.length ? `<h2>Mitigar o reubicar</h2>
<table><thead><tr><th>#</th><th>Zona</th><th>Elegida</th><th>Alternativa</th><th>Por qué</th></tr></thead>
<tbody>${d.comparadas.map((f) => `<tr class="comparar"><td>${f.orden}</td><td>${esc(f.zona)}</td><td>${esc(f.comparacion!.elegida)}</td><td>${esc(f.comparacion!.alternativa)}</td><td>${esc(f.comparacion!.conclusion)}</td></tr>`).join("")}</tbody></table>` : ""}
<h2>Por qué, zona por zona</h2>
<ol>${d.filas.map((f) => `<li${f.dentro ? "" : ' class="fuera"'}><strong>${esc(f.zona)}, ${esc(f.medida.toLowerCase())}.</strong> ${esc(f.justificacion)}${f.dentro ? "" : " <em>(No cabe en el presupuesto.)</em>"}</li>`).join("")}</ol>
<h2>Supuestos</h2>
<ul>${d.supuestos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
</body></html>`;
}
