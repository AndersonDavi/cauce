// El punto de «¿vivo en una zona de riesgo?»: lo pone el buscador del panel (dirección, barrio o GPS) o un toque en el
// mapa, y lo leen los dos. Vive solo en esta pestaña del navegador: no se guarda ni se manda a la API.

import { useSyncExternalStore } from "react";
import type { Lugar } from "./ubicar";

let actual: Lugar | null = null;
const oyentes = new Set<() => void>();

export function ponerLugar(l: Lugar | null) {
  actual = l;
  for (const o of oyentes) o();
}

export function useLugarPublico(): Lugar | null {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => actual,
  );
}
