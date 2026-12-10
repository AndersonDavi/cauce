// Rutas por hash (#/territorio, #/publico, #/sistema): sin servidor ni librería de rutas.

import { useCallback, useEffect, useState } from "react";

export type Ruta = "territorio" | "publico" | "cargas" | "avisos" | "visitas" | "sistema" | "perfil";

const RUTAS: Ruta[] = ["territorio", "publico", "cargas", "avisos", "visitas", "sistema", "perfil"];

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
