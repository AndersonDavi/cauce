// Mascota de Cauce: una carita en pixel art, de un solo color (hereda el color del texto), como un emoticón.
// Estados: reposo :)  ·  pensando :| (mira de lado)  ·  hablando :) / :O alternando  ·  alerta :O (ojos grandes, tiembla)
//          triste :(  ·  travieso ;P
// Todo es SVG con rectángulos de 1x1 sobre una grilla de 12x12; las animaciones están en ui.css y respetan "reducir movimiento".

export type EstadoMascota = "reposo" | "pensando" | "hablando" | "alerta" | "triste" | "travieso";

// Cada parte es una lista de píxeles "x,y".
const CABEZA =
  "2,0 3,0 4,0 5,0 6,0 7,0 8,0 9,0 " +
  "1,1 10,1 " +
  "0,2 11,2 0,3 11,3 0,4 11,4 0,5 11,5 0,6 11,6 0,7 11,7 0,8 11,8 0,9 11,9 " +
  "1,10 10,10 " +
  "2,11 3,11 4,11 5,11 6,11 7,11 8,11 9,11";

const OJOS = "3,4 3,5 8,4 8,5";
const OJOS_GRANDES = "3,3 3,4 3,5 8,3 8,4 8,5";
const OJOS_GUINO = "3,4 3,5 7,5 8,5 9,5";

const SONRISA = "3,7 4,8 5,8 6,8 7,8 8,7";
const RECTA = "4,8 5,8 6,8 7,8";
const TRISTE = "3,8 4,7 5,7 6,7 7,7 8,8";
const OH = "5,7 6,7 4,8 7,8 5,9 6,9";
const LENGUA = "3,7 4,8 5,8 6,8 7,8 8,7 6,9 7,9";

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

export function Mascota({ estado = "reposo", tamano = 48, titulo }: { estado?: EstadoMascota; tamano?: number; titulo?: string }) {
  const ojos = estado === "alerta" ? OJOS_GRANDES : estado === "travieso" ? OJOS_GUINO : OJOS;
  return (
    <svg
      className={`ui-mascota ui-mascota--${estado}`}
      width={tamano}
      height={tamano}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      fill="currentColor"
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      <g className="ui-mascota__cuerpo">
        <Pixeles puntos={CABEZA} />
        <Pixeles puntos={ojos} clase="ui-mascota__ojos" />
        {estado === "reposo" && <Pixeles puntos={SONRISA} />}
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
