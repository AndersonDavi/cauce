// Reloj para cuentas regresivas: devuelve la hora actual (ms) y se repinta cada `cadaMs`.

import { useEffect, useState } from "react";

export function useAhora(cadaMs = 1000, activo = true): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    const t = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(t);
  }, [cadaMs, activo]);
  return ahora;
}

/** 545 000 ms → "9:05". Nunca negativo. */
export function cuentaRegresiva(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
