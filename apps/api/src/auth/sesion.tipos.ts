import type { Request } from "express";
import type { Usuario } from "@cauce/contrato";

/** Petición a la que el guardia ya le puso el usuario de la sesión (si traía un token válido). */
export type PeticionConUsuario = Request & { usuario?: Usuario };

/** Huella de una clave o de un código: scrypt con una sal aleatoria propia. Nunca el secreto en claro. */
export interface Huella {
  sal: Buffer;
  valor: Buffer;
}

/**
 * Una cuenta: los datos del contrato, el nombre con el que ingresa y la huella de su clave. La clave es null mientras
 * el gestor invitado no la elija: con esa cuenta todavía no se puede ingresar.
 */
export type Cuenta = Usuario & {
  usuario: string;
  clave: Huella | null;
  /** El superadministrador le quitó el acceso: no ingresa, no recupera la clave y sus sesiones no valen. */
  desactivada?: boolean;
  /** Secreto de la app de autenticación (base32), una vez configurada la verificación en dos pasos. Vive en memoria. */
  totp?: string;
  /** Último paso de 30 s con que entró: el mismo código no sirve dos veces. */
  ultimoPasoTotp?: number;
  /** Generación de sus sesiones: va en el token y sube al quitar el acceso, así las sesiones de antes no vuelven a valer. */
  generacion?: number;
};

/** El enlace enviado a una cuenta invitada. Se guarda por la huella del token, nunca el token. */
export interface InvitacionPendiente {
  id_usuario: string;
  /** Cuándo se envió (ms): no se manda otro antes de un minuto. */
  enviada: number;
  /** Cuándo vence (ms). */
  vence: number;
}

/** Un código pedido para recuperar la clave de una cuenta. */
export interface CodigoRecuperacion {
  codigo: Huella;
  /** Cuándo se pidió (ms): no se manda otro antes de un minuto. */
  pedido: number;
  /** Cuándo vence (ms). */
  vence: number;
  /** Intentos fallidos con este código. */
  intentos: number;
}

/** Foto de perfil subida, ya en memoria. */
export interface Foto {
  contenido: Buffer;
}

/** Lo que entrega multer de la foto subida. */
export interface FotoMultipart {
  buffer: Buffer;
}

/** Un desafío de verificación en dos pasos pendiente, guardado por la huella de su token. */
export interface DesafioPendiente {
  id_usuario: string;
  tipo: "configurar" | "verificar";
  /** Con "configurar": el secreto nuevo, que se guarda en la cuenta solo cuando la persona comprueba un código. */
  secreto?: string;
  vence: number;
  intentos: number;
}
