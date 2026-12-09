// Roles, alertas, notificaciones, visitas, auditoría y la vista pública.

import type { TipoAmenaza } from "./dominio.js";
import type { NivelRiesgo } from "./modelo.js";
import type { Medida } from "./plan.js";

export type Rol = "publico" | "planeacion" | "campo" | "admin_datos";

export interface Usuario {
  id_usuario: string;
  nombre: string;
  /** Correo institucional; también sirve para ingresar. */
  correo: string;
  /** URL de la foto de perfil; null si no tiene (el front muestra las iniciales). */
  foto_url: string | null;
  rol: Exclude<Rol, "publico">;
}

/** Datos del perfil que el propio usuario puede cambiar (el rol lo asigna el administrador). */
export interface CambiosPerfil {
  nombre?: string;
  correo?: string;
}

/** Cambio de contraseña: se exige la actual. La nueva, mínimo 8 caracteres con letras y números. */
export interface CambioClave {
  actual: string;
  nueva: string;
}

/** Recuperar la clave olvidada: se pide un código de 6 dígitos que llega al correo de la cuenta. */
export interface PeticionRecuperacion {
  correo: string;
}

/** Confirmar con el código recibido. La clave nueva sigue las reglas de `CambioClave`. */
export interface ConfirmacionRecuperacion {
  correo: string;
  codigo: string;
  nueva: string;
}

/**
 * Dónde corre la IA, para mostrarlo en la demo: el modelo del servidor de QVAC y cómo le fue a la última respuesta.
 * Sin el token y sin el texto de la conversación.
 */
export interface EstadoIa {
  /** Modelo que sirve el servidor (`qwen4-mtp`); null si no hay servidor configurado. */
  modelo: string | null;
  /** Qué servidor es: "QVAC (llama.cpp)". */
  servidor: string | null;
  /** true si el servidor respondió hace un momento. Sin servidor, la API redacta con plantillas. */
  disponible: boolean;
  /** La última respuesta del modelo desde que arrancó la API; null si todavía no hubo ninguna. */
  ultima: {
    fecha: string;
    ms_total: number;
    tokens_entrada: number;
    tokens_salida: number;
    tokens_por_segundo: number | null;
  } | null;
}

export interface Sesion {
  token: string;
  usuario: Usuario;
}

/** Vista pública: solo agregados por zona, sin inmuebles ni hogares. */
export interface ResumenZonaPublico {
  id_zona: string;
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
  localidad: string;
  barrios: string[];
  inmuebles_por_nivel: Record<NivelRiesgo, number>;
  personas_expuestas: number;
  alerta_activa: boolean;
}

export interface AlertaLluvia {
  id_alerta: string;
  id_zona: string;
  id_estacion: string;
  fecha_hora: string;
  lluvia_mm_h: number;
  umbral_mm_h: number;
}

export type CanalNotificacion = "telegram" | "correo" | "sms" | "whatsapp" | "llamada";
/**
 * borrador: redactado (a mano o por una alerta) y a la espera de que planeación lo apruebe.
 * aprobada: aprobada, en cola de envío. simulada / enviada / fallida: resultado del envío.
 */
export type EstadoNotificacion = "borrador" | "aprobada" | "simulada" | "enviada" | "fallida";

export interface Notificacion {
  id_notificacion: string;
  tipo: "alerta_zona" | "hogar";
  canal: CanalNotificacion;
  id_zona: string | null;
  id_hogar: string | null; // solo si el hogar acepta notificaciones
  destino_enmascarado: string;
  mensaje: string;
  estado: EstadoNotificacion;
  fecha: string;
  /** De dónde salió: escrito por un funcionario o creado por una alerta de lluvia. */
  origen?: "manual" | "alerta_lluvia";
  id_alerta?: string | null;
  /** Quién lo aprobó y cuándo (null mientras es borrador). */
  aprobada_por?: string | null;
  fecha_aprobacion?: string | null;
  /** Quién redactó el texto: la IA local (QVAC) o la plantilla. */
  fuente_texto?: "qvac" | "plantilla";
}

// ---------- Ficha para la familia ----------

/**
 * Ficha pública de una vivienda: lo que la familia necesita saber, en lenguaje claro. Se abre sin cuenta con un código
 * (enlace o QR). No lleva datos personales: ni nombres, ni teléfonos, ni datos del hogar; solo la vivienda y su riesgo.
 */
export interface FichaFamilia {
  codigo: string;
  id_inmueble: string;
  direccion_aprox: string;
  barrio: string;
  localidad: string;
  tipo_amenaza: TipoAmenaza;
  nivel: NivelRiesgo;
  puntaje: number;
  /** Razones del nivel, en frases cortas (salen del motor; la IA solo las redacta). */
  porque: string[];
  /** Medida prevista para la vivienda en el plan vigente, si hay. */
  medida: Medida | null;
  que_hacer: { antes: string[]; durante: string[]; despues: string[] };
  contactos: { nombre: string; telefono: string }[];
  punto_encuentro: string | null;
  /** Texto de presentación redactado para la familia. */
  texto: { texto: string; fuente: "qvac" | "plantilla" } | null;
  actualizado: string;
}

// ---------- Asistente ----------

export interface MensajeAsistente {
  de: "usuario" | "asistente";
  texto: string;
}

/**
 * Respuesta del asistente. Las cifras salen de herramientas del motor (simular plan, indicadores, zonas); la IA solo
 * redacta. `herramientas` dice cuáles se usaron, para mostrarlo; `acciones` son atajos dentro de la app.
 */
export interface RespuestaAsistente {
  texto: string;
  fuente: "qvac" | "plantilla";
  herramientas: { nombre: string; resumen: string }[];
  acciones: { etiqueta: string; ruta: string }[];
}

export interface Visita {
  id_visita: string;
  id_inmueble: string;
  funcionario: string;
  fecha: string;
  estado_estructural: "Bueno" | "Regular" | "Malo" | null;
  observaciones: string;
}

export interface EntradaAuditoria {
  fecha: string;
  usuario: string;
  accion: "carga" | "cambio_pesos" | "plan_guardado" | "plan_aprobado" | "notificacion" | "visita";
  detalle: string;
}
