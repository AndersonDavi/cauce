// Modelo de riesgo explicable: R = 100 × A × (wf·Vf + ws·Vs) × E. Detalle y justificación en docs/modelo.md.

export type NivelRiesgo = "bajo" | "medio" | "alto" | "critico";

export const NIVELES: readonly NivelRiesgo[] = ["bajo", "medio", "alto", "critico"];

export interface ParametrosModelo {
  /** Pesos de la vulnerabilidad; wf + ws = 1. */
  pesos: { wf: number; ws: number };
  /** Puntaje mínimo de cada nivel (bajo empieza en 0). */
  cortes: { medio: number; alto: number; critico: number };
}

export const PARAMETROS_POR_DEFECTO: ParametrosModelo = {
  pesos: { wf: 0.5, ws: 0.5 },
  // R = 100·A·V, así que el corte equivale a √(R/100) en ambos factores a la vez:
  // crítico ≥ 50 ≈ amenaza y vulnerabilidad de 0,71; alto ≥ 35 ≈ 0,59; medio ≥ 20 ≈ 0,45.
  cortes: { medio: 20, alto: 35, critico: 50 },
};

export type Factor = "amenaza" | "fisica" | "social" | "exposicion";

/** Una variable que movió el puntaje, para el panel "por qué". */
export interface Contribucion {
  factor: Factor;
  variable: string; // campo del sample: "distancia_cauce_m"
  etiqueta: string; // en lenguaje claro: "A 40 m del cauce"
  valor: number; // valor normalizado de la variable en [0,1]
  aporte: number; // cuánto suma al factor, en [0,1]
  imputado: boolean; // true si el dato faltaba y se imputó
}

export interface ResultadoInmueble {
  id_inmueble: string;
  puntaje: number; // 0-100, un decimal
  nivel: NivelRiesgo;
  posicion: number; // 1 = el más urgente
  A: number;
  Vf: number;
  Vs: number;
  E: number;
  contribuciones: Contribucion[];
}

/** Lo que pide el entregable 2: id_inmueble, puntaje, nivel y posición. */
export type FilaResultados = Pick<ResultadoInmueble, "id_inmueble" | "puntaje" | "nivel" | "posicion">;

/**
 * Por debajo de esta cantidad de inmuebles, un total de menores de 5, adultos mayores o personas con discapacidad casi
 * señala casas concretas: no se da. Tampoco se da con filtros (un barrio y un nivel pueden dejar un solo inmueble).
 */
export const MINIMO_INMUEBLES_VULNERABLES = 10;

/** Personas vulnerables de un grupo; `null` si el grupo es tan chico que señalaría casas (o hay filtros). */
export interface Vulnerables {
  menores_5: number | null;
  adultos_mayores: number | null;
  personas_discapacidad: number | null;
}

export interface ConteoNivel extends Vulnerables {
  inmuebles: number;
  personas: number;
}

export type Indicadores = Record<NivelRiesgo, ConteoNivel>;
