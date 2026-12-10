import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata, createParamDecorator } from "@nestjs/common";
import type { Request } from "express";
import { PREFIJO_API, RUTAS, type Rol, type Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { SesionService } from "./sesion.service.js";
import type { PeticionConUsuario } from "./sesion.tipos.js";

const PUBLICA = "cauce:publica";
/** Marca una ruta que no está en el contrato como abierta sin sesión (por ejemplo, el estado de la API). */
export const Publica = () => SetMetadata(PUBLICA, true);

/** El usuario de la sesión, en un parámetro del controlador. Solo existe en rutas que piden sesión. */
export const UsuarioActual = createParamDecorator((_dato: unknown, contexto: ExecutionContext): Usuario => {
  const usuario = contexto.switchToHttp().getRequest<PeticionConUsuario>().usuario;
  if (!usuario) throw new ErrorApi(401, "Hay que iniciar sesión");
  return usuario;
});

const FUNCIONARIOS: Rol[] = ["planeacion", "campo", "admin_datos", "superadmin"];

/** Roles de cada ruta, tomados del contrato: "GET /cargas/:id" → roles. Una sola tabla para front y back. */
const ROLES_POR_RUTA = new Map<string, readonly Rol[]>(Object.values(RUTAS).map((r) => [`${r.metodo} ${r.ruta}`, r.roles]));

/**
 * Guardia de todas las rutas. Los roles salen del contrato (`RUTAS`): si una ruta admite "publico" pasa sin sesión;
 * si no, pide un token válido de un rol permitido. Una ruta que no está en el contrato queda solo para funcionarios,
 * salvo que se marque con @Publica(): lo que no se declara no queda abierto por descuido.
 */
@Injectable()
export class SesionGuard implements CanActivate {
  constructor(@Inject(SesionService) private readonly sesion: SesionService) {}

  canActivate(contexto: ExecutionContext): boolean {
    const peticion = contexto.switchToHttp().getRequest<PeticionConUsuario>();
    const publica = Reflect.getMetadata(PUBLICA, contexto.getHandler()) === true || Reflect.getMetadata(PUBLICA, contexto.getClass()) === true;
    const roles = publica ? (["publico"] as const) : (ROLES_POR_RUTA.get(claveDe(peticion)) ?? FUNCIONARIOS);

    const cabecera = peticion.headers.authorization ?? "";
    const token = /^Bearer\s+(.+)$/i.exec(cabecera)?.[1];
    const usuario = token ? this.sesion.usuarioDe(token) : null;
    if (usuario) peticion.usuario = usuario;

    if (roles.includes("publico")) return true;
    if (!token) throw new ErrorApi(401, "Hay que iniciar sesión");
    if (!usuario) throw new ErrorApi(401, "La sesión venció o no es válida: vuelve a ingresar");
    if (!roles.includes(usuario.rol)) throw new ErrorApi(403, "Tu rol no tiene permiso para esto");
    return true;
  }
}

/** "GET /cargas/:id": el método y la ruta tal como está declarada, sin el prefijo de la API. */
function claveDe(peticion: Request): string {
  const declarada: string = (peticion.route as { path?: string } | undefined)?.path ?? peticion.path;
  const ruta = declarada.startsWith(PREFIJO_API) ? declarada.slice(PREFIJO_API.length) : declarada;
  return `${peticion.method} ${ruta.replace(/\/+$/, "") || "/"}`;
}
