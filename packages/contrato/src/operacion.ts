// Roles, alertas, notificaciones, visitas, auditoría y la vista pública.

import type { TipoAmenaza } from "./dominio.js";
import type { NivelRiesgo } from "./modelo.js";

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
export type EstadoNotificacion = "simulada" | "enviada" | "fallida";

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

/** Un turno de la conversación con el asistente. */
export interface MensajeChat {
  rol: "usuario" | "asistente";
  texto: string;
}

/** El servidor no guarda la conversación: el front la envía completa en cada turno; el último mensaje es del usuario. */
export interface PeticionChat {
  mensajes: MensajeChat[];
}

export interface RespuestaChat {
  /** Texto plano, con saltos de línea y listas con guion. */
  texto: string;
  /** Qué consultó el asistente para responder, en lenguaje claro: "Zonas por prioridad", "Simulación del plan". */
  consultas: string[];
  /** false si la respuesta trae alguna cifra que no salió de las consultas: hay que mostrarla con un aviso. */
  cifras_verificadas: boolean;
}
