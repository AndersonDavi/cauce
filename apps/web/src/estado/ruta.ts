// Rutas por hash (#/territorio, #/publico, #/sistema): sin servidor ni librería de rutas.

import { useCallback, useEffect, useState } from "react";

export type Ruta = "territorio" | "publico" | "cargas" | "avisos" | "visitas" | "gestores" | "sistema" | "perfil";

// El design system es una herramienta de desarrollo: solo existe con `vite dev`. En un build, #/sistema cae a la vista normal.
const RUTAS: Ruta[] = ["territorio", "publico", "cargas", "avisos", "visitas", "gestores", ...(import.meta.env.DEV ? (["sistema"] as const) : []), "perfil"];

function leer(): Ruta {
  // Lo que va después de «?» son opciones de la vista (#/publico?bienvenida), no parte de la ruta.
  const r = location.hash.replace(/^#\/?/, "").split("?")[0] as Ruta;
  return RUTAS.includes(r) ? r : "territorio";
}

export function useRuta(): [Ruta, (r: Ruta) => void] {
  const [ruta, setRuta] = useState<Ruta>(leer);
  useEffect(() => {
    const cambio = () => setRuta(leer());
    addEventListener("hashchange", cambio);
    return () => removeEventListener("hashchange", cambio);
  }, []);
  // La ruta cambia en el mismo render que lo que se haga después (no espera al evento hashchange).
  const ir = useCallback((r: Ruta) => {
    setRuta(r);
    location.hash = `/${r}`;
  }, []);
  return [ruta, ir];
}
