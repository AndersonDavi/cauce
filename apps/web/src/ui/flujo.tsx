// Fondo de marca: partículas que siguen un campo de corrientes y dejan estelas, como agua sobre un territorio.
// - Las tres amenazas tienen su física: el agua fluye más rápido, la tierra se desliza hacia abajo y el fuego sube.
// - El mouse revuelve las partículas cercanas; un clic deja caer una gota que empuja hacia afuera.
// - Cada tanto, un pulso de emergencia sacude una zona.
// Canvas puro, sin dependencias. Con "reducir movimiento" se dibuja una sola vez y queda quieto.

import { useEffect, useRef } from "react";

type Tipo = "base" | "agua" | "tierra" | "fuego";

interface Particula {
  x: number;
  y: number;
  vida: number;
  tipo: Tipo;
  color: string;
  grosor: number;
}

interface Onda {
  x: number;
  y: number;
  r: number;
  max: number;
  velocidad: number;
  color: string;
  fuerza: number;
}

const COLORES: Record<Exclude<Tipo, "base">, string[]> = {
  agua: ["#5b8def", "#2f6fde"],
  tierra: ["#b8823a", "#9a6a2f"],
  fuego: ["#f2994a", "#e5533d"],
};

/** Proporción de partículas de cada amenaza; el resto son líneas claras. */
const MEZCLA: [Tipo, number][] = [
  ["agua", 0.045],
  ["tierra", 0.03],
  ["fuego", 0.025],
];

const elegir = <T,>(v: T[]): T => v[Math.floor(Math.random() * v.length)]!;

export function Flujo({ className, densidad = 1, interactivo = true }: { className?: string; densidad?: number; interactivo?: boolean }) {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lienzo.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let ancho = 0;
    let alto = 0;
    let particulas: Particula[] = [];
    const ondas: Onda[] = [];
    const raton = { x: -1e9, y: -1e9, activo: false };

    const nueva = (): Particula => {
      let tipo: Tipo = "base";
      let azar = Math.random();
      for (const [t, p] of MEZCLA) {
        if (azar < p) {
          tipo = t;
          break;
        }
        azar -= p;
      }
      return {
        x: Math.random() * ancho,
        y: Math.random() * alto,
        vida: tipo === "fuego" ? 40 + Math.random() * 90 : 60 + Math.random() * 260,
        tipo,
        color: tipo === "base" ? "rgba(250,250,250,0.55)" : elegir(COLORES[tipo]),
        grosor: (tipo !== "base" ? 1.3 : Math.random() < 0.1 ? 1.4 : 0.7) * dpr,
      };
    };

    const medir = () => {
      const r = canvas.getBoundingClientRect();
      ancho = Math.max(1, Math.floor(r.width * dpr));
      alto = Math.max(1, Math.floor(r.height * dpr));
      canvas.width = ancho;
      canvas.height = alto;
      ctx.fillStyle = "#09090b";
      ctx.fillRect(0, 0, ancho, alto);
      const n = Math.min(2400, Math.floor(((r.width * r.height) / 600) * densidad));
      particulas = Array.from({ length: n }, nueva);
    };

    // Campo de corrientes: suma de ondas suaves que cambian lento con el tiempo.
    const angulo = (x: number, y: number, t: number) => {
      const s = 0.0018 / dpr;
      return Math.sin(x * s + t) * 1.3 + Math.cos(y * s * 1.6 - t * 0.7) * 1.1 + Math.sin((x + y) * s * 0.6 + t * 0.4) * 0.9 - 0.6;
    };

    const lanzarOnda = (x: number, y: number, color: string, fuerza: number, max: number) => {
      ondas.push({ x, y, r: 0, max: max * dpr, velocidad: 3.2 * dpr, color, fuerza });
      if (ondas.length > 8) ondas.shift();
    };

    let t = 0;
    let siguienteEmergencia = 180 + Math.random() * 240;
    let cuadro = 0;

    const paso = () => {
      t += 0.0025;
      ctx.fillStyle = "rgba(9,9,11,0.07)";
      ctx.fillRect(0, 0, ancho, alto);

      // Emergencias: un pulso rojo cada 3 a 7 s en algún punto.
      if (!quieto && --siguienteEmergencia <= 0) {
        lanzarOnda(Math.random() * ancho, Math.random() * alto, "rgba(229,83,61,", 2.2, 220);
        siguienteEmergencia = 180 + Math.random() * 240;
      }

      const radioRaton = 170 * dpr;
      const v = 1.3 * dpr;
      for (const p of particulas) {
        const a = angulo(p.x, p.y, t);
        let dx = Math.cos(a) * v;
        let dy = Math.sin(a) * v;

        // Física de cada amenaza.
        if (p.tipo === "agua") {
          dx *= 1.7;
          dy *= 1.7;
        } else if (p.tipo === "tierra") {
          dy += 0.9 * dpr;
          dx *= 0.6;
        } else if (p.tipo === "fuego") {
          dy -= 1.1 * dpr;
          dx += (Math.random() - 0.5) * 1.2 * dpr;
        }

        // El mouse revuelve: giro alrededor del cursor y un leve empuje.
        if (raton.activo) {
          const rx = p.x - raton.x;
          const ry = p.y - raton.y;
          const d = Math.hypot(rx, ry);
          if (d < radioRaton && d > 0.5) {
            const f = (1 - d / radioRaton) ** 2;
            dx += ((-ry / d) * 3.2 + (rx / d) * 1.1) * f * dpr;
            dy += ((rx / d) * 3.2 + (ry / d) * 1.1) * f * dpr;
          }
        }

        // Las ondas empujan hacia afuera a las partículas que alcanzan.
        for (const o of ondas) {
          const ox = p.x - o.x;
          const oy = p.y - o.y;
          const d = Math.hypot(ox, oy);
          const frente = Math.abs(d - o.r);
          if (frente < 22 * dpr && d > 0.5) {
            const f = (1 - frente / (22 * dpr)) * (1 - o.r / o.max) * o.fuerza * dpr;
            dx += (ox / d) * f;
            dy += (oy / d) * f;
          }
        }

        const nx = p.x + dx;
        const ny = p.y + dy;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.grosor;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        p.x = nx;
        p.y = ny;
        p.vida--;
        if (p.vida <= 0 || nx < 0 || ny < 0 || nx > ancho || ny > alto) Object.assign(p, nueva());
      }

      // Anillos de las ondas: uno cada 7 cuadros, así el rastro deja ondas concéntricas separadas y no un disco.
      for (let i = ondas.length - 1; i >= 0; i--) {
        const o = ondas[i]!;
        o.r += o.velocidad;
        if (o.r >= o.max) {
          ondas.splice(i, 1);
          continue;
        }
        if (Math.round(o.r / o.velocidad) % 7 !== 1) continue;
        const alfa = 0.5 * (1 - o.r / o.max) ** 1.5;
        ctx.strokeStyle = `${o.color}${alfa.toFixed(3)})`;
        ctx.lineWidth = 0.9 * dpr;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    // Coordenadas del puntero relativas al lienzo (los eventos se escuchan en la ventana porque el lienzo está detrás del contenido).
    const aLienzo = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr, dentro };
    };
    const mover = (e: PointerEvent) => {
      const p = aLienzo(e);
      raton.x = p.x;
      raton.y = p.y;
      raton.activo = p.dentro;
    };
    const salir = () => {
      raton.activo = false;
    };
    const tocar = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest("form, button, input, select, a, label")) return;
      const p = aLienzo(e);
      if (p.dentro) lanzarOnda(p.x, p.y, "rgba(91,141,239,", 3.4, 320);
    };

    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(canvas);
    if (quieto) {
      for (let i = 0; i < 240; i++) paso();
    } else {
      if (interactivo) {
        addEventListener("pointermove", mover);
        addEventListener("pointerdown", tocar);
        document.addEventListener("pointerleave", salir);
      }
      const bucle = () => {
        paso();
        cuadro = requestAnimationFrame(bucle);
      };
      cuadro = requestAnimationFrame(bucle);
    }
    return () => {
      cancelAnimationFrame(cuadro);
      ro.disconnect();
      removeEventListener("pointermove", mover);
      removeEventListener("pointerdown", tocar);
      document.removeEventListener("pointerleave", salir);
    };
  }, [densidad, interactivo]);

  return <canvas ref={lienzo} className={className} aria-hidden style={{ display: "block", width: "100%", height: "100%" }} />;
}
