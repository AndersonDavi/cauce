// Enlaces de la ficha: el código sale de la ruta (#/ficha/<codigo>) y, en mock, el contexto sale de los datos cargados.

import { useEffect, useMemo, useState } from "react";
import { MODO } from "../api/cliente";
import type { ContextoFichaMock } from "../api/ficha";
import { useCauce } from "../estado/cauce";

const leer = (): string | null => {
  const m = /^#\/ficha\/([^/?#]+)/.exec(location.hash);
  return m ? decodeURIComponent(m[1]!) : null;
};

/** Código de la ficha si la ruta es #/ficha/<codigo>; null en cualquier otra. Esa ruta se abre sin cuenta y sin el marco de la app. */
export function useCodigoFicha(): string | null {
  const [codigo, setCodigo] = useState(leer);
  useEffect(() => {
    const cambio = () => setCodigo(leer());
    addEventListener("hashchange", cambio);
    return () => removeEventListener("hashchange", cambio);
  }, []);
  return codigo;
}

/**
 * Lo que necesita el cliente de la ficha. En real el servidor lo tiene todo y siempre está listo; en mock hay que esperar
 * a que carguen los datos y se usan los resultados y el plan vigentes en pantalla.
 */
export function useContextoFicha(): { listo: boolean; mock?: ContextoFichaMock } {
  const { datos, resultadoPorId, simulacion } = useCauce();
  const mock = useMemo<ContextoFichaMock | undefined>(
    () =>
      datos
        ? { inmuebles: datos.inmuebles, resultadoPorId, eventos: datos.eventos, planZonas: simulacion?.plan.zonas ?? [], actualizado: datos.carga.fecha }
        : undefined,
    [datos, resultadoPorId, simulacion],
  );
  // Con la API, los datos cargados sirven de respaldo mientras la API no tenga /fichas (ver api/ficha.ts).
  return MODO === "real" ? { listo: true, mock } : { listo: !!mock, mock };
}
