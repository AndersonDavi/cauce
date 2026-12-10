// La agenda de visitas en el mapa de Territorio: dónde están las visitas agendadas y la ruta de hoy.
// El funcionario de campo ve la suya; planeación, la de todos. La ruta de hoy (con las atrasadas) va en un orden
// práctico: empieza por la más urgente y sigue siempre a la más cercana. "Abrir en Google Maps" la arma con paradas.

import { useEffect, useMemo, useState } from "react";
import type { InmuebleMapa, VisitaProgramada } from "@cauce/contrato";
import { hoyLocal, listarAgenda } from "../api/visitas";

export interface PuntoAgenda {
  id_inmueble: string;
  lat: number;
  lon: number;
  /** Puesto en la ruta de hoy (1, 2, 3…); null si es de otro día. */
  orden: number | null;
  atrasada: boolean;
  funcionario: string;
  /** Día de la ruta en que va (AAAA-MM-DD). Las atrasadas van en la de hoy. */
  dia: string;
}

/** Título de la ruta de un día: "Ruta de hoy", "Ruta de mañana" o "Ruta del domingo 13 de dic.". */
export function tituloRuta(dia: string): string {
  if (dia === hoyLocal()) return "Ruta de hoy";
  if (dia === hoyLocal(1)) return "Ruta de mañana";
  const f = new Date(`${dia}T12:00:00`);
  return `Ruta del ${f.toLocaleDateString("es-CO", { weekday: "long" })} ${f.getDate()} de ${f.toLocaleDateString("es-CO", { month: "short" })}`;
}

/** Google Maps abre hasta 9 paradas más el destino desde el celular. */
export const MAXIMO_PARADAS = 10;

const distancia = (a: PuntoAgenda, b: PuntoAgenda) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

/** Orden de la ruta: la primera es la más urgente (la de mejor puesto en el plan), luego siempre la más cercana. */
export function ordenarRuta(puntos: PuntoAgenda[], puesto: (id: string) => number): PuntoAgenda[] {
  if (!puntos.length) return [];
  const quedan = [...puntos].sort((a, b) => puesto(a.id_inmueble) - puesto(b.id_inmueble));
  const ruta = [quedan.shift()!];
  while (quedan.length) {
    const ultimo = ruta[ruta.length - 1]!;
    let mejor = 0;
    for (let i = 1; i < quedan.length; i++) if (distancia(ultimo, quedan[i]!) < distancia(ultimo, quedan[mejor]!)) mejor = i;
    ruta.push(quedan.splice(mejor, 1)[0]!);
  }
  return ruta.map((p, i) => ({ ...p, orden: i + 1 }));
}

/** Enlace de Google Maps desde donde esté el celular, pasando por las visitas en orden. */
export function enlaceRuta(ruta: PuntoAgenda[]): string {
  const paradas = ruta.slice(0, MAXIMO_PARADAS);
  const destino = paradas[paradas.length - 1]!;
  const intermedias = paradas.slice(0, -1).map((p) => `${p.lat},${p.lon}`).join("|");
  return `https://www.google.com/maps/dir/?api=1&destination=${destino.lat},${destino.lon}${intermedias ? `&waypoints=${encodeURIComponent(intermedias)}` : ""}&travelmode=driving`;
}

/**
 * Visitas pendientes de la agenda con su lugar, los días que tienen visitas y la ruta del día elegido, ya ordenada. Sin
 * día elegido (o si ese día ya no tiene visitas) es el primero con visitas: hoy, o el próximo si hoy no hay. Se vuelve
 * a leer al volver a la pestaña o al cambiar de pantalla.
 */
export function useAgendaMapa(activa: boolean, funcionario: string | null, inmueblePorId: Map<string, InmuebleMapa>, puesto: (id: string) => number, diaElegido: string | null) {
  const [agenda, setAgenda] = useState<VisitaProgramada[]>([]);
  useEffect(() => {
    if (!activa) return;
    const leer = () => void listarAgenda(funcionario ?? undefined).then(setAgenda, () => setAgenda([]));
    leer();
    // Al volver a la pestaña o a esta pantalla (por ejemplo, después de agendar en Visitas).
    addEventListener("focus", leer);
    addEventListener("hashchange", leer);
    return () => {
      removeEventListener("focus", leer);
      removeEventListener("hashchange", leer);
    };
  }, [activa, funcionario]);
  return useMemo(() => {
    const hoy = hoyLocal();
    const puntos: PuntoAgenda[] = [];
    for (const p of agenda) {
      const inm = inmueblePorId.get(p.id_inmueble);
      if (p.id_visita || !inm) continue;
      puntos.push({ id_inmueble: p.id_inmueble, lat: inm.latitud, lon: inm.longitud, orden: null, atrasada: p.fecha < hoy, funcionario: p.funcionario, dia: p.fecha < hoy ? hoy : p.fecha });
    }
    const dias = [...new Set(puntos.map((p) => p.dia))].sort();
    const dia = diaElegido && dias.includes(diaElegido) ? diaElegido : (dias[0] ?? null);
    const ruta = ordenarRuta(puntos.filter((p) => p.dia === dia), puesto);
    const otros = puntos.filter((p) => p.dia !== dia);
    return { dias, dia, ruta, otros, todos: [...ruta, ...otros] };
  }, [agenda, inmueblePorId, puesto, diaElegido]);
}
