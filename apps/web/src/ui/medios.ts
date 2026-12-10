// Consultas de medios como estado de React: la vista cambia cuando la pantalla cruza el corte (p. ej. al girar el celular).

import { useEffect, useState } from "react";

/** El mismo corte que usa el CSS para el celular (app.css: max-width 900px). */
export const CONSULTA_CELULAR = "(max-width: 900px)";

export function useMedio(consulta: string): boolean {
  const [coincide, setCoincide] = useState(() => matchMedia(consulta).matches);
  useEffect(() => {
    const m = matchMedia(consulta);
    const cambio = () => setCoincide(m.matches);
    cambio();
    m.addEventListener("change", cambio);
    return () => m.removeEventListener("change", cambio);
  }, [consulta]);
  return coincide;
}

export const useCelular = () => useMedio(CONSULTA_CELULAR);
