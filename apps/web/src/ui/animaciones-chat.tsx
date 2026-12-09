// Animaciones del chat de IA, portadas del chat de Cashew (Flutter) a la web. Un solo color: heredan el color del texto.
// - PensandoIA: cubo de Rubik en pixel art que se va armando (gira filas y columnas) y la etiqueta con un brillo que la barre.
// - EntradaMensaje: cada mensaje nuevo entra con fade, sube un poco y crece de 96 % a 100 % (una sola vez al montarse).
// - TextoEnVivo: escribe el texto de a poco, llegue por streaming o de golpe; velocidad adaptativa.
// - useSeguirFinal: el chat baja solo mientras se escribe, salvo que la persona haya subido a leer.
// Todo respeta "reducir movimiento".

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import "./animaciones-chat.css";

const quieto = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Cubo de Rubik en pixel art: una cara de 3x3 piezas con tres tonos (opacidades de un solo color). Cada paso gira una fila
// o una columna una pieza, como armando el cubo; los pasos son discretos (sin interpolar) para que se lea como pixel art.
const TONOS = [1, 0.5, 0.16];
const INICIAL = [
  [0, 1, 2],
  [1, 2, 0],
  [2, 0, 1],
];
const PASO_MS = 360;

/** Aplica la jugada `n`: filas hacia la derecha, columnas hacia abajo, alternando y cambiando de línea. */
function girar(g: number[][], n: number): number[][] {
  const sig = g.map((f) => [...f]);
  const linea = Math.floor(n / 2) % 3;
  if (n % 2 === 0) {
    const f = g[linea]!;
    sig[linea] = [f[2]!, f[0]!, f[1]!];
  } else {
    for (let r = 0; r < 3; r++) sig[r]![(linea + 1) % 3] = g[(r + 2) % 3]![(linea + 1) % 3]!;
  }
  return sig;
}

export function PensandoIA({ etiqueta, tamano = 36 }: { etiqueta?: string; tamano?: number }) {
  const [paso, setPaso] = useState(0);
  const [grilla, setGrilla] = useState(INICIAL);

  useEffect(() => {
    if (quieto()) return;
    const t = setInterval(() => {
      setPaso((n) => n + 1);
    }, PASO_MS);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (paso > 0) setGrilla((g) => girar(g, paso - 1));
  }, [paso]);

  // Cada pieza son 3x3 píxeles con 1 de separación: grilla de 11x11.
  return (
    <span className="ui-pensando" role="status" aria-label={etiqueta ?? "Pensando"}>
      <svg width={tamano} height={tamano} viewBox="0 0 11 11" shapeRendering="crispEdges" fill="currentColor" aria-hidden>
        {grilla.map((fila, r) =>
          fila.map((tono, c) => <rect key={`${r}${c}`} x={c * 4} y={r * 4} width="3" height="3" opacity={TONOS[tono]} />),
        )}
      </svg>
      {etiqueta && <span className="ui-pensando__etiqueta">{etiqueta}</span>}
    </span>
  );
}

/** Entrada de un mensaje nuevo: sale una sola vez al montarse. Los del historial no la necesitan (no uses el contenedor). */
export function EntradaMensaje({ deUsuario = false, children }: { deUsuario?: boolean; children: ReactNode }) {
  return <div className={`ui-entrada${deUsuario ? " ui-entrada--usuario" : ""}`}>{children}</div>;
}

/**
 * Escribe `texto` de a poco cuando crece, así una respuesta que llega de golpe también se ve escribiéndose.
 * `pintar(visible)` dibuja lo visible (por ejemplo, con el markdown ya armado). `alCrecer` corre en cada paso.
 * Velocidad: mínimo 90 caracteres por segundo y nunca más de ~1,2 s por detrás.
 */
export function TextoEnVivo({ texto, animar = true, alCrecer, alTerminar, pintar }: { texto: string; animar?: boolean; alCrecer?: () => void; alTerminar?: () => void; pintar: (visible: string) => ReactNode }) {
  const directo = !animar || quieto();
  const [n, setN] = useState(directo ? texto.length : 0);
  const actual = useRef(directo ? texto.length : 0); // posición exacta (con decimales)
  const ultimo = useRef(0);
  const textoRef = useRef(texto);
  const cb = useRef({ alCrecer, alTerminar });
  cb.current = { alCrecer, alTerminar };
  textoRef.current = texto;

  useEffect(() => {
    if (directo) {
      actual.current = texto.length;
      setN(texto.length);
      return;
    }
    if (actual.current > texto.length) {
      actual.current = texto.length;
      setN(texto.length);
    }
    if (actual.current >= texto.length) return;
    let raf = 0;
    ultimo.current = 0;
    const paso = (ahora: number) => {
      const total = textoRef.current.length;
      const dt = ultimo.current ? (ahora - ultimo.current) / 1000 : 1 / 60;
      ultimo.current = ahora;
      const falta = total - actual.current;
      if (falta <= 0) {
        cb.current.alTerminar?.();
        return;
      }
      const velocidad = Math.max(90, falta / 1.2);
      actual.current = Math.min(total, actual.current + velocidad * dt);
      setN(Math.floor(actual.current));
      cb.current.alCrecer?.();
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [texto, directo]);

  // Sin animación, avisa que ya está todo.
  useEffect(() => {
    if (directo) cb.current.alTerminar?.();
  }, [directo, texto]);

  const visible = Math.min(n, texto.length);
  return <>{pintar(visible >= texto.length ? texto : texto.slice(0, visible))}</>;
}

/**
 * Baja el contenedor mientras llega texto, sin pelear con quien subió a leer.
 * `alCrecer()` va en TextoEnVivo; `volverAlFinal()` al enviar un mensaje nuevo.
 */
export function useSeguirFinal(contenedor: RefObject<HTMLElement | null>) {
  const siguiendo = useRef(true);
  const antes = useRef(0);

  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    antes.current = el.scrollTop;
    const alDesplazar = () => {
      const delFinal = el.scrollHeight - el.clientHeight - el.scrollTop;
      const subio = el.scrollTop < antes.current;
      antes.current = el.scrollTop;
      if (subio && delFinal > 80) siguiendo.current = false;
      else if (delFinal < 24) siguiendo.current = true;
    };
    el.addEventListener("scroll", alDesplazar, { passive: true });
    return () => el.removeEventListener("scroll", alDesplazar);
  }, [contenedor]);

  const alCrecer = useCallback(() => {
    if (!siguiendo.current) return;
    requestAnimationFrame(() => {
      const el = contenedor.current;
      // Salto directo, no animado: se llama en cada cuadro y varios scrolls suaves seguidos tiemblan.
      if (el && siguiendo.current) {
        el.scrollTop = el.scrollHeight;
        antes.current = el.scrollTop;
      }
    });
  }, [contenedor]);

  const volverAlFinal = useCallback(() => {
    siguiendo.current = true;
    alCrecer();
  }, [alCrecer]);

  return { alCrecer, volverAlFinal };
}
