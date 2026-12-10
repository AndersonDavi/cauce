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
  | "valor_corregido"
  /** Dato personal que venía completo (p. ej. un teléfono): se enmascara antes de guardarlo (Ley 1581). */
  | "dato_sensible"
  /** Columna que pesa en el riesgo y no vino en el archivo (personas, año, material…): ids = nombres de columna. */
  | "columna_ausente"
  /** Columna que vino más de una vez (o con dos nombres que quieren decir lo mismo): ids = nombres de columna. */
  | "columna_repetida"
  /**
   * Carga completa que retiraría más del 20 % de los registros vigentes: la versión no queda lista. ids = registros que
   * se retirarían.
   */
  | "retiro_excesivo";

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

/** Qué datos trae una carga. Cada conjunto tiene su propio historial de versiones y su versión vigente. */
export type ConjuntoDatos = "inmuebles" | "hogares" | "zonas" | "eventos" | "costos";

export interface Carga {
  id_carga: string;
  fecha: string; // ISO 8601
  usuario: string;
  estado: EstadoCarga;
  reporte: ReporteCalidad;
  inmuebles: number;
  hogares: number;
  /** Conjunto de datos de la carga; si falta, es de inmuebles (las primeras cargas no lo traían). */
  conjunto?: ConjuntoDatos;
  /** Registros válidos de la versión (inmuebles, hogares, elementos de zona, eventos o costos). */
  registros?: number;
  /**
   * true si es la versión en uso de su conjunto. Lo dicen `GET /cargas`, `GET /cargas/:id` y `POST /cargas/:id/usar`.
   * La vigente es la última versión lista que se subió, o la que se eligió después con `POST /cargas/:id/usar`.
   */
  vigente?: boolean;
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
