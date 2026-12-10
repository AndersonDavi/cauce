// Calendario de un mes para elegir un día. Marca hoy, el día elegido y, con `marcas`, cuántas cosas hay cada día (por
// ejemplo, visitas agendadas). Con `soloMarcados` solo se eligen días con marca y las flechas saltan los meses sin
// marcas; `min` y `max` limitan el rango.
// Las fechas van como AAAA-MM-DD, en la hora del dispositivo.

import { useEffect, useMemo, useState } from "react";

const DIAS = ["L", "M", "M", "J", "V", "S", "D"];

/** AAAA-MM-DD de una fecha local. */
export const fechaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const deFecha = (f: string) => new Date(`${f}T12:00:00`);

export function Calendario({ valor, onCambio, marcas = {}, soloMarcados, min, max, etiqueta }: {
  valor: string | null;
  onCambio: (fecha: string) => void;
  /** Cuántas cosas hay en cada día (AAAA-MM-DD → número). */
  marcas?: Record<string, number>;
  soloMarcados?: boolean;
  min?: string;
  max?: string;
  etiqueta: string;
}) {
  const hoy = fechaLocal(new Date());
  // Mes que se muestra: el del día elegido, o el de hoy.
  const [mes, setMes] = useState(() => (valor ?? hoy).slice(0, 7));
  useEffect(() => {
    if (valor) setMes(valor.slice(0, 7));
  }, [valor]);

  const celdas = useMemo(() => {
    const primero = deFecha(`${mes}-01`);
    // Lunes primero: 0 = lunes … 6 = domingo.
    const vacias = (primero.getDay() + 6) % 7;
    const dias = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate();
    return [...Array<null>(vacias).fill(null), ...Array.from({ length: dias }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`)];
  }, [mes]);

  // Con `soloMarcados`, las flechas saltan de un mes con marcas al siguiente: los meses vacíos no se muestran.
  const mesesMarcados = useMemo(
    () => (soloMarcados ? [...new Set(Object.keys(marcas).filter((f) => (marcas[f] ?? 0) > 0).map((f) => f.slice(0, 7)))].sort() : null),
    [soloMarcados, marcas],
  );
  const mesAnterior = mesesMarcados?.filter((m) => m < mes).at(-1);
  const mesSiguiente = mesesMarcados?.find((m) => m > mes);

  const moverMes = (delta: number) => {
    if (mesesMarcados) {
      const destino = delta < 0 ? mesAnterior : mesSiguiente;
      if (destino) setMes(destino);
      return;
    }
    const d = deFecha(`${mes}-01`);
    d.setMonth(d.getMonth() + delta);
    setMes(fechaLocal(d).slice(0, 7));
  };
  const nombreMes = deFecha(`${mes}-01`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  const puedeAtras = mesesMarcados ? !!mesAnterior : !min || `${mes}-01` > min;
  const puedeAdelante = mesesMarcados ? !!mesSiguiente : !max || `${mes}-31` < max;

  return (
    <div className="ui-calendario" role="group" aria-label={etiqueta}>
      <div className="ui-calendario__cabeza">
        <button type="button" className="ui-calendario__mes-boton" aria-label="Mes anterior" disabled={!puedeAtras} onClick={() => moverMes(-1)}>
          ‹
        </button>
        <span className="ui-calendario__mes">{nombreMes}</span>
        <button type="button" className="ui-calendario__mes-boton" aria-label="Mes siguiente" disabled={!puedeAdelante} onClick={() => moverMes(1)}>
          ›
        </button>
      </div>
      <div className="ui-calendario__rejilla">
        {DIAS.map((d, i) => (
          <span key={i} className="ui-calendario__semana" aria-hidden>
            {d}
          </span>
        ))}
        {celdas.map((f, i) => {
          if (!f) return <span key={`v${i}`} />;
          const n = marcas[f] ?? 0;
          const fuera = (min && f < min) || (max && f > max) || (soloMarcados && !n);
          const clases = ["ui-calendario__dia", f === hoy && "ui-calendario__dia--hoy", f === valor && "ui-calendario__dia--elegido", n > 0 && "ui-calendario__dia--marcado"].filter(Boolean).join(" ");
          const nombre = deFecha(f).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });
          return (
            <button key={f} type="button" className={clases} disabled={!!fuera} aria-pressed={f === valor} aria-label={n ? `${nombre}: ${n}` : nombre} onClick={() => onCambio(f)}>
              {Number(f.slice(8))}
              {n > 0 && <span className="ui-calendario__marca">{n}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
