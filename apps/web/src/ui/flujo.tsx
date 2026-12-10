// Fondo de marca: partículas que siguen un campo de corrientes y dejan estelas, como agua sobre un territorio.
// - Unas pocas partículas de color son las amenazas y no siguen la corriente: el agua serpentea como un río,
//   la tierra cae acelerando como un deslizamiento y el fuego sube como brasas que se apagan.
// - El mouse revuelve las partículas cercanas; un clic deja caer una gota que empuja hacia afuera.
// - Cada tanto, un pulso de emergencia sacude una zona.
// - Detrás del texto (selector `calma`) las partículas se desvanecen con un borde difuminado, para que se lea.
// Canvas puro, sin dependencias. Con "reducir movimiento" se dibuja una sola vez y queda quieto.
// Calidad adaptativa: en equipos modestos arranca con menos partículas; si los cuadros se ponen lentos, quita
// partículas por tandas hasta un mínimo. Nunca se detiene: con el mínimo sigue animando aunque vaya lento.

import { useEffect, useRef } from "react";

type Tipo = "base" | "agua" | "tierra" | "fuego";

interface Particula {
  x: number;
  y: number;
  vida: number;
  vidaMax: number;
  tipo: Tipo;
  color: string;
  grosor: number;
  vx: number;
  vy: number;
  fase: number;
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
  agua: ["#5b8def", "#7aa5ff"],
  tierra: ["#c08a3e", "#a87332"],
  fuego: ["#ffd166"],
};

/** El fuego cambia de color al envejecer: de brasa amarilla a rojo. */
const BRASA = ["#ffd166", "#f2994a", "#e5533d", "#a3123a"];

/** Proporción de partículas de cada amenaza (escasas a propósito); el resto son líneas claras. */
const MEZCLA: [Tipo, number][] = [
  ["agua", 0.00045],
  ["tierra", 0.00036],
  ["fuego", 0.00036],
];

const elegir = <T,>(v: T[]): T => v[Math.floor(Math.random() * v.length)]!;

/** Opacidad mínima de una partícula justo detrás del texto, y ancho (px CSS) del difuminado alrededor. */
const CALMA_MIN = 0.1;

/** Fracción de partículas para arrancar según el equipo (núcleos, memoria, ahorro de datos). */
function presupuestoInicial(): number {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  let f = 1;
  if ((nav.hardwareConcurrency ?? 8) <= 4) f *= 0.6;
  if ((nav.deviceMemory ?? 8) <= 4) f *= 0.7;
  if (nav.connection?.saveData) f *= 0.5;
  return f;
}

/** Duración media de cuadro (ms) por encima de la cual se reduce la carga (~45 cuadros por segundo). */
const CUADRO_LENTO = 22;
const MIN_PARTICULAS = 300;
const CALMA_BORDE = 70;

/** Velocidad y opacidad por defecto (1 = las originales). Lento a propósito: en pantallas grandes el fondo mareaba. */
export const FLUJO_VELOCIDAD = 0.3;
export const FLUJO_OPACIDAD = 0.9;

export function Flujo({
  className,
  densidad = 1,
  interactivo = true,
  calma,
  velocidad = FLUJO_VELOCIDAD,
  opacidad = FLUJO_OPACIDAD,
}: {
  className?: string;
  densidad?: number;
  interactivo?: boolean;
  /** Multiplica la velocidad de todo el movimiento (partículas y ondas). */
  velocidad?: number;
  /** Multiplica la opacidad de partículas y ondas. */
  opacidad?: number;
  /** Selector CSS de los elementos detrás de los cuales las partículas se desvanecen. */
  calma?: string;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  // Se leen en cada cuadro: cambiarlos no reinicia la animación.
  const ajuste = useRef({ velocidad, opacidad });
  ajuste.current = { velocidad, opacidad };
  // Las ondas van en una capa aparte que se limpia en cada cuadro: anillos nítidos que crecen fluidos, sin el rastro
  // de las partículas (en el mismo lienzo había que dibujarlas a saltos para que el rastro no formara un disco).
  const capa = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lienzo.current;
    const ctx = canvas?.getContext("2d");
    const lienzoOndas = capa.current;
    const ctxOndas = lienzoOndas?.getContext("2d");
    if (!canvas || !ctx || !lienzoOndas || !ctxOndas) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let ancho = 0;
    let alto = 0;
    let particulas: Particula[] = [];
    const ondas: Onda[] = [];
    const raton = { x: -1e9, y: -1e9, activo: false };
    let calidad = presupuestoInicial();
    let zonasCalma: { izq: number; arr: number; der: number; aba: number }[] = [];

    // Rectángulos de los elementos de texto en coordenadas del lienzo.
    const medirCalma = () => {
      if (!calma) return;
      const base = canvas.getBoundingClientRect();
      zonasCalma = [...document.querySelectorAll(calma)].map((el) => {
        const r = el.getBoundingClientRect();
        return { izq: (r.left - base.left) * dpr, arr: (r.top - base.top) * dpr, der: (r.right - base.left) * dpr, aba: (r.bottom - base.top) * dpr };
      });
    };

    /** 1 lejos del texto; baja suave hasta CALMA_MIN al entrar en un rectángulo de calma. */
    const opacidad = (x: number, y: number) => {
      let mejor = 1;
      const borde = CALMA_BORDE * dpr;
      for (const z of zonasCalma) {
        const dx = Math.max(z.izq - x, 0, x - z.der);
        const dy = Math.max(z.arr - y, 0, y - z.aba);
        const d = Math.hypot(dx, dy);
        if (d >= borde) continue;
        const k = d / borde;
        const suave = k * k * (3 - 2 * k); // smoothstep
        mejor = Math.min(mejor, CALMA_MIN + (1 - CALMA_MIN) * suave);
      }
      return mejor;
    };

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
      const vida =
        tipo === "agua" ? 420 + Math.random() * 360 : tipo === "tierra" ? 160 + Math.random() * 140 : tipo === "fuego" ? 70 + Math.random() * 90 : 60 + Math.random() * 260;
      return {
        x: Math.random() * ancho,
        // La tierra nace arriba para tener ladera por donde caer; el fuego, abajo para subir.
        y: tipo === "tierra" ? Math.random() * alto * 0.5 : tipo === "fuego" ? alto * (0.45 + Math.random() * 0.55) : Math.random() * alto,
        vida,
        vidaMax: vida,
        tipo,
        color: tipo === "base" ? "rgba(250,250,250,0.55)" : elegir(COLORES[tipo]),
        grosor: (tipo === "base" ? (Math.random() < 0.1 ? 1.4 : 0.7) : 2.2) * dpr,
        vx: tipo === "agua" ? (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random()) * dpr : tipo === "tierra" ? (Math.random() - 0.5) * 1.4 * dpr : 0,
        vy: tipo === "fuego" ? -(1.2 + Math.random() * 1.4) * dpr : tipo === "tierra" ? 0.3 * dpr : 0,
        fase: Math.random() * Math.PI * 2,
      };
    };

    const medir = () => {
      const r = canvas.getBoundingClientRect();
      ancho = Math.max(1, Math.floor(r.width * dpr));
      alto = Math.max(1, Math.floor(r.height * dpr));
      canvas.width = ancho;
      canvas.height = alto;
      lienzoOndas.width = ancho;
      lienzoOndas.height = alto;
      ctx.fillStyle = "#09090b";
      ctx.fillRect(0, 0, ancho, alto);
      ctx.lineCap = "round";
      const n = Math.max(MIN_PARTICULAS, Math.min(2400, Math.floor(((r.width * r.height) / 600) * densidad * calidad)));
      particulas = Array.from({ length: n }, nueva);
      medirCalma();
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

    let cuadros = 0;
    const paso = () => {
      const { velocidad: vel, opacidad: op } = ajuste.current;
      t += 0.0025 * vel;
      // El texto puede moverse (animación de entrada, cambio de tamaño): se vuelve a medir cada segundo.
      if (++cuadros % 60 === 0) medirCalma();
      ctx.fillStyle = "rgba(9,9,11,0.07)";
      ctx.fillRect(0, 0, ancho, alto);

      // Emergencias: un pulso rojo cada 3 a 7 s en algún punto.
      if (!quieto && (siguienteEmergencia -= vel) <= 0) {
        lanzarOnda(Math.random() * ancho, Math.random() * alto, "rgba(229,83,61,", 2.2, 220);
        siguienteEmergencia = 180 + Math.random() * 240;
      }

      const radioRaton = 170 * dpr;
      const v = 1.3 * dpr;
      for (const p of particulas) {
        const a = angulo(p.x, p.y, t);
        let dx = Math.cos(a) * v;
        let dy = Math.sin(a) * v;
        p.fase += 0.045 * vel;

        // Las amenazas no siguen la corriente: cada una tiene su movimiento.
        if (p.tipo === "agua") {
          // Río: avanza de lado y serpentea; la corriente apenas lo desvía.
          dx = p.vx + dx * 0.25;
          dy = Math.sin(p.fase) * 1.4 * dpr + dy * 0.25;
        } else if (p.tipo === "tierra") {
          // Deslizamiento: cae y acelera por la ladera, con un leve temblor.
          p.vy = Math.min(5 * dpr, p.vy + 0.045 * dpr * vel);
          dx = p.vx + (Math.random() - 0.5) * 0.6 * dpr;
          dy = p.vy;
        } else if (p.tipo === "fuego") {
          // Brasa: sube titilando y cambia de amarillo a rojo hasta apagarse.
          dx = Math.sin(p.fase * 2.3) * 1.1 * dpr + (Math.random() - 0.5) * 0.8 * dpr;
          dy = p.vy;
          const edad = 1 - p.vida / p.vidaMax;
          p.color = BRASA[Math.min(BRASA.length - 1, Math.floor(edad * BRASA.length))]!;
          p.grosor = (2.4 - edad * 1.8) * dpr;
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

        const nx = p.x + dx * vel;
        const ny = p.y + dy * vel;
        ctx.strokeStyle = p.color;
        const alfa = zonasCalma.length ? opacidad(nx, ny) : 1;
        if (p.tipo !== "base") {
          // Halo suave para que las amenazas se distingan de la corriente.
          ctx.globalAlpha = 0.18 * alfa * op;
          ctx.lineWidth = p.grosor * 3.5;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
        ctx.globalAlpha = alfa * op;
        ctx.lineWidth = p.grosor;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        ctx.globalAlpha = 1;
        p.x = nx;
        p.y = ny;
        p.vida -= vel; // la vida se mide en distancia: más lento no acorta el recorrido
        if (p.vida <= 0 || nx < 0 || ny < 0 || nx > ancho || ny > alto) Object.assign(p, nueva());
      }

      // Anillos de las ondas, en su capa: cada onda deja tres anillos que se siguen, como una gota en el agua.
      ctxOndas.clearRect(0, 0, ancho, alto);
      for (let i = ondas.length - 1; i >= 0; i--) {
        const o = ondas[i]!;
        o.r += o.velocidad * vel;
        if (o.r >= o.max) {
          ondas.splice(i, 1);
          continue;
        }
        const vida = 1 - o.r / o.max;
        for (let k = 0; k < 3; k++) {
          const r = o.r - k * 26 * dpr;
          if (r <= 0) continue;
          const alfa = 0.55 * vida ** 1.5 * (1 - k * 0.3) * op;
          ctxOndas.strokeStyle = `${o.color}${alfa.toFixed(3)})`;
          ctxOndas.lineWidth = (1.4 - k * 0.3) * dpr;
          ctxOndas.beginPath();
          ctxOndas.arc(o.x, o.y, r, 0, Math.PI * 2);
          ctxOndas.stroke();
        }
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
      if (p.dentro) lanzarOnda(p.x, p.y, "rgba(250,250,250,", 3.4, 320);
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
      // Mide la duración media de cada tanda de 60 cuadros (salvo la primera, de calentamiento).
      let previo = 0;
      let suma = 0;
      let conteo = 0;
      let tandas = 0;
      const bucle = (ahora: number) => {
        paso();
        if (previo) {
          const dt = ahora - previo;
          // Saltos largos (pestaña oculta, depurador) no cuentan.
          if (dt < 250) {
            suma += dt;
            conteo++;
          }
        }
        previo = ahora;
        if (conteo === 60) {
          const media = suma / conteo;
          suma = 0;
          conteo = 0;
          if (++tandas > 1 && media > CUADRO_LENTO && particulas.length > MIN_PARTICULAS) {
            calidad *= 0.7;
            particulas.length = Math.max(MIN_PARTICULAS, Math.floor(particulas.length * 0.7));
          }
        }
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
  }, [densidad, interactivo, calma]);

  return (
    <div className={className} aria-hidden style={{ position: "relative", display: "block", width: "100%", height: "100%" }}>
      <canvas ref={lienzo} style={{ display: "block", width: "100%", height: "100%" }} />
      <canvas ref={capa} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
    </div>
  );
}
