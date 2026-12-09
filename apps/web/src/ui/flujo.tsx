// Fondo de marca: partículas que siguen un campo de corrientes y dejan estelas, como agua sobre un territorio.
// Canvas puro, sin dependencias. Con "reducir movimiento" se dibuja una sola vez y queda quieto.

import { useEffect, useRef } from "react";

const ACENTOS = ["#f2994a", "#e5533d", "#a3123a", "#2f6fde"];

export function Flujo({ className, densidad = 1 }: { className?: string; densidad?: number }) {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lienzo.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    let ancho = 0;
    let alto = 0;
    let particulas: { x: number; y: number; vida: number; color: string; grosor: number }[] = [];

    const nueva = () => ({
      x: Math.random() * ancho,
      y: Math.random() * alto,
      vida: 60 + Math.random() * 260,
      color: Math.random() < 0.05 ? ACENTOS[Math.floor(Math.random() * ACENTOS.length)]! : "rgba(250,250,250,0.55)",
      grosor: (Math.random() < 0.1 ? 1.4 : 0.7) * dpr,
    });

    const medir = () => {
      const r = canvas.getBoundingClientRect();
      ancho = Math.max(1, Math.floor(r.width * dpr));
      alto = Math.max(1, Math.floor(r.height * dpr));
      canvas.width = ancho;
      canvas.height = alto;
      ctx.fillStyle = "#09090b";
      ctx.fillRect(0, 0, ancho, alto);
      const n = Math.min(2200, Math.floor(((r.width * r.height) / 650) * densidad));
      particulas = Array.from({ length: n }, nueva);
    };

    // Campo de corrientes: suma de ondas suaves que cambian lento con el tiempo.
    const angulo = (x: number, y: number, t: number) => {
      const s = 0.0018 / dpr;
      return Math.sin(x * s + t) * 1.3 + Math.cos(y * s * 1.6 - t * 0.7) * 1.1 + Math.sin((x + y) * s * 0.6 + t * 0.4) * 0.9 - 0.6;
    };

    let t = 0;
    let cuadro = 0;
    const paso = () => {
      t += 0.0025;
      ctx.fillStyle = "rgba(9,9,11,0.07)";
      ctx.fillRect(0, 0, ancho, alto);
      const v = 1.3 * dpr;
      for (const p of particulas) {
        const a = angulo(p.x, p.y, t);
        const nx = p.x + Math.cos(a) * v;
        const ny = p.y + Math.sin(a) * v;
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
    };

    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(canvas);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (let i = 0; i < 240; i++) paso();
    } else {
      const bucle = () => {
        paso();
        cuadro = requestAnimationFrame(bucle);
      };
      cuadro = requestAnimationFrame(bucle);
    }
    return () => {
      cancelAnimationFrame(cuadro);
      ro.disconnect();
    };
  }, [densidad]);

  return <canvas ref={lienzo} className={className} aria-hidden style={{ display: "block", width: "100%", height: "100%" }} />;
}
