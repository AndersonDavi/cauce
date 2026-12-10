// Visitas de campo. Con la API: GET y POST /visitas (registra el funcionario de campo; planeación consulta). Con los
// datos de ejemplo el navegador hace de servidor y las guarda en localStorage.
//
// En terreno la señal se cae: si al guardar no hay conexión, la visita queda en el celular (cola) y se envía sola cuando
// vuelve. Solo se encola un fallo de red; un error de la API (datos inválidos, sin permiso) se muestra y no se guarda.

import { PREFIJO_API, type FuncionarioCampo, type NuevaVisitaProgramada, type Visita, type VisitaProgramada } from "@cauce/contrato";
import { MODO } from "./cliente";

export type NuevaVisita = Pick<Visita, "id_inmueble" | "estado_estructural" | "observaciones">;

/** Visita que aún no llega al servidor (se guardó sin conexión). */
export interface VisitaPendiente extends NuevaVisita {
  id_local: string;
  fecha: string;
  funcionario: string;
}

export const MAXIMO_OBSERVACIONES = 2000;

const CLAVE_MOCK = "cauce.visitas";
const CLAVE_COLA = "cauce.visitas.pendientes";

const leer = <T>(clave: string): T[] => JSON.parse(localStorage.getItem(clave) ?? "[]") as T[];
const escribir = (clave: string, v: unknown[]) => localStorage.setItem(clave, JSON.stringify(v));

async function pedir<T>(metodo: "GET" | "POST" | "DELETE", ruta: string, cuerpo?: unknown): Promise<T> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(`${PREFIJO_API}${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new ErrorApiVisitas(e?.error ?? `${r.status} en ${ruta}`);
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}

/** Error que devolvió la API (no de red): no se reintenta. */
class ErrorApiVisitas extends Error {}

/** Visitas registradas, la más reciente primero. Con `funcionario`, solo las suyas. */
export async function listarVisitas(funcionario?: string): Promise<Visita[]> {
  const todas =
    MODO === "real"
      ? await pedir<Visita[]>("GET", `/visitas${funcionario ? `?funcionario=${encodeURIComponent(funcionario)}` : ""}`)
      : leer<Visita>(CLAVE_MOCK).filter((v) => !funcionario || v.funcionario.toLowerCase() === funcionario.toLowerCase());
  return [...todas].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

async function enviar(v: NuevaVisita, funcionario: string): Promise<Visita> {
  if (MODO === "real") return pedir<Visita>("POST", "/visitas", v);
  const guardadas = leer<Visita>(CLAVE_MOCK);
  const visita: Visita = { ...v, id_visita: `VIS-${String(guardadas.length + 1).padStart(5, "0")}`, funcionario, fecha: new Date().toISOString() };
  escribir(CLAVE_MOCK, [...guardadas, visita]);
  return visita;
}

/**
 * Registra una visita. Sin conexión la deja en la cola del celular y devuelve `{ pendiente }`; con conexión devuelve la
 * visita guardada. Un error de la API se lanza tal cual.
 */
export async function registrarVisita(v: NuevaVisita, funcionario: string): Promise<{ visita: Visita } | { pendiente: VisitaPendiente }> {
  const sinRed = () => {
    const pendiente: VisitaPendiente = { ...v, id_local: `local-${Date.now()}`, fecha: new Date().toISOString(), funcionario };
    escribir(CLAVE_COLA, [...leer<VisitaPendiente>(CLAVE_COLA), pendiente]);
    return { pendiente };
  };
  if (MODO === "real" && !navigator.onLine) return sinRed();
  try {
    return { visita: await enviar(v, funcionario) };
  } catch (err) {
    if (err instanceof ErrorApiVisitas || MODO !== "real") throw err;
    return sinRed(); // fetch falló: sin red
  }
}

export const visitasPendientes = (): VisitaPendiente[] => leer<VisitaPendiente>(CLAVE_COLA);

/**
 * Envía las visitas que quedaron sin conexión, en el orden en que se hicieron. Para en el primer fallo de red; las que
 * la API rechaza salen de la cola y se devuelven para avisar.
 */
export async function enviarPendientes(): Promise<{ enviadas: number; rechazadas: { pendiente: VisitaPendiente; error: string }[] }> {
  const cola = visitasPendientes();
  let enviadas = 0;
  const rechazadas: { pendiente: VisitaPendiente; error: string }[] = [];
  const quedan: VisitaPendiente[] = [];
  for (const [i, p] of cola.entries()) {
    try {
      await enviar({ id_inmueble: p.id_inmueble, estado_estructural: p.estado_estructural, observaciones: p.observaciones }, p.funcionario);
      enviadas++;
    } catch (err) {
      if (err instanceof ErrorApiVisitas) rechazadas.push({ pendiente: p, error: err.message });
      else {
        quedan.push(...cola.slice(i));
        break;
      }
    }
  }
  escribir(CLAVE_COLA, quedan);
  return { enviadas, rechazadas };
}

/** Enlace de "Cómo llegar" para el celular: abre la app de mapas con la ruta hasta el punto. */
export const comoLlegar = (lat: number, lon: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

// ---------- Agenda ----------
// Con la API: GET, POST y DELETE /visitas/agenda. Con los datos de ejemplo, en localStorage, con las mismas reglas.

const CLAVE_AGENDA = "cauce.agenda";

/** Hoy en el reloj del celular, AAAA-MM-DD. */
export const hoyLocal = (desfaseDias = 0) => new Date(Date.now() + desfaseDias * 86_400_000).toLocaleDateString("en-CA");

/** La agenda por día; cada programada dice si ya se hizo. Con `funcionario`, solo la suya. */
export async function listarAgenda(funcionario?: string): Promise<VisitaProgramada[]> {
  if (MODO === "real") return pedir<VisitaProgramada[]>("GET", `/visitas/agenda${funcionario ? `?funcionario=${encodeURIComponent(funcionario)}` : ""}`);
  const visitas = leer<Visita>(CLAVE_MOCK);
  const usadas = new Set<string>();
  return leer<Omit<VisitaProgramada, "id_visita">>(CLAVE_AGENDA)
    .filter((p) => !funcionario || p.funcionario.toLowerCase() === funcionario.toLowerCase())
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creada.localeCompare(b.creada))
    .map((p) => {
      const hecha = visitas.find((v) => !usadas.has(v.id_visita) && v.id_inmueble === p.id_inmueble && v.funcionario.toLowerCase() === p.funcionario.toLowerCase() && v.fecha >= p.creada);
      if (hecha) usadas.add(hecha.id_visita);
      return { ...p, id_visita: hecha?.id_visita ?? null };
    });
}

/** Programa una visita. `quien` es quien tiene la sesión: en los datos de ejemplo, el funcionario si no se indica otro. */
export async function programarVisita(n: NuevaVisitaProgramada, quien: string): Promise<VisitaProgramada> {
  if (MODO === "real") return pedir<VisitaProgramada>("POST", "/visitas/agenda", n);
  const funcionario = n.funcionario ?? quien;
  if (n.fecha < hoyLocal()) throw new Error("La fecha ya pasó: programa para hoy o un día siguiente");
  if ((await listarAgenda(funcionario)).some((p) => p.id_inmueble === n.id_inmueble && !p.id_visita)) throw new Error(`${n.id_inmueble} ya está en la agenda de ${funcionario}`);
  const p = { id_programada: `AGE-${Date.now().toString(16)}`, id_inmueble: n.id_inmueble, funcionario, fecha: n.fecha, programada_por: quien, creada: new Date().toISOString() };
  escribir(CLAVE_AGENDA, [...leer(CLAVE_AGENDA), p]);
  return { ...p, id_visita: null };
}

export async function quitarProgramada(id: string): Promise<void> {
  if (MODO === "real") return pedir<void>("DELETE", `/visitas/agenda/${encodeURIComponent(id)}`);
  escribir(CLAVE_AGENDA, leer<VisitaProgramada>(CLAVE_AGENDA).filter((p) => p.id_programada !== id));
}

/** Funcionarios de campo a los que se les puede agendar. Con los datos de ejemplo, la cuenta de campo de prueba. */
export async function listarFuncionarios(): Promise<FuncionarioCampo[]> {
  if (MODO === "real") return pedir<FuncionarioCampo[]>("GET", "/visitas/funcionarios");
  return [{ id_usuario: "u-campo", nombre: "Campo (demo)", foto_url: null }];
}
