// Animaciones del chat de IA, portadas del chat de Cashew (Flutter) a la web.
// - PensandoIA: cubo de Rubik en 3D que se desordena y se resuelve girando sus capas, y la etiqueta con un brillo que la barre.
// - EntradaMensaje: cada mensaje nuevo entra con fade, sube un poco y crece de 96 % a 100 % (una sola vez al montarse).
// - TextoEnVivo: escribe el texto de a poco, llegue por streaming o de golpe; velocidad adaptativa.
// - useSeguirFinal: el chat baja solo mientras se escribe, salvo que la persona haya subido a leer.
// Todo respeta "reducir movimiento".

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import "./animaciones-chat.css";

const quieto = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Cubo de Rubik en 3D (en perspectiva: se ven arriba, frente y derecha) que gira sus capas mientras la IA piensa: primero lo
// desordena con jugadas al azar y luego las deshace en orden inverso, como si lo resolviera. Son 27 piezas con CSS 3D y cada
// jugada gira 90° una capa exterior. Para que la capa gire en arco (y no atraviese el cubo), cada pieza guarda su lista de
// giros y la jugada le antepone uno que pasa de 0° a ±90° con la misma lista detrás: CSS interpola función por función.
type Eje = "X" | "Y" | "Z";
type Jugada = { eje: Eje; capa: -1 | 1; sentido: -1 | 1 };
type Punto = [number, number, number];
const EJES: Eje[] = ["X", "Y", "Z"];
const MEZCLA = 7; // jugadas para desordenar (y otras tantas para resolver)
const GIRO_MS = 240;
const PASO_MS = 320;
const CARAS: { cara: string; giro: string; normal: Punto }[] = [
  { cara: "f", giro: "", normal: [0, 0, 1] },
  { cara: "b", giro: "rotateY(180deg)", normal: [0, 0, -1] },
  { cara: "r", giro: "rotateY(90deg)", normal: [1, 0, 0] },
  { cara: "l", giro: "rotateY(-90deg)", normal: [-1, 0, 0] },
  { cara: "u", giro: "rotateX(90deg)", normal: [0, -1, 0] },
  { cara: "d", giro: "rotateX(-90deg)", normal: [0, 1, 0] },
];
const PIEZAS: Punto[] = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) PIEZAS.push([x, y, z]);

/** Gira un punto 90° (sentido ±1) sobre un eje, igual que rotateX/Y/Z de CSS (con y hacia abajo). */
function rotar([x, y, z]: Punto, eje: Eje, s: number): Punto {
  if (eje === "X") return [x, -z * s, y * s];
  if (eje === "Y") return [z * s, y, -x * s];
  return [-y * s, x * s, z];
}

function jugadaAlAzar(previa?: Jugada): Jugada {
  for (;;) {
    const j: Jugada = { eje: EJES[Math.floor(Math.random() * 3)]!, capa: Math.random() < 0.5 ? -1 : 1, sentido: Math.random() < 0.5 ? -1 : 1 };
    if (!previa || previa.eje !== j.eje || previa.capa !== j.capa) return j;
  }
}

export function PensandoIA({ etiqueta, tamano = 36 }: { etiqueta?: string; tamano?: number }) {
  const piezas = useRef<(HTMLSpanElement | null)[]>([]);
  // Lado de una pieza: el cubo en perspectiva cabe en `tamano`.
  const p = Math.round((tamano / 4.4) * 10) / 10;
  const base = (v: Punto) => `translate3d(${v[0] * p}px, ${v[1] * p}px, ${v[2] * p}px)`;

  useEffect(() => {
    if (quieto()) return;
    const els = piezas.current;
    let pos: Punto[] = [];
    let giros: string[][] = [];
    let mezcla: Jugada[] = [];
    let paso = 0;
    const reiniciar = () => {
      pos = PIEZAS.map((v) => [...v] as Punto);
      giros = PIEZAS.map((v) => [base(v)]);
      els.forEach((el, i) => {
        if (!el) return;
        el.style.transition = "none";
        el.style.transform = giros[i]![0]!;
      });
      mezcla = [];
      paso = 0;
    };
    const jugar = (j: Jugada) => {
      const eje = { X: 0, Y: 1, Z: 2 }[j.eje];
      const enCapa = pos.map((v, i) => (v[eje] === j.capa ? i : -1)).filter((i) => i >= 0);
      for (const i of enCapa) {
        const el = els[i];
        if (!el) continue;
        el.style.transition = "none";
        el.style.transform = [`rotate${j.eje}(0deg)`, ...giros[i]!].join(" ");
      }
      void els[enCapa[0]!]?.offsetWidth; // fija el estado de partida antes de animar
      for (const i of enCapa) {
        giros[i] = [`rotate${j.eje}(${j.sentido * 90}deg)`, ...giros[i]!];
        pos[i] = rotar(pos[i]!, j.eje, j.sentido);
        const el = els[i];
        if (!el) continue;
        el.style.transition = `transform ${GIRO_MS}ms cubic-bezier(0.45, 0, 0.2, 1)`;
        el.style.transform = giros[i]!.join(" ");
      }
    };
    reiniciar();
    const t = window.setInterval(() => {
      if (paso < MEZCLA) {
        const j = jugadaAlAzar(mezcla[mezcla.length - 1]);
        mezcla.push(j);
        jugar(j);
      } else if (paso < MEZCLA * 2) {
        const j = mezcla[MEZCLA * 2 - 1 - paso]!;
        jugar({ ...j, sentido: j.sentido === 1 ? -1 : 1 });
      } else if (paso >= MEZCLA * 2 + 2) {
        // Resuelto: descansa un momento y vuelve a empezar (así las listas de giros no crecen sin fin).
        reiniciar();
        return;
      }
      paso++;
    }, PASO_MS);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);

  return (
    <span className="ui-pensando" role="status" aria-label={etiqueta ?? "Pensando"}>
      <span className="ui-rubik" style={{ width: tamano, height: tamano, ["--p" as string]: `${p}px` }} aria-hidden>
        <span className="ui-rubik__cubo">
          {PIEZAS.map((v, i) => (
            <span
              key={i}
              ref={(el) => {
                piezas.current[i] = el;
              }}
              className="ui-rubik__pieza"
              style={{ transform: base(v) }}
            >
              {CARAS.map(({ cara, giro, normal }) => {
                // Solo las caras que dan hacia afuera llevan color; las de adentro son el cuerpo negro.
                const fuera = normal.some((n, k) => n !== 0 && n === v[k]);
                return <i key={cara} className={fuera ? `ui-rubik__cara ui-rubik__cara--${cara}` : "ui-rubik__cara"} style={{ transform: `${giro} translateZ(${p / 2}px)` }} />;
              })}
            </span>
          ))}
        </span>
      </span>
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
