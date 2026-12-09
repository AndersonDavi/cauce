import type { Request } from "express";
import type { Usuario } from "@cauce/contrato";

/** Petición a la que el guardia ya le puso el usuario de la sesión (si traía un token válido). */
export type PeticionConUsuario = Request & { usuario?: Usuario };

/** Usuario de prueba: los datos del contrato más el nombre con el que ingresa. */
export type UsuarioDemo = Usuario & { usuario: string };
