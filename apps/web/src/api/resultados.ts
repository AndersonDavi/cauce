// Entregable 2: archivo de resultados con id_inmueble, puntaje, nivel y posición, ordenado por posición.
// Mismo formato que GET /resultados.csv de la API (coma como separador, punto decimal), para que el archivo del repo,
// el botón de la app y la API den lo mismo. Solo lleva el resultado del modelo: ningún dato del hogar.

import type { FilaResultados } from "@cauce/contrato";

export const COLUMNAS_RESULTADOS = ["id_inmueble", "puntaje", "nivel", "posicion"] as const satisfies readonly (keyof FilaResultados)[];

export function resultadosCsv(resultados: readonly FilaResultados[]): string {
  const filas = [...resultados].sort((a, b) => a.posicion - b.posicion).map((r) => COLUMNAS_RESULTADOS.map((c) => String(r[c])).join(","));
  return [COLUMNAS_RESULTADOS.join(","), ...filas].join("\n") + "\n";
}
