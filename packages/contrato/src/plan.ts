// Plan de prevención por zona: medida, orden, costo y meta de reducción.

import { MINIMO_INMUEBLES_VULNERABLES, type Indicadores, type ParametrosModelo, type ResultadoInmueble, type Vulnerables } from "./modelo.js";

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
  /*
   * Sin personas ni vulnerables por intervención: una intervención puede cubrir un solo inmueble, y su cifra diría
   * cuántos menores, adultos mayores o personas con discapacidad viven en esa casa. El orden sí los tiene en cuenta
   * (cada crítico que baja vale más si allí viven personas vulnerables), pero el servidor no los entrega por grupo.
   */
  costo_cop: number;
  criticos_antes: number;
  criticos_despues: number;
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
  /** Del plan entero; `null` si bajan menos de MINIMO_INMUEBLES_VULNERABLES inmuebles (señalaría casas). */
  vulnerables_bajan: Vulnerables;
  costo_total_cop: number;
  zonas_atendidas: number;
}

/**
 * POST /simulacion: lo que el navegador ya no puede calcular porque no recibe las personas de cada inmueble. Con los
 * pesos, cortes y presupuesto que se estén probando, el servidor devuelve los totales por nivel, el plan y el después.
 */
export interface PeticionSimulacion {
  modelo: ParametrosModelo;
  presupuesto_cop: number;
  /** Filtros de la lista: solo cambian los indicadores (el plan es siempre de todo el territorio). */
  filtros?: Partial<Record<"localidad" | "barrio" | "id_zona" | "tipo_amenaza" | "nivel", string>>;
}

/** Un inmueble si se ejecuta el plan: solo sus factores y su nivel (las contribuciones no cambian con el plan). */
export type DespuesInmueble = Pick<ResultadoInmueble, "id_inmueble" | "puntaje" | "nivel" | "posicion" | "A" | "Vf" | "Vs" | "E">;

export interface Simulacion {
  indicadores: Indicadores;
  plan: Plan;
  despues: DespuesInmueble[];
  /** Costo de atender todo lo que piden las reglas: el tope del presupuesto. */
  costo_total_cop: number;
}

/** Los campos de personas que traían las intervenciones de los planes guardados antes de quitarlos. */
const CAMPOS_PERSONAS_PLAN = ["personas", "menores_5", "adultos_mayores", "personas_discapacidad", "vulnerables_bajan", "puntos", "puntos_por_mil_millones"] as const;

/**
 * Un plan listo para salir de la API: sin personas por intervención (también los guardados antes, que sí las traían) y
 * sin el total de vulnerables si bajan muy pocos inmuebles.
 */
export function planSinPersonas(plan: Plan): Plan {
  const zonas = plan.zonas.map((z) => {
    const copia: Record<string, unknown> = { ...z };
    for (const campo of CAMPOS_PERSONAS_PLAN) delete copia[campo];
    return copia as unknown as PlanZona;
  });
  const pocos = plan.meta.inmuebles_bajan < MINIMO_INMUEBLES_VULNERABLES;
  const vulnerables_bajan = pocos ? { menores_5: null, adultos_mayores: null, personas_discapacidad: null } : plan.meta.vulnerables_bajan;
  return { ...plan, zonas, meta: { ...plan.meta, vulnerables_bajan } };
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
