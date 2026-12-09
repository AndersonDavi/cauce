import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import type { NivelRiesgo } from "@cauce/contrato";
import { COLOR_NIVEL, ETIQUETA_NIVEL } from "./colores";

const clases = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");

// ---------- Botón ----------

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: "primario" | "secundario" | "fantasma";
  tamano?: "m" | "s";
  /** Ocupa todo el ancho (formularios). */
  bloque?: boolean;
}

export function Boton({ variante = "secundario", tamano = "m", bloque, className, type = "button", ...resto }: BotonProps) {
  return <button type={type} className={clases("ui-boton", `ui-boton--${variante}`, tamano === "s" && "ui-boton--s", bloque && "ui-boton--bloque", className)} {...resto} />;
}

// ---------- Segmentado ----------

export interface Opcion<T extends string> {
  valor: T;
  etiqueta: ReactNode;
}

export function Segmentado<T extends string>({ opciones, valor, onCambio, lleno, etiqueta }: { opciones: Opcion<T>[]; valor: T; onCambio: (v: T) => void; lleno?: boolean; etiqueta: string }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [indicador, setIndicador] = useState<CSSProperties>({ opacity: 0 });
  useLayoutEffect(() => {
    const medir = () => {
      const activo = contenedor.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (activo) setIndicador({ width: activo.offsetWidth, transform: `translateX(${activo.offsetLeft - 3}px)`, left: 3, opacity: 1 });
    };
    medir();
    const ro = new ResizeObserver(medir);
    if (contenedor.current) ro.observe(contenedor.current);
    return () => ro.disconnect();
  }, [valor, opciones.length]);
  return (
    <div ref={contenedor} role="group" aria-label={etiqueta} className={clases("ui-segmentado", lleno && "ui-segmentado--lleno")}>
      <span className="ui-segmentado__indicador" style={indicador} aria-hidden />
      {opciones.map((o) => (
        <button key={o.valor} type="button" className="ui-segmentado__opcion" aria-pressed={o.valor === valor} onClick={() => onCambio(o.valor)}>
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

// ---------- Selector ----------

export function Selector({ etiqueta, valor, opciones, onCambio, todas = "Todas", obligatorio, error }: {
  etiqueta: string;
  valor: string;
  opciones: { valor: string; etiqueta: string }[];
  onCambio: (v: string) => void;
  todas?: string | null;
  obligatorio?: boolean;
  error?: string;
}) {
  return (
    <label className={clases("ui-campo", error && "ui-campo--error")}>
      <span className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </span>
      <select className="ui-select" value={valor} onChange={(e) => onCambio(e.target.value)} aria-label={etiqueta} aria-invalid={!!error}>
        {todas !== null && <option value="">{todas}</option>}
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
          </option>
        ))}
      </select>
      {error && <span className="ui-campo__error">{error}</span>}
    </label>
  );
}

// ---------- Tarjeta y cifra ----------

export function Tarjeta({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={clases("ui-tarjeta", className)} style={style}>
      {children}
    </div>
  );
}

export function Cifra({ valor, etiqueta, detalle, color, compacta }: { valor: ReactNode; etiqueta: ReactNode; detalle?: ReactNode; color?: string; compacta?: boolean }) {
  return (
    <div className={clases("ui-cifra", compacta && "ui-cifra--compacta")}>
      <span className="ui-cifra__valor" style={color ? { color } : undefined}>
        {valor}
      </span>
      <span className="ui-cifra__etiqueta">{etiqueta}</span>
      {detalle && <span className="ui-cifra__detalle">{detalle}</span>}
    </div>
  );
}

// ---------- Nivel ----------

export function Punto({ color }: { color: string }) {
  return <span className="ui-punto" style={{ background: color }} aria-hidden />;
}

export function ChipNivel({ nivel, children }: { nivel: NivelRiesgo; children?: ReactNode }) {
  return (
    <span className="ui-chip">
      <Punto color={COLOR_NIVEL[nivel]} />
      {children ?? ETIQUETA_NIVEL[nivel]}
    </span>
  );
}

// ---------- Barra, esqueleto y leyenda ----------

export function Barra({ valor, color, etiqueta }: { valor: number; color: string; etiqueta: string }) {
  return (
    <div className="ui-barra" role="meter" aria-label={etiqueta} aria-valuemin={0} aria-valuemax={1} aria-valuenow={valor}>
      <div className="ui-barra__valor" style={{ width: `${Math.max(0, Math.min(1, valor)) * 100}%`, background: color }} />
    </div>
  );
}

export function Esqueleto({ ancho = "100%", alto = 14, style }: { ancho?: number | string; alto?: number | string; style?: CSSProperties }) {
  return <div className="ui-esqueleto" style={{ width: ancho, height: alto, ...style }} aria-hidden />;
}

export function Leyenda({ titulo, filas }: { titulo: string; filas: { color: string; etiqueta: ReactNode; forma?: "punto" | "area" | "linea" }[] }) {
  return (
    <div className="ui-leyenda">
      <span className="ui-leyenda__titulo">{titulo}</span>
      {filas.map((f, i) => (
        <span key={i} className="ui-leyenda__fila">
          {f.forma === "area" ? (
            <span className="ui-muestra" style={{ background: f.color, opacity: 0.45, outline: `1.5px solid ${f.color}` }} />
          ) : f.forma === "linea" ? (
            <span className="ui-muestra" style={{ height: 3, background: f.color }} />
          ) : (
            <Punto color={f.color} />
          )}
          {f.etiqueta}
        </span>
      ))}
    </div>
  );
}

// ---------- Deslizador ----------

export function Deslizador({ etiqueta, valor, min, max, paso, onCambio, formato = String, extremos }: {
  etiqueta: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  onCambio: (v: number) => void;
  formato?: (v: number) => string;
  extremos?: [string, string];
}) {
  const avance = max > min ? ((valor - min) / (max - min)) * 100 : 0;
  return (
    <label className="ui-deslizador">
      <span className="ui-deslizador__cabecera">
        <span className="ui-campo__etiqueta">{etiqueta}</span>
        <span className="ui-deslizador__valor">{formato(valor)}</span>
      </span>
      <input
        type="range"
        className="ui-deslizador__control"
        min={min}
        max={max}
        step={paso}
        value={valor}
        onChange={(e) => onCambio(Number(e.target.value))}
        aria-label={etiqueta}
        aria-valuetext={formato(valor)}
        style={{ "--avance": `${avance}%` } as CSSProperties}
      />
      {extremos && (
        <span className="ui-deslizador__extremos">
          <span>{extremos[0]}</span>
          <span>{extremos[1]}</span>
        </span>
      )}
    </label>
  );
}

// ---------- Número animado ----------

/** Cuenta hacia el nuevo valor en ~400 ms; respeta "reducir movimiento". */
export function NumeroAnimado({ valor, formato = String }: { valor: number; formato?: (v: number) => string }) {
  const [mostrado, setMostrado] = useState(valor);
  const desde = useRef(valor);
  useLayoutEffect(() => {
    const inicio = desde.current;
    if (inicio === valor || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      desde.current = valor;
      setMostrado(valor);
      return;
    }
    const t0 = performance.now();
    let cuadro = 0;
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / 400);
      const suave = 1 - (1 - k) ** 3;
      const actual = inicio + (valor - inicio) * suave;
      desde.current = actual;
      setMostrado(actual);
      if (k < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);
  return <>{formato(Math.round(mostrado))}</>;
}

// ---------- Chip de color genérico (medidas, amenazas) ----------

export function Chip({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="ui-chip">
      <Punto color={color} />
      {children}
    </span>
  );
}

// ---------- Campo de texto ----------

export function CampoTexto({ etiqueta, valor, onCambio, tipo = "text", obligatorio, error, placeholder, autoComplete, id }: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  tipo?: "text" | "password" | "email" | "number";
  obligatorio?: boolean;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  id?: string;
}) {
  return (
    <label className={clases("ui-campo", error && "ui-campo--error")}>
      <span className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </span>
      <input
        id={id}
        className="ui-input"
        type={tipo}
        value={valor}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={!!error}
        aria-required={obligatorio}
      />
      {error && <span className="ui-campo__error">{error}</span>}
    </label>
  );
}
