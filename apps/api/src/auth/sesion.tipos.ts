import type { Request } from "express";
import type { Usuario } from "@cauce/contrato";

/** Petición a la que el guardia ya le puso el usuario de la sesión (si traía un token válido). */
export type PeticionConUsuario = Request & { usuario?: Usuario };

/** Huella de una clave o de un código: scrypt con una sal aleatoria propia. Nunca el secreto en claro. */
export interface Huella {
  sal: Buffer;
  valor: Buffer;
}

/** Una cuenta: los datos del contrato, el nombre con el que ingresa y la huella de su clave. */
export type Cuenta = Usuario & { usuario: string; clave: Huella };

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
