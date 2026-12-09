// Cargas de datos y su reporte de calidad. Cada carga es una versión: los puntajes y planes apuntan a una.

export type TipoHallazgo =
  | "duplicado"
  | "coordenadas_invertidas"
  | "barrio_inconsistente"
  | "vacio_material"
  | "vacio_estado"
  | "construccion_nueva"
  | "sin_visita_tecnica"
  | "fila_invalida"
  /** Un número o una categoría que no se pudo leer (texto donde va un número, valor que no existe): se imputa. */
  | "valor_corregido";

export interface Hallazgo {
  tipo: TipoHallazgo;
  cantidad: number;
  ids: string[]; // id_inmueble afectados (o número de fila si no hay id)
  accion: string; // qué se hizo, en lenguaje claro: "Se eliminó la fila repetida"
}

export interface ReporteCalidad {
  archivo: string;
  filas_leidas: number;
  filas_validas: number;
  hallazgos: Hallazgo[];
}

export type EstadoCarga = "procesando" | "lista" | "con_errores";

export interface Carga {
  id_carga: string;
  fecha: string; // ISO 8601
  usuario: string;
  estado: EstadoCarga;
  reporte: ReporteCalidad;
  inmuebles: number;
  hogares: number;
}

/** Diferencias entre dos versiones, para el historial. */
export interface DiferenciaCargas {
  desde: string; // id_carga
  hasta: string;
  inmuebles_nuevos: string[];
  inmuebles_retirados: string[];
  inmuebles_cambiados: string[];
  construcciones_nuevas: string[];
}
