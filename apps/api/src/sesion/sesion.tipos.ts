import type { Request } from "express";
import type { Usuario } from "@cauce/contrato";

/** Petición a la que el guardia ya le puso el usuario de la sesión (si traía un token válido). */
export type PeticionConUsuario = Request & { usuario?: Usuario };

/** Una cuenta: los datos del contrato, el nombre con el que ingresa y la huella de su clave (nunca la clave). */
export type Cuenta = Usuario & { usuario: string; huella: Buffer };

/** Foto de perfil subida, ya en memoria. */
export interface Foto {
  contenido: Buffer;
}

/** Lo que entrega multer de la foto subida. */
export interface FotoMultipart {
  buffer: Buffer;
}
