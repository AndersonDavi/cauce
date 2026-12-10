// Cuentas de gestores (solo con la API). El superadministrador las crea con nombre, correo y rol; a ese correo llega un
// enlace `#/invitacion/<token>` para que el gestor elija su clave. Ver RUTAS en el contrato: /usuarios y /auth/invitacion.

import { PREFIJO_API, type Gestor, type Invitacion, type NuevoGestor, type RolGestor, type Sesion } from "@cauce/contrato";

/** Error de la API con su estado HTTP, para ubicar el mensaje en el campo que toca (409 = el correo ya tiene cuenta). */
export class ErrorGestores extends Error {
  constructor(
    message: string,
    readonly estado: number,
  ) {
    super(message);
  }
}

async function pedir<T>(metodo: "GET" | "POST" | "PATCH", ruta: string, cuerpo?: unknown): Promise<T> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(`${PREFIJO_API}${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: string } | null;
    const porDefecto = r.status === 429 ? "Demasiados intentos: espera un momento y vuelve a intentar." : `${r.status} en ${ruta}`;
    throw new ErrorGestores(e?.error ?? porDefecto, r.status);
  }
  return (await r.json()) as T;
}

/** Cuentas de gestores: primero las que esperan su clave, luego las activas y al final las que no tienen acceso. */
export async function listarGestores(): Promise<Gestor[]> {
  const lista = await pedir<Gestor[]>("GET", "/usuarios");
  const orden = { invitado: 0, activo: 1, desactivada: 2 } as const;
  return [...lista].sort((a, b) => orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre, "es"));
}

export const invitarGestor = (g: NuevoGestor) => pedir<Gestor>("POST", "/usuarios", { ...g, nombre: g.nombre.trim(), correo: g.correo.trim().toLowerCase() });

export const reenviarInvitacion = (id_usuario: string) => pedir<Gestor>("POST", `/usuarios/${encodeURIComponent(id_usuario)}/invitacion`);

/** Cambia el rol de un gestor (vale desde su siguiente llamada) y le quita o le devuelve el acceso (#74). */
export const cambiarRolGestor = (id_usuario: string, rol: RolGestor) => pedir<Gestor>("PATCH", `/usuarios/${encodeURIComponent(id_usuario)}`, { rol });
export const desactivarGestor = (id_usuario: string) => pedir<Gestor>("POST", `/usuarios/${encodeURIComponent(id_usuario)}/desactivar`);
export const reactivarGestor = (id_usuario: string) => pedir<Gestor>("POST", `/usuarios/${encodeURIComponent(id_usuario)}/reactivar`);

/** De quién es el enlace (nombre, correo, rol y vencimiento), para mostrarlo antes de pedir la clave. */
export const consultarInvitacion = (token: string) => pedir<Invitacion>("POST", "/auth/invitacion", { token });

/** El gestor elige su clave: la cuenta queda activa y la sesión abierta, como en el ingreso. */
export async function aceptarInvitacion(token: string, nueva: string): Promise<{ usuario: string; rol: Sesion["usuario"]["rol"] }> {
  const s = await pedir<Sesion>("POST", "/auth/invitacion/aceptar", { token, nueva });
  localStorage.setItem("cauce.token", s.token);
  return { usuario: s.usuario.correo, rol: s.usuario.rol };
}

/** Token del enlace del correo, si la dirección es `#/invitacion/<token>`. */
export function tokenDeInvitacion(hash = location.hash): string | null {
  const m = /^#\/?invitacion\/([^/?#]+)/.exec(hash);
  return m ? decodeURIComponent(m[1]!) : null;
}
