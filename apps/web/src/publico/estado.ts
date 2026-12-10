// Estado de la consulta pública que comparten el panel, el mapa y la bienvenida. Vive solo en esta pestaña del
// navegador: no se guarda ni se manda a la API.
// - El punto de «¿vivo en una zona de riesgo?»: lo pone el buscador (dirección, barrio o GPS) o un toque en el mapa.
// - La pestaña del panel: «Mi casa» o «Zonas de riesgo». La bienvenida y el mapa la cambian.

import { useSyncExternalStore } from "react";
import type { Lugar } from "./ubicar";

/** Un valor con oyentes: lo leen varios componentes que no son padre e hijo. */
function almacen<T>(inicial: T) {
  let actual = inicial;
  const oyentes = new Set<() => void>();
  const poner = (v: T) => {
    actual = v;
    for (const o of oyentes) o();
  };
  const usar = () =>
    useSyncExternalStore(
      (o) => {
        oyentes.add(o);
        return () => oyentes.delete(o);
      },
      () => actual,
    );
  return [poner, usar] as const;
}

export type PestanaPublica = "casa" | "zonas";

export const [ponerLugar, useLugarPublico] = almacen<Lugar | null>(null);
export const [ponerPestanaPublica, usePestanaPublica] = almacen<PestanaPublica>("casa");
