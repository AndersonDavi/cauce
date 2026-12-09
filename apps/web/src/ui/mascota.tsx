// Mascota del asistente: solo la cara en pixel art, de un solo color (hereda el color del texto), como un emoticón :)
// Estados: reposo :)  ·  pensando :| (mira de lado)  ·  hablando :) / :O alternando  ·  alerta :O (ojos grandes, tiembla)
//          triste :(  ·  travieso ;P
// En reposo, cada pocos segundos hace un gesto al azar (guiño, mira arriba, mira a los lados, bostezo, sonrisa :D, lengua :P)
// y vuelve a :). Los gestos cambian píxeles, no deforman la cara, así que se ven igual de nítidos a 32 px que a 96 px.
// Todo es SVG con rectángulos de 1x1 sobre una grilla de 8x8 (recortada de 12x12); las animaciones están en ui.css y respetan "reducir movimiento".

import { useEffect, useState } from "react";

export type EstadoMascota = "reposo" | "pensando" | "hablando" | "alerta" | "triste" | "travieso";
export type GestoMascota = "guino" | "arriba" | "lados" | "bostezo" | "sonrisa" | "lengua";

// Cada parte es una lista de píxeles "x,y".
const OJOS = "3,4 3,5 8,4 8,5";
const OJOS_GRANDES = "3,3 3,4 3,5 8,3 8,4 8,5";
const OJOS_GUINO = "3,4 3,5 7,5 8,5 9,5";
const OJOS_CERRADOS = "2,5 3,5 4,5 7,5 8,5 9,5";
const OJOS_FELICES = "2,5 3,4 4,5 7,5 8,4 9,5";

const SONRISA = "3,7 4,8 5,8 6,8 7,8 8,7";
const RECTA = "4,8 5,8 6,8 7,8";
const TRISTE = "3,8 4,7 5,7 6,7 7,7 8,8";
const OH = "5,7 6,7 4,8 7,8 5,9 6,9";
const LENGUA = "3,7 4,8 5,8 6,8 7,8 8,7 6,9 7,9";
const BOSTEZO = "4,7 5,7 6,7 7,7 3,8 8,8 4,9 5,9 6,9 7,9";
const RISA = "3,7 4,7 5,7 6,7 7,7 8,7 4,8 5,8 6,8 7,8";

// Cuánto dura cada gesto (ms) y qué cara pone.
export const GESTOS_MASCOTA: Record<GestoMascota, { ms: number; ojos: string; boca: string; nombre: string }> = {
  guino: { ms: 700, ojos: OJOS_GUINO, boca: SONRISA, nombre: "guiño ;)" },
  arriba: { ms: 1500, ojos: OJOS, boca: SONRISA, nombre: "mira arriba" },
  lados: { ms: 1600, ojos: OJOS, boca: SONRISA, nombre: "mira a los lados" },
  bostezo: { ms: 1700, ojos: OJOS_CERRADOS, boca: BOSTEZO, nombre: "bostezo" },
  sonrisa: { ms: 1400, ojos: OJOS_FELICES, boca: RISA, nombre: "sonrisa :D" },
  lengua: { ms: 1200, ojos: OJOS, boca: LENGUA, nombre: "lengua :P" },
};
const LISTA_GESTOS = Object.keys(GESTOS_MASCOTA) as GestoMascota[];

function azar(min: number, max: number) {
  return min + Math.random() * (max - min);
}

// En reposo elige un gesto al azar cada 4-8 s (nunca el mismo dos veces seguidas) y lo sostiene lo que dura.
function useGestoAlAzar(activo: boolean): GestoMascota | null {
  const [gesto, setGesto] = useState<GestoMascota | null>(null);
  useEffect(() => {
    if (!activo || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setGesto(null);
      return;
    }
    let reloj: ReturnType<typeof setTimeout>;
    let anterior: GestoMascota | null = null;
    const esperar = () => {
      setGesto(null);
      reloj = setTimeout(hacer, azar(4000, 8000));
    };
    const hacer = () => {
      const opciones = LISTA_GESTOS.filter((g) => g !== anterior);
      const g = opciones[Math.floor(Math.random() * opciones.length)]!;
      anterior = g;
      setGesto(g);
      reloj = setTimeout(esperar, GESTOS_MASCOTA[g].ms);
    };
    reloj = setTimeout(hacer, azar(2500, 6000));
    return () => clearTimeout(reloj);
  }, [activo]);
  return gesto;
}

function Pixeles({ puntos, clase }: { puntos: string; clase?: string }) {
  return (
    <g className={clase}>
      {puntos.split(" ").map((p) => {
        const [x, y] = p.split(",");
        return <rect key={p} x={x} y={y} width="1" height="1" />;
      })}
    </g>
  );
}

// gesto: fija un gesto de reposo (para mostrarlo en el design system); sin él, la mascota los alterna sola.
export function Mascota({ estado = "reposo", tamano = 48, titulo, gesto: gestoFijo }: { estado?: EstadoMascota; tamano?: number; titulo?: string; gesto?: GestoMascota }) {
  const gestoAzar = useGestoAlAzar(estado === "reposo" && !gestoFijo);
  const gesto = estado === "reposo" ? (gestoFijo ?? gestoAzar) : null;
  const cara = gesto ? GESTOS_MASCOTA[gesto] : null;
  const ojos = cara ? cara.ojos : estado === "alerta" ? OJOS_GRANDES : estado === "travieso" ? OJOS_GUINO : OJOS;
  const clase = `ui-mascota ui-mascota--${estado}${gesto ? ` ui-mascota--gesto ui-mascota--gesto-${gesto}` : ""}`;
  return (
    <svg
      className={clase}
      width={tamano}
      height={tamano}
      viewBox="2 2 8 8"
      shapeRendering="crispEdges"
      fill="currentColor"
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      <g className="ui-mascota__cuerpo">
        <g className="ui-mascota__mirada">
          <Pixeles puntos={ojos} clase="ui-mascota__ojos" />
        </g>
        {cara && <Pixeles puntos={cara.boca} />}
        {!cara && estado === "reposo" && <Pixeles puntos={SONRISA} />}
        {estado === "pensando" && <Pixeles puntos={RECTA} />}
        {estado === "alerta" && <Pixeles puntos={OH} />}
        {estado === "triste" && <Pixeles puntos={TRISTE} />}
        {estado === "travieso" && <Pixeles puntos={LENGUA} />}
        {estado === "hablando" && (
          <>
            <Pixeles puntos={SONRISA} clase="ui-mascota__boca-a" />
            <Pixeles puntos={OH} clase="ui-mascota__boca-b" />
          </>
        )}
      </g>
    </svg>
  );
}
