// Animaciones del chat de IA, portadas del chat de Cashew (Flutter) a la web. Un solo color: heredan el color del texto.
// - PensandoIA: estrella de 4 puntas que respira y gira, con 3 puntos orbitando y la etiqueta con un brillo que la barre.
// - EntradaMensaje: cada mensaje nuevo entra con fade, sube un poco y crece de 96 % a 100 % (una sola vez al montarse).
// - TextoEnVivo: escribe el texto de a poco, llegue por streaming o de golpe; velocidad adaptativa.
// - useSeguirFinal: el chat baja solo mientras se escribe, salvo que la persona haya subido a leer.
// Todo respeta "reducir movimiento".

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import "./animaciones-chat.css";

const quieto = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Cada punto: [inclinación, ancho, alto, vueltas por ciclo, ángulo inicial] (ancho y alto como parte del tamaño).
// Las vueltas son enteras para que el ciclo cierre sin saltos.
const ORBITAS: number[][] = [
  [-0.55, 0.47, 0.17, 1, 0],
  [0.55, 0.47, 0.17, -1, 2.1],
  [1.57, 0.4, 0.13, 2, 4.2],
];
const CICLO_MS = 3200;

function estrella(g: CanvasRenderingContext2D, cx: number, cy: number, exterior: number, interior: number, giro: number) {
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = giro + (i * Math.PI) / 2;
    const punta = [cx + Math.cos(a) * exterior, cy + Math.sin(a) * exterior];
    const sig = [cx + Math.cos(a + Math.PI / 2) * exterior, cy + Math.sin(a + Math.PI / 2) * exterior];
    const ctrl = [cx + Math.cos(a + Math.PI / 4) * interior, cy + Math.sin(a + Math.PI / 4) * interior];
    if (i === 0) g.moveTo(punta[0]!, punta[1]!);
    g.quadraticCurveTo(ctrl[0]!, ctrl[1]!, sig[0]!, sig[1]!);
  }
  g.closePath();
}

function pintar(g: CanvasRenderingContext2D, lado: number, t: number, color: string) {
  const c = lado / 2;
  g.clearRect(0, 0, lado, lado);
  g.fillStyle = color;
  g.strokeStyle = color;
  const onda = Math.sin(2 * Math.PI * t * 2);
  const angulo = (o: number[]) => o[4]! + 2 * Math.PI * t * o[3]!;

  // Órbitas tenues
  for (const o of ORBITAS.slice(0, 2)) {
    g.save();
    g.translate(c, c);
    g.rotate(o[0]!);
    g.globalAlpha = 0.12;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(0, 0, o[1]! * lado, o[2]! * lado, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  const punto = (o: number[]) => {
    const a = angulo(o);
    const d = Math.sin(a); // positivo = lado cercano de la órbita
    const px = Math.cos(a) * o[1]! * lado;
    const py = Math.sin(a) * o[2]! * lado;
    const cos = Math.cos(o[0]!);
    const sen = Math.sin(o[0]!);
    const x = c + px * cos - py * sen;
    const y = c + px * sen + py * cos;
    const r = lado * (0.055 + 0.025 * d);
    g.globalAlpha = 0.18 + 0.1 * d;
    g.beginPath();
    g.arc(x, y, r * 2.2, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.75 + 0.25 * d;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };

  // Los puntos del lado lejano van detrás de la estrella; los del cercano, delante.
  for (const o of ORBITAS) if (Math.sin(angulo(o)) < 0) punto(o);

  const exterior = lado * (0.27 + 0.03 * onda);
  g.globalAlpha = 0.18;
  estrella(g, c, c, exterior * 1.35, exterior * 0.3, (t * Math.PI) / 2);
  g.fill();
  g.globalAlpha = 1;
  estrella(g, c, c, exterior, exterior * 0.22, (t * Math.PI) / 2);
  g.fill();

  // Destello en la esquina, desfasado de la respiración
  const brillo = (Math.sin(2 * Math.PI * (t * 2 + 0.35)) + 1) / 2;
  if (brillo > 0.05) {
    g.globalAlpha = brillo;
    estrella(g, c + lado * 0.28, c - lado * 0.28, lado * 0.09 * brillo, lado * 0.02, 0);
    g.fill();
  }

  for (const o of ORBITAS) if (Math.sin(angulo(o)) >= 0) punto(o);
  g.globalAlpha = 1;
}

export function PensandoIA({ etiqueta, tamano = 36 }: { etiqueta?: string; tamano?: number }) {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = lienzo.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = tamano * dpr;
    el.height = tamano * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const color = getComputedStyle(el).color;
    if (quieto()) {
      pintar(g, tamano, 0.12, color);
      return;
    }
    let raf = 0;
    const inicio = performance.now();
    const cuadro = (ahora: number) => {
      pintar(g, tamano, ((ahora - inicio) % CICLO_MS) / CICLO_MS, color);
      raf = requestAnimationFrame(cuadro);
    };
    raf = requestAnimationFrame(cuadro);
    return () => cancelAnimationFrame(raf);
  }, [tamano]);

  return (
    <span className="ui-pensando" role="status" aria-label={etiqueta ?? "Pensando"}>
      <canvas ref={lienzo} style={{ width: tamano, height: tamano }} aria-hidden />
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
