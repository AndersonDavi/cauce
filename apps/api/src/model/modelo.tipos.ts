// Tipos y constantes del módulo del modelo: filtros de las consultas, el cálculo en caché y la validación de parámetros.

import { z } from "zod";
import { NIVELES, type FilaResultados, type Hogar, type Inmueble, type ResultadoInmueble, type TipoAmenaza, type ZonasGeoJSON } from "@cauce/contrato";

export const TIPOS_AMENAZA = ["inundacion", "deslizamiento", "incendio_forestal"] as const satisfies readonly TipoAmenaza[];

const textoOpcional = z.string().trim().min(1).optional();

/** Filtros de la lista priorizada y del mapa (`FiltrosInmuebles` del contrato), tal como llegan por la query. */
export const EsquemaFiltros = z.object({
  localidad: textoOpcional,
  barrio: textoOpcional,
  id_zona: textoOpcional,
  tipo_amenaza: z.enum(TIPOS_AMENAZA).optional(),
  nivel: z.enum(NIVELES).optional(),
  id_carga: textoOpcional,
});

export type Filtros = z.infer<typeof EsquemaFiltros>;

/** Cuánto se pueden apartar de 1 los pesos wf + ws (redondeos de un control deslizante). */
export const TOLERANCIA_PESOS = 0.001;

/** Forma de `ParametrosModelo`. Las reglas entre campos (suma de pesos, orden de los cortes) se revisan aparte. */
export const EsquemaParametros = z.object({
  pesos: z.object({ wf: z.number().min(0).max(1), ws: z.number().min(0).max(1) }),
  cortes: z.object({ medio: z.number(), alto: z.number(), critico: z.number() }),
});

/** Resultados de una versión de inmuebles con los demás conjuntos vigentes y los parámetros guardados. */
export interface Calculo {
  /** Carga de inmuebles sobre la que se calculó. */
  id_carga: string;
  inmuebles: Inmueble[];
  hogares: Hogar[];
  zonas: ZonasGeoJSON;
  /** Ordenados por posición (1 = el más urgente). */
  resultados: ResultadoInmueble[];
  porId: Map<string, ResultadoInmueble>;
}

/** Inmuebles que pasan los filtros y sus resultados, con la posición global. */
export interface Consulta {
  inmuebles: Inmueble[];
  resultados: ResultadoInmueble[];
}

/** Cálculos que se conservan en memoria: el vigente y algunas versiones anteriores consultadas por `id_carga`. */
export const MAXIMO_EN_CACHE = 6;

/** Columnas del entregable 2 del reto, en este orden. */
export const COLUMNAS_CSV = ["id_inmueble", "puntaje", "nivel", "posicion"] as const satisfies readonly (keyof FilaResultados)[];
