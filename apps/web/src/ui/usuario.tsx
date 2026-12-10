// Avatar (foto o iniciales) y menú de usuario de la barra superior.

import { useEffect, useRef, useState, type ReactNode, useId } from "react";
import { Boton, Esqueleto } from "./componentes";
import { IconoSalir } from "./iconos";

/** "María Pérez" → "MP". Solo cuentan las palabras que empiezan con letra: "Planeación (demo)" → "P". */
export const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter((p) => /^\p{L}/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";

export function Avatar({ nombre, foto, tamano = 32 }: { nombre: string; foto: string | null; tamano?: number }) {
  return (
    <span
      className="ui-avatar"
      style={{ width: tamano, height: tamano, fontSize: Math.round(tamano * 0.38) }}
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
          {/* El botón ya muestra foto, nombre y rol; aquí solo el correo. En celular el botón es solo la foto, así que
              la cabecera completa vuelve a aparecer (ui.css). */}
          <div className="ui-usuario__cabecera">
            <Avatar nombre={nombre} foto={foto} tamano={44} />
            <span className="ui-usuario__texto">
              <strong>{nombre}</strong>
              {correo && <span className="ui-usuario__correo">{correo}</span>}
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

/**
 * Foto de perfil con sus acciones: subir o cambiar (abre el selector de archivos) y quitar. Mientras se procesa, un
 * esqueleto redondo. La validación y el recorte los hace quien recibe el archivo.
 */
export function CampoFoto({ nombre, foto, onArchivo, onQuitar, cargando, aceptar = ".jpg,.jpeg,.png,.webp", ayuda = "JPG, PNG o WebP. Se recorta en cuadrado.", tamano = 88 }: {
  nombre: string;
  foto: string | null;
  onArchivo: (f: File) => void;
  onQuitar?: () => void;
  cargando?: boolean;
  aceptar?: string;
  ayuda?: string;
  tamano?: number;
}) {
  const archivo = useRef<HTMLInputElement>(null);
  return (
    <div className="ui-foto">
      {cargando ? <Esqueleto ancho={tamano} alto={tamano} style={{ borderRadius: "50%" }} /> : <Avatar nombre={nombre} foto={foto} tamano={tamano} />}
      <div className="ui-foto__acciones">
        <input
          ref={archivo}
          type="file"
          accept={aceptar}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onArchivo(f);
            e.target.value = "";
          }}
        />
        <Boton variante="secundario" disabled={cargando} onClick={() => archivo.current?.click()}>
          {foto ? "Cambiar foto" : "Subir foto"}
        </Boton>
        {foto && onQuitar && (
          <Boton variante="fantasma" disabled={cargando} onClick={onQuitar}>
            Quitar
          </Boton>
        )}
        {ayuda && <span className="ui-foto__ayuda">{ayuda}</span>}
      </div>
    </div>
  );
}

export interface Persona {
  id: string;
  nombre: string;
  foto: string | null;
  /** Una línea debajo del nombre (p. ej. cuántas visitas tiene ese día). */
  detalle?: string;
}

/**
 * Elegir una persona de una lista: tarjetas con la foto (o las iniciales), el nombre y un detalle. Se maneja como un
 * grupo de opciones (flechas, Tab y Espacio). Con `error`, borde rojo y el mensaje abajo, como los demás campos.
 */
export function ElegirPersona({ etiqueta, personas, valor, onCambio, obligatorio, error, vacio = "No hay personas para elegir.", id }: {
  etiqueta: string;
  personas: Persona[];
  valor: string;
  onCambio: (id: string) => void;
  obligatorio?: boolean;
  error?: string;
  vacio?: string;
  id?: string;
}) {
  const nombre = useId();
  return (
    <fieldset id={id} className={error ? "ui-personas ui-personas--error" : "ui-personas"} aria-invalid={!!error}>
      <legend className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </legend>
      {personas.length === 0 ? (
        <p className="ui-personas__vacio">{vacio}</p>
      ) : (
        <div className="ui-personas__lista">
          {personas.map((p) => (
            <label key={p.id} className={p.id === valor ? "ui-persona ui-persona--elegida" : "ui-persona"}>
              <input type="radio" name={nombre} value={p.id} checked={p.id === valor} onChange={() => onCambio(p.id)} />
              <Avatar nombre={p.nombre} foto={p.foto} tamano={36} />
              <span className="ui-persona__texto">
                <strong>{p.nombre}</strong>
                {p.detalle && <span>{p.detalle}</span>}
              </span>
            </label>
          ))}
        </div>
      )}
      {error && <span className="ui-campo__error">{error}</span>}
    </fieldset>
  );
}
