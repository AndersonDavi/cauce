// Riel de navegación: cambia de vista completa. En pantallas angostas pasa a barra inferior con las primeras vistas
// y un botón "Más" que abre una hoja con el resto (y las acciones del pie: tema, salir).

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { IconoMas } from "./iconos";

export interface ItemNavegacion {
  id: string;
  etiqueta: string;
  icono: ReactNode;
  /** Nombre para la barra inferior del celular, si el completo no cabe. */
  corta?: string;
  pronto?: boolean;
}

/** Vistas que caben en la barra inferior del celular; el resto va en "Más". */
const EN_BARRA = 3;

export function RielNavegacion({ marca, items, activo, onIr, pie }: {
  marca: ReactNode;
  items: ItemNavegacion[];
  activo: string;
  onIr: (id: string) => void;
  pie?: ReactNode;
}) {
  const [mas, setMas] = useState(false);
  const hoja = useRef<HTMLDivElement>(null);
  const resto = items.slice(EN_BARRA);
  const restoActivo = resto.some((it) => it.id === activo);

  // Indicador de la vista activa: un fondo (con la raya a la izquierda en escritorio) que se desliza de un botón a
  // otro, como el de las pestañas, en vez de aparecer de golpe.
  const nav = useRef<HTMLElement>(null);
  const [indicador, setIndicador] = useState<CSSProperties>({ opacity: 0 });
  const primeraVez = useRef(true);
  useLayoutEffect(() => {
    const medir = () => {
      const n = nav.current;
      const b = [...(n?.querySelectorAll<HTMLElement>('.ui-riel__items .ui-riel__item[aria-current="page"], .ui-riel__mas > .ui-riel__item[aria-current="page"]') ?? [])].find(
        (x) => x.offsetParent !== null,
      );
      if (!n || !b) return setIndicador({ opacity: 0 });
      const rn = n.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      setIndicador({
        width: rb.width,
        height: rb.height,
        transform: `translate(${rb.left - rn.left}px, ${rb.top - rn.top}px)`,
        opacity: 1,
        transition: primeraVez.current ? "none" : undefined,
      });
      primeraVez.current = false;
    };
    medir();
    const ro = new ResizeObserver(medir);
    if (nav.current) ro.observe(nav.current);
    return () => ro.disconnect();
  }, [activo, items.length]);

  useEffect(() => {
    if (!mas) return;
    const cerrar = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !hoja.current?.parentElement?.contains(e.target as Node)) setMas(false);
    };
    document.addEventListener("keydown", cerrar);
    document.addEventListener("pointerdown", cerrar);
    return () => {
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("pointerdown", cerrar);
    };
  }, [mas]);

  const boton = (it: ItemNavegacion, clase = "ui-riel__item") => (
    <button
      type="button"
      className={clase}
      aria-current={it.id === activo ? "page" : undefined}
      disabled={it.pronto}
      title={it.pronto ? `${it.etiqueta} (pronto)` : it.etiqueta}
      onClick={() => {
        setMas(false);
        onIr(it.id);
      }}
    >
      {it.icono}
      <span className="ui-riel__etiqueta">{it.etiqueta}</span>
      {it.corta && <span className="ui-riel__etiqueta ui-riel__etiqueta--corta">{it.corta}</span>}
    </button>
  );

  return (
    <nav className="ui-riel" aria-label="Vistas" ref={nav}>
      <span className="ui-riel__indicador" style={indicador} aria-hidden />
      <div className="ui-riel__marca">{marca}</div>
      <ul className="ui-riel__items">
        {items.map((it, i) => (
          <li key={it.id} className={i >= EN_BARRA ? "ui-riel__solo-ancho" : undefined}>
            {boton(it)}
          </li>
        ))}
      </ul>
      {pie && <div className="ui-riel__pie">{pie}</div>}
      <div className="ui-riel__mas">
        <button
          type="button"
          className="ui-riel__item"
          aria-expanded={mas}
          aria-haspopup="menu"
          aria-current={restoActivo ? "page" : undefined}
          onClick={() => setMas(!mas)}
        >
          <IconoMas />
          <span className="ui-riel__etiqueta">Más</span>
        </button>
        {mas && (
          <div className="ui-riel__hoja" ref={hoja} role="menu" onClick={(e) => (e.target as HTMLElement).closest("button") && setMas(false)}>
            {resto.map((it) => (
              <div key={it.id} role="none">
                {boton(it, "ui-riel__fila")}
              </div>
            ))}
            {pie && <div className="ui-riel__hoja-pie">{pie}</div>}
          </div>
        )}
      </div>
    </nav>
  );
}

export function BotonRiel({ etiqueta, icono, onClick }: { etiqueta: string; icono: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="ui-riel__item" title={etiqueta} onClick={onClick}>
      {icono}
      <span className="ui-riel__etiqueta">{etiqueta}</span>
    </button>
  );
}
