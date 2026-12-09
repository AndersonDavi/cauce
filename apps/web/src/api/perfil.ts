// Perfil del usuario: nombre, correo, foto y contraseña. En real va a /auth/yo (ver RUTAS en el contrato); en mock el
// navegador hace de servidor y lo guarda en localStorage. DESECHABLE el mock: la cuenta real la maneja el back.

import { PREFIJO_API, type CambioClave, type CambiosPerfil, type Usuario } from "@cauce/contrato";
import { MODO } from "./cliente";

const CLAVE_PERFIL = "cauce.perfil";
const CLAVE_HUELLA = "cauce.perfil.clave";

/** "maria.perez" → "Maria Perez". */
const nombreDesde = (usuario: string) =>
  usuario
    .split(/[._\s-]+/)
    .filter(Boolean)
    .map((p) => p[0]!.toUpperCase() + p.slice(1))
    .join(" ");

/** Perfil de prueba a partir de lo que se escribió en el ingreso (correo de un dominio ficticio). */
function perfilInicial(usuario: string, rol: Usuario["rol"]): Usuario {
  const alias = usuario.trim().toLowerCase().replace(/@.*/, "") || "usuario.prueba";
  return {
    id_usuario: `u-${alias}`,
    nombre: usuario.trim() ? nombreDesde(alias) : "Usuario de prueba",
    correo: usuario.includes("@") ? usuario.trim().toLowerCase() : `${alias}@ejemplo.gov.co`,
    foto_url: null,
    rol,
  };
}

async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(`${PREFIJO_API}${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cuerpo !== undefined && !(cuerpo instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    },
    body: cuerpo === undefined ? undefined : cuerpo instanceof FormData ? cuerpo : JSON.stringify(cuerpo),
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(e?.error ?? `${r.status} en ${ruta}`);
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}

const leerMock = (): Usuario | null => JSON.parse(localStorage.getItem(CLAVE_PERFIL) ?? "null") as Usuario | null;
const guardarMock = (u: Usuario) => {
  localStorage.setItem(CLAVE_PERFIL, JSON.stringify(u));
  return u;
};

/** El perfil de quien inició sesión. En mock se crea con lo escrito en el ingreso la primera vez. */
export async function cargarPerfil(usuario: string, rol: Usuario["rol"]): Promise<Usuario> {
  if (MODO === "real") return pedir<Usuario>("GET", "/auth/yo");
  const previo = leerMock();
  if (previo && (!usuario || previo.id_usuario === perfilInicial(usuario, rol).id_usuario)) return guardarMock({ ...previo, rol });
  localStorage.removeItem(CLAVE_HUELLA);
  return guardarMock(perfilInicial(usuario, rol));
}

// ---------- Validación (la misma que hará el servidor) ----------

export type ErroresPerfil = Partial<Record<"nombre" | "correo", string>>;
export type ErroresClave = Partial<Record<"actual" | "nueva" | "confirmacion", string>>;

export function validarPerfil(p: { nombre: string; correo: string }): ErroresPerfil {
  const e: ErroresPerfil = {};
  if (p.nombre.trim().length < 3) e.nombre = "Escribe tu nombre (mínimo 3 letras).";
  if (!p.correo.trim()) e.correo = "Escribe tu correo.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p.correo.trim())) e.correo = "Ese correo no es válido (ej.: nombre@entidad.gov.co).";
  return e;
}

export function validarClave(c: { actual: string; nueva: string; confirmacion: string }, pideActual: boolean): ErroresClave {
  const e: ErroresClave = {};
  if (pideActual && !c.actual) e.actual = "Escribe tu contraseña actual.";
  if (c.nueva.length < 8) e.nueva = "Mínimo 8 caracteres.";
  else if (!/[a-zA-Z]/.test(c.nueva) || !/\d/.test(c.nueva)) e.nueva = "Combina letras y números.";
  else if (pideActual && c.nueva === c.actual) e.nueva = "Debe ser distinta de la actual.";
  if (!e.nueva && c.confirmacion !== c.nueva) e.confirmacion = "No coincide con la nueva contraseña.";
  return e;
}

/** En mock la cuenta de prueba entra sin contraseña hasta que se fija una; en real siempre se pide la actual. */
export const pideClaveActual = () => MODO === "real" || !!localStorage.getItem(CLAVE_HUELLA);

// ---------- Cambios ----------

export async function actualizarPerfil(cambios: CambiosPerfil): Promise<Usuario> {
  const limpio = { nombre: cambios.nombre?.trim(), correo: cambios.correo?.trim().toLowerCase() };
  if (MODO === "real") return pedir<Usuario>("PATCH", "/auth/yo", limpio);
  const actual = leerMock();
  if (!actual) throw new Error("No hay sesión.");
  return guardarMock({ ...actual, ...limpio } as Usuario);
}

/** Recorta la foto en cuadrado y la reduce a 384 px (JPEG): pesa poco y sirve para cualquier tamaño de avatar. */
async function fotoCuadrada(archivo: File): Promise<Blob> {
  const img = await createImageBitmap(archivo);
  const lado = Math.min(img.width, img.height);
  const tam = Math.min(384, lado);
  const lienzo = Object.assign(document.createElement("canvas"), { width: tam, height: tam });
  lienzo.getContext("2d")!.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, tam, tam);
  img.close();
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo leer la imagen."))), "image/jpeg", 0.86));
}

export const TIPOS_FOTO = ".jpg,.jpeg,.png,.webp";

export async function subirFoto(archivo: File): Promise<Usuario> {
  if (!/\.(jpe?g|png|webp)$/i.test(archivo.name)) throw new Error("La foto debe ser JPG, PNG o WebP.");
  const foto = await fotoCuadrada(archivo);
  if (MODO === "real") {
    const cuerpo = new FormData();
    cuerpo.append("foto", foto, "foto.jpg");
    return pedir<Usuario>("PUT", "/auth/yo/foto", cuerpo);
  }
  const url = await new Promise<string>((ok) => {
    const lector = new FileReader();
    lector.onload = () => ok(lector.result as string);
    lector.readAsDataURL(foto);
  });
  return guardarMock({ ...leerMock()!, foto_url: url });
}

export async function quitarFoto(): Promise<Usuario> {
  if (MODO === "real") return pedir<Usuario>("DELETE", "/auth/yo/foto");
  return guardarMock({ ...leerMock()!, foto_url: null });
}

/** Huella SHA-256: en mock no se guarda la contraseña, solo su huella (y solo en este navegador). */
async function huella(texto: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cauce:${texto}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function cambiarClave(cambio: CambioClave): Promise<void> {
  if (MODO === "real") return pedir<void>("POST", "/auth/yo/clave", cambio);
  const guardada = localStorage.getItem(CLAVE_HUELLA);
  if (guardada && guardada !== (await huella(cambio.actual))) throw new Error("La contraseña actual no es correcta.");
  localStorage.setItem(CLAVE_HUELLA, await huella(cambio.nueva));
}

/** Solo mock: si la cuenta ya tiene contraseña, el ingreso la exige (la de prueba entra vacía hasta fijarla). */
export async function verificarClaveMock(usuario: string, clave: string): Promise<boolean> {
  const guardada = localStorage.getItem(CLAVE_HUELLA);
  const previo = leerMock();
  if (MODO === "real" || !guardada || !previo) return true;
  const alias = usuario.trim().toLowerCase().replace(/@.*/, "") || "usuario.prueba";
  if (previo.id_usuario !== `u-${alias}`) return true;
  return guardada === (await huella(clave));
}
