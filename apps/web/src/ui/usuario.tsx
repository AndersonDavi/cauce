// Avatar (foto o iniciales) y menú de usuario de la barra superior.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconoSalir } from "./iconos";

/** "María Pérez" → "MP". */
export const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";

/** Tono estable por nombre, para que cada persona tenga siempre el mismo color de avatar. */
const tono = (nombre: string) => [...nombre].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export function Avatar({ nombre, foto, tamano = 32 }: { nombre: string; foto: string | null; tamano?: number }) {
  return (
    <span
      className="ui-avatar"
      style={{ width: tamano, height: tamano, fontSize: Math.round(tamano * 0.38), ["--tono" as string]: tono(nombre) }}
      aria-hidden
    >
      {foto ? <img src={foto} alt="" /> : iniciales(nombre)}
    </span>
  );
}

export const IconoPerfil = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </svg>
);

/** Botón con el avatar que abre un menú con la cuenta: datos, "Mi perfil" y "Cerrar sesión". */
export function MenuUsuario({ nombre, correo, foto, rol, onPerfil, onSalir, extra }: {
  nombre: string;
  correo?: string;
  foto: string | null;
  rol: string;
  onPerfil?: () => void;
  onSalir: () => void;
  extra?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", cerrar);
    document.addEventListener("pointerdown", cerrar);
    return () => {
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("pointerdown", cerrar);
    };
  }, [abierto]);
  const elegir = (f?: () => void) => () => {
    setAbierto(false);
    f?.();
  };
  return (
    <div className="ui-usuario" ref={raiz}>
      <button type="button" className="ui-usuario__boton" aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <Avatar nombre={nombre} foto={foto} />
        <span className="ui-usuario__texto">
          <strong>{nombre}</strong>
          <span>{rol}</span>
        </span>
      </button>
      {abierto && (
        <div className="ui-usuario__menu" role="menu">
          <div className="ui-usuario__cabecera">
            <Avatar nombre={nombre} foto={foto} tamano={44} />
            <span className="ui-usuario__texto">
              <strong>{nombre}</strong>
              {correo && <span>{correo}</span>}
              <span className="ui-usuario__rol">{rol}</span>
            </span>
          </div>
          {extra}
          {onPerfil && (
            <button type="button" role="menuitem" className="ui-usuario__opcion" onClick={elegir(onPerfil)}>
              <IconoPerfil />
              Mi perfil
            </button>
          )}
          <button type="button" role="menuitem" className="ui-usuario__opcion" onClick={elegir(onSalir)}>
            <IconoSalir />
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}
