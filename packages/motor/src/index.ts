// Firmas del motor. El front las usa para simular en vivo y el back para los resultados oficiales,
// así los números nunca se desvían. Implementación en curso (issue "motor v1").

import type { Hogar, Indicadores, Inmueble, ParametrosModelo, ParametrosPlan, Plan, ResultadoInmueble, ZonasGeoJSON } from "@cauce/contrato";

export interface DatosMotor {
  inmuebles: Inmueble[];
  hogares: Hogar[];
  zonas: ZonasGeoJSON;
}

/** Puntaje, nivel, posición y desglose de cada inmueble. */
export function calcularRiesgo(_datos: DatosMotor, _parametros: ParametrosModelo): ResultadoInmueble[] {
  throw new Error("calcularRiesgo: pendiente");
}

/** Inmuebles y personas por nivel, con menores de 5, adultos mayores y personas con discapacidad. */
export function calcularIndicadores(_datos: DatosMotor, _resultados: ResultadoInmueble[]): Indicadores {
  throw new Error("calcularIndicadores: pendiente");
}

/** Medida por zona, orden greedy dentro del presupuesto y meta de reducción. */
export function generarPlan(
  _datos: DatosMotor,
  _parametros: ParametrosPlan,
  _ids: { id_plan: string; id_carga: string; autor: string; fecha: string },
): Plan {
  throw new Error("generarPlan: pendiente");
}
