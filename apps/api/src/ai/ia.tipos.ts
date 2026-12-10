// Tipos y constantes de la redacción con QVAC: la petición, los hechos que se le pasan al modelo y el encargo.

import { z } from "zod";
import type { CanalNotificacion, NivelRiesgo, TipoAmenaza } from "@cauce/contrato";

export const CANALES = ["telegram", "correo", "sms", "whatsapp", "llamada"] as const satisfies readonly CanalNotificacion[];

/** Cuerpo de `POST /ia/redactar` (ruta `redactar` del contrato). */
export const EsquemaRedactar = z.object({
  tipo: z.enum(["zona", "mensaje"]),
  /** `zona`: id_zona. `mensaje`: id_zona (a toda la zona) o id_hogar (a un hogar). */
  id: z.string().trim().min(1).max(40),
  canal: z.enum(CANALES).optional(),
});

export type PeticionRedactar = z.infer<typeof EsquemaRedactar>;

export interface Redaccion {
  texto: string;
  fuente: "qvac" | "plantilla";
}

/** Agregados de una zona, todos sacados de los resultados del motor y de los eventos cargados. */
export interface HechosZona {
  id_zona: string;
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
  localidad: string;
  barrios: string[];
  inmuebles: number;
  por_nivel: Record<NivelRiesgo, number>;
  /** Puesto de la zona entre todas, por inmuebles críticos (y altos para desempatar). 1 = la que más tiene. */
  puesto: number;
  zonas: number;
  /**
   * Personas en inmuebles de riesgo crítico o alto. Sin menores, adultos mayores ni discapacidad: por zona dirían dónde
   * viven las personas vulnerables (docs/contrato.md, «Datos de personas»).
   */
  personas: number;
  /** Variables que más aportan al riesgo de esos inmuebles, en lenguaje claro. */
  razones: string[];
  /** Medida que el motor asigna a más inmuebles de la zona. */
  medida: { etiqueta: string; inmuebles: number } | null;
  emergencias: number;
  viviendas_afectadas: number;
  ultimo_anio: string | null;
}

/**
 * Lo único que se usa de un hogar para redactarle un mensaje: dónde está, el riesgo de su vivienda y si aceptó que le
 * escriban. Ningún dato de las personas que lo forman.
 */
export interface HechosHogar {
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
  nivel: NivelRiesgo;
  acepta_notificaciones: boolean;
}

/** Lo que se le pide al modelo: qué escribir, con qué datos, y el texto que sale si el modelo no responde bien. */
export interface Encargo {
  /** Para quién se escribe: entra en las instrucciones generales. */
  audiencia: string;
  instruccion: string;
  /** Los únicos datos que el modelo puede usar. Toda cifra del texto tiene que estar aquí. */
  lineas: string[];
  /** Cuántas frases se le piden al modelo. Se pide en frases: contando caracteres se alarga y se equivoca. */
  frases: number;
  /** Largo máximo del texto, en caracteres. Lo que se pase se descarta. */
  maximo: number;
  /** Texto fijo con los mismos datos. */
  plantilla: string;
}

/** Tiempos de la llamada al servidor de inferencia. El servidor del reto es compartido y a veces responde "ocupado". */
export interface TiemposQvac {
  limiteMs: number;
  intentos: number;
  /** Intentos por ronda del asistente. Insiste más que la redacción porque no tiene plantilla a la que caer. */
  intentosChat?: number;
  /** Espera antes de reintentar; crece con cada intento. */
  esperaMs: number;
}

export const TIEMPOS_POR_DEFECTO: TiemposQvac = { limiteMs: 15_000, intentos: 2, intentosChat: 4, esperaMs: 1_500 };

/**
 * Tokens de salida. Se pide al modelo que no razone (`reasoning_effort: "none"`): razonando gastaba miles de tokens y
 * a veces no le quedaba ninguno para el texto. El margen es por si un servidor no atiende esa opción.
 */
export const MAXIMO_TOKENS = 2_000;

/** Textos ya redactados que se conservan, para no pedir dos veces lo mismo al servidor. */
export const MAXIMO_EN_CACHE = 300;

/** Largo máximo de un mensaje según el canal. Un SMS es un solo segmento. */
export const LARGO_POR_CANAL: Record<CanalNotificacion, number> = { sms: 160, whatsapp: 400, telegram: 400, llamada: 600, correo: 700 };
export const LARGO_MENSAJE = 320;
export const LARGO_ZONA = 900;
