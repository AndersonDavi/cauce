// Riel de navegación: cambia de vista completa. En pantallas angostas pasa a barra inferior.

import type { ReactNode } from "react";

export interface ItemNavegacion {
  id: string;
  etiqueta: string;
  icono: ReactNode;
  pronto?: boolean;
}

export function RielNavegacion({ marca, items, activo, onIr, pie }: {
  marca: ReactNode;
  items: ItemNavegacion[];
  activo: string;
  onIr: (id: string) => void;
  pie?: ReactNode;
}) {
  return (
    <nav className="ui-riel" aria-label="Vistas">
      <div className="ui-riel__marca">{marca}</div>
      <ul className="ui-riel__items">
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              className="ui-riel__item"
              aria-current={it.id === activo ? "page" : undefined}
              disabled={it.pronto}
              title={it.pronto ? `${it.etiqueta} (pronto)` : it.etiqueta}
              onClick={() => onIr(it.id)}
            >
              {it.icono}
              <span className="ui-riel__etiqueta">{it.etiqueta}</span>
            </button>
          </li>
        ))}
      </ul>
      {pie && <div className="ui-riel__pie">{pie}</div>}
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
