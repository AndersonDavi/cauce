// Roles, alertas, notificaciones, visitas, auditoría y la vista pública.

import type { TipoAmenaza } from "./dominio.js";
import type { NivelRiesgo } from "./modelo.js";
import type { Medida } from "./plan.js";

/** El superadministrador entra a todo lo que pide sesión y es el único que crea las cuentas de los gestores. */
export type Rol = "publico" | "planeacion" | "campo" | "admin_datos" | "superadmin";

/** Roles que el superadministrador puede dar a un gestor. Otro superadministrador no se crea desde la app. */
export type RolGestor = "planeacion" | "campo" | "admin_datos";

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

export interface Sesion {
  token: string;
  usuario: Usuario;
}

/**
 * Verificación en dos pasos (#75), hoy solo para el superadministrador. Tras la clave, el ingreso no entrega la sesión
 * sino un desafío: "configurar" la primera vez (trae el enlace del QR para la app de autenticación y pide elegir la clave
 * definitiva, porque la del servidor es temporal) y "verificar" las siguientes (pide el código de la app).
 * El desafío vence a los 5 minutos, sirve una sola vez y no da acceso a nada más.
 */
export interface DesafioSegundoFactor {
  segundo_factor: "configurar" | "verificar";
  desafio: string;
  /** Solo con "configurar": `otpauth://totp/...`, para dibujarlo como QR o copiar el secreto a mano. */
  otpauth_uri?: string;
}

/** Lo que responde POST /auth/login: la sesión, o un desafío de verificación en dos pasos. */
export type RespuestaIngreso = Sesion | DesafioSegundoFactor;

export interface ConfiguracionSegundoFactor {
  desafio: string;
  /** El código de 6 dígitos que muestra la app después de escanear el QR. */
  codigo: string;
  /** La clave definitiva; la del servidor era temporal. Misma regla que `CambioClave`. */
  nueva: string;
}

export interface VerificacionSegundoFactor {
  desafio: string;
  codigo: string;
}

/** Datos con los que el superadministrador crea la cuenta de un gestor. La clave la elige el propio gestor. */
export interface NuevoGestor {
  nombre: string;
  /** A este correo llega el enlace para elegir la clave; después sirve para ingresar. */
  correo: string;
  rol: RolGestor;
}

/** Una cuenta como la ve el superadministrador. */
export interface Gestor extends Usuario {
  /** `invitado`: tiene el enlace pero aún no elige su clave y no puede ingresar. `activo`: ya ingresa. `desactivada`: el superadministrador le quitó el acceso (no entra ni recupera la clave). */
  estado: "invitado" | "activo" | "desactivada";
  /** Hasta cuándo sirve el enlace enviado (ISO 8601). null si la cuenta ya está activa. */
  invitacion_vence: string | null;
}

/** El superadministrador le cambia el rol a un gestor (PATCH /usuarios/:id). */
export interface CambioRolGestor {
  rol: RolGestor;
}

/** Lo que muestra la página del enlace antes de pedir la clave. */
export interface Invitacion {
  nombre: string;
  correo: string;
  rol: RolGestor;
  vence: string;
}

/**
 * El gestor elige su clave con el token del enlace del correo (`<web>/#/invitacion/<token>`). El token vence a las
 * 48 horas y sirve una sola vez. La clave sigue las reglas de `CambioClave`.
 */
export interface AceptacionInvitacion {
  token: string;
  nueva: string;
}

/** Vista pública: solo agregados por zona, sin inmuebles ni hogares. Las cifras salen protegidas (protegerResumenZona). */
export interface ResumenZonaPublico {
  id_zona: string;
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
  localidad: string;
  barrios: string[];
  /** Inmuebles en cada nivel. null: entre 1 y 4, que no se publica (podría señalar una vivienda). */
  inmuebles_por_nivel: Record<NivelRiesgo, number | null>;
  /** Personas que viven en los inmuebles de la zona, redondeadas a la decena (al menos 10 si hay alguna). */
  personas_expuestas: number;
  alerta_activa: boolean;
}

/** Menos de esto no se publica: «2 en riesgo crítico» en una zona pequeña puede señalar una casa (Ley 1581). */
export const MINIMO_PUBLICABLE = 5;

/**
 * Las cifras de una zona como se publican: los conteos de 1 a 4 se ocultan (null) y las personas se redondean a la
 * decena. Es la práctica de la estadística pública para que un agregado no deje reconocer a nadie. La aplica la API
 * antes de responder, así la cifra exacta no llega al navegador; el modo de ejemplo la aplica igual.
 */
export function protegerResumenZona(z: Omit<ResumenZonaPublico, "inmuebles_por_nivel"> & { inmuebles_por_nivel: Record<NivelRiesgo, number> }): ResumenZonaPublico {
  const ocultar = (n: number) => (n > 0 && n < MINIMO_PUBLICABLE ? null : n);
  const niveles = z.inmuebles_por_nivel;
  return {
    ...z,
    inmuebles_por_nivel: { bajo: ocultar(niveles.bajo), medio: ocultar(niveles.medio), alto: ocultar(niveles.alto), critico: ocultar(niveles.critico) },
    personas_expuestas: z.personas_expuestas > 0 ? Math.max(10, Math.round(z.personas_expuestas / 10) * 10) : 0,
  };
}

export interface AlertaLluvia {
  id_alerta: string;
  id_zona: string;
  id_estacion: string;
  fecha_hora: string;
  lluvia_mm_h: number;
  umbral_mm_h: number;
  /** Simulacro: lluvia inventada en una zona, ahora, para practicar el aviso (la crea planeación). */
  simulada?: boolean;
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
  /** De dónde salió: escrito por un funcionario, creado por una alerta de lluvia o aclaración de un aviso ya enviado. */
  origen?: "manual" | "alerta_lluvia" | "aclaracion";
  id_alerta?: string | null;
  /** Quién lo aprobó y cuándo (null mientras es borrador). */
  aprobada_por?: string | null;
  fecha_aprobacion?: string | null;
  /** Quién redactó el texto: la IA local (QVAC) o la plantilla. */
  fuente_texto?: "qvac" | "plantilla";
  /**
   * Borrador de una alerta de lluvia reciente: si nadie lo aprueba ni lo descarta antes de esta hora (ISO), sale solo a
   * toda la zona. null = espera a una persona (avisos a mano, a hogares, o alertas de lluvia viejas).
   */
  sale_solo?: string | null;
  /** true si salió solo porque nadie lo revisó a tiempo. */
  sin_revision?: boolean;
  /** En una aclaración: el aviso que aclara. */
  aclara?: string | null;
  /** En un aviso enviado: la aclaración que lo levantó, si la hubo. */
  aclarado_por?: string | null;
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
/** Nombre del asistente del chat: lo usan la web (cabecera, saludo, botón) y la API (cómo se presenta con QVAC). */
export const NOMBRE_ASISTENTE = "Tino";

export interface RespuestaAsistente {
  texto: string;
  fuente: "qvac" | "plantilla";
  herramientas: { nombre: string; resumen: string }[];
  acciones: { etiqueta: string; ruta: string }[];
}

/**
 * GET /ia/estado (issue #41): qué modelo responde y qué tan rápido, para mostrar en la demo que la inferencia es de
 * QVAC. Datos de la última respuesta del modelo; nunca el token ni el texto de la conversación.
 */
export interface EstadoIA {
  modelo: string; // "qwen4-mtp"
  servidor: string; // "QVAC (llama.cpp)"
  /**
   * Dónde corre el servidor de QVAC, según su dirección: en el mismo equipo de la API, en la red local o remoto (por
   * API, como el que presta la organización del reto). null sin servidor configurado.
   */
  ubicacion: "local" | "red" | "remoto" | null;
  disponible: boolean;
  ultima: {
    fecha: string;
    ms_total: number;
    tokens_entrada: number;
    tokens_salida: number;
    tokens_por_segundo: number;
  } | null;
}

export interface Visita {
  id_visita: string;
  id_inmueble: string;
  funcionario: string;
  fecha: string;
  estado_estructural: "Bueno" | "Regular" | "Malo" | null;
  observaciones: string;
}

/**
 * Visita en la agenda de un funcionario de campo: qué inmueble y qué día. Se cumple sola cuando ese funcionario registra
 * una visita a ese inmueble (`id_visita`); si no se hizo, se puede quitar.
 */
export interface VisitaProgramada {
  id_programada: string;
  id_inmueble: string;
  /** Nombre del funcionario que la hará. */
  funcionario: string;
  /** Día, AAAA-MM-DD (hora de Colombia). */
  fecha: string;
  programada_por: string;
  /** Cuándo se programó (ISO). */
  creada: string;
  /** La visita que la cumplió; null mientras esté pendiente. */
  id_visita: string | null;
}

/** Funcionario de campo al que se le puede agendar una visita (cuenta activa con clave elegida). */
export interface FuncionarioCampo {
  id_usuario: string;
  nombre: string;
  foto_url: string | null;
}

/** Cuerpo de POST /visitas/agenda. El funcionario de campo programa para sí; planeación indica para quién. */
export interface NuevaVisitaProgramada {
  id_inmueble: string;
  fecha: string;
  funcionario?: string;
}

export interface EntradaAuditoria {
  fecha: string;
  usuario: string;
  accion: "carga" | "uso_carga" | "cambio_pesos" | "plan_guardado" | "plan_aprobado" | "notificacion" | "visita" | "cuenta";
  detalle: string;
}
