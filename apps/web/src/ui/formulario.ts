// Errores de formulario que se revalidan mientras se escribe, después del primer intento de enviar: el campo deja de
// marcarse en rojo apenas queda bien, sin tener que enviar de nuevo. Antes del primer envío no se muestra nada.

import { useEffect, useRef, useState } from "react";

/**
 * `validar` arma los errores con los valores actuales; `valores` son esos mismos valores, para recalcular cuando
 * cambian. `validarAhora` se llama al enviar: marca el intento y devuelve los errores para enfocar el primero.
 * Un error que pone el servidor (`setErrores`) se queda hasta que se edite algún campo. `reiniciar` vuelve al estado
 * de antes del primer intento (para formularios por pasos).
 */
export function useErroresEnVivo<E extends object>(validar: () => E, valores: readonly unknown[]) {
  const [errores, setErrores] = useState<E>({} as E);
  const intentado = useRef(false);
  const validarActual = useRef(validar);
  validarActual.current = validar;

  useEffect(() => {
    if (intentado.current) setErrores(validarActual.current());
    // Los valores son la dependencia: validar cambia en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, valores);

  const validarAhora = (): E => {
    intentado.current = true;
    const e = validarActual.current();
    setErrores(e);
    return e;
  };
  const reiniciar = () => {
    intentado.current = false;
    setErrores({} as E);
  };
  return { errores, setErrores, validarAhora, reiniciar };
}
