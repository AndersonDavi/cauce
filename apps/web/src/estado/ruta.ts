// Rutas por hash (#/territorio, #/publico, #/sistema): sin servidor ni librería de rutas.

import { useCallback, useEffect, useState } from "react";

export type Ruta = "territorio" | "publico" | "cargas" | "avisos" | "visitas" | "gestores" | "sistema" | "perfil";

// El design system es una herramienta de desarrollo: solo existe con `vite dev`. En un build, #/sistema cae a la vista normal.
const RUTAS: Ruta[] = ["territorio", "publico", "cargas", "avisos", "visitas", "gestores", ...(import.meta.env.DEV ? (["sistema"] as const) : []), "perfil"];

function leer(): Ruta {
  const r = location.hash.replace(/^#\/?/, "") as Ruta;
  return RUTAS.includes(r) ? r : "territorio";
}

export function useRuta(): [Ruta, (r: Ruta) => void] {
  const [ruta, setRuta] = useState<Ruta>(leer);
  useEffect(() => {
    const cambio = () => setRuta(leer());
    addEventListener("hashchange", cambio);
    return () => removeEventListener("hashchange", cambio);
  }, []);
  const ir = useCallback((r: Ruta) => {
    location.hash = `/${r}`;
  }, []);
  return [ruta, ir];
}
