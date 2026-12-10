// Plan de prevención por zona: medida, orden, costo y meta de reducción.

import type { ConteoNivel, ParametrosModelo } from "./modelo.js";

export type Medida = "reubicar" | "mitigar_obra" | "mitigar_mejoramiento" | "vigilar" | "comunicar";

/** Efecto que se modela al aplicar cada medida (supuestos editables, ver docs/modelo.md). */
export interface EfectosMedidas {
  reubicar: { E: number }; // E → 0
  mitigar_obra: { factorA: number }; // A × 0,5
  mitigar_mejoramiento: { factorVf: number }; // Vf × 0,5
  vigilar: { factorVf: number }; // Vf × 0,8
  comunicar: { factorVs: number }; // Vs × 0,8
}

export interface ParametrosPlan {
  presupuesto_cop: number;
  modelo: ParametrosModelo;
  efectos: EfectosMedidas;
}

export interface PlanZona {
  orden: number; // 1 = se atiende primero
  id_zona: string;
  medida: Medida;
  regla: string; // la regla que asignó la medida: "Deslizamiento alto con Vf ≥ 0,6"
  justificacion: string; // texto para la ficha (plantilla o redactado por la IA)
  inmuebles: string[]; // id_inmueble cubiertos
  personas: number;
  menores_5: number;
  adultos_mayores: number;
  personas_discapacidad: number;
  costo_cop: number;
  criticos_antes: number;
  criticos_despues: number;
  /**
   * Por qué va en ese puesto. Primero van las intervenciones que bajan críticos: cada crítico que baja vale 1 punto más
   * 0,5 por persona vulnerable (menores de 5, adultos mayores, personas con discapacidad) que vive allí, y se ordenan por
   * puntos por cada $1.000 M. Después van las que solo alivian el riesgo, por cuánto baja el puntaje por peso.
   * Opcionales: los planes guardados antes no los traen.
   */
  vulnerables_bajan?: number; // personas vulnerables en los inmuebles críticos que bajan de nivel
  puntos?: number; // críticos que bajan + 0,5 × vulnerables_bajan (0 si no baja ninguno)
  puntos_por_mil_millones?: number; // puntos / costo en miles de millones: el criterio del orden
  dentro_presupuesto: boolean;
  /**
   * Comparación mitigar vs. reubicar: la otra opción para los mismos inmuebles (reubicar si se eligió mitigar, mitigar
   * con obra si se eligió reubicar), con su costo y su efecto. Solo en grupos de mitigar o reubicar.
   */
  alternativa?: AlternativaMedida;
}

export interface AlternativaMedida {
  medida: Medida;
  costo_cop: number;
  criticos_despues: number;
  /** Por qué se queda la medida elegida y no esta. */
  conclusion: string;
}

export interface MetaReduccion {
  criticos_antes: number;
  criticos_despues: number;
  inmuebles_bajan: number; // inmuebles críticos que bajan de nivel
  personas_bajan: number;
  vulnerables_bajan: Pick<ConteoNivel, "menores_5" | "adultos_mayores" | "personas_discapacidad">;
  costo_total_cop: number;
  zonas_atendidas: number;
}

export type EstadoPlan = "borrador" | "aprobado";

export interface Plan {
  id_plan: string;
  id_carga: string;
  fecha: string;
  autor: string;
  estado: EstadoPlan;
  aprobado_por: string | null;
  parametros: ParametrosPlan;
  zonas: PlanZona[];
  meta: MetaReduccion;
}
