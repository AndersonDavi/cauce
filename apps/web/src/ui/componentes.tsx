import { useEffect, useId, useLayoutEffect, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import type { NivelRiesgo } from "@cauce/contrato";
import { COLOR_NIVEL, ETIQUETA_NIVEL } from "./colores";
import { pesosEnPalabras } from "./formato";

const clases = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");

// ---------- Botón ----------

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `peligro`: acciones destructivas (quitar un acceso, borrar…), en rojo. */
  variante?: "primario" | "secundario" | "fantasma" | "peligro";
  tamano?: "m" | "s";
  /** Ocupa todo el ancho (formularios). */
  bloque?: boolean;
  /** Esquinas como las de los campos, no de píldora: para un botón que va en la misma fila que selectores. */
  comoCampo?: boolean;
  /** React 19 pasa `ref` como una propiedad más; sirve para devolver el foco a un botón. */
  ref?: Ref<HTMLButtonElement>;
}

export function Boton({ variante = "secundario", tamano = "m", bloque, comoCampo, className, type = "button", ...resto }: BotonProps) {
  return <button type={type} className={clases("ui-boton", `ui-boton--${variante}`, tamano === "s" && "ui-boton--s", bloque && "ui-boton--bloque", comoCampo && "ui-boton--campo", className)} {...resto} />;
}

/** Enlace con la forma de un botón: acciones que navegan (abrir en otra pestaña, llamar con tel:). */
/** Botón redondo de cerrar (fichas, diálogos, paneles): una X dibujada, no el carácter ✕, que cambia según la fuente. */
export function BotonCerrar({ onClick, etiqueta = "Cerrar" }: { onClick: () => void; etiqueta?: string }) {
  return (
    <button type="button" className="ui-boton-cerrar" onClick={onClick} aria-label={etiqueta} title={etiqueta}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

/**
 * Botón flotante «volver arriba» para paneles con scroll interno. Va como último hijo del contenido: busca solo el
 * contenedor que hace scroll, aparece cuando la persona ya bajó bastante (incluido el final de la lista) y lo
 * devuelve al inicio con scroll suave.
 */
export function BotonSubir({ etiqueta = "Volver arriba", desde = 400 }: { etiqueta?: string; desde?: number }) {
  const ancla = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [contenedor, setContenedor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let el = ancla.current?.parentElement ?? null;
    while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
    setContenedor(el);
  }, []);

  useEffect(() => {
    if (!contenedor) return;
    const revisar = () => setVisible(contenedor.scrollTop > desde);
    revisar();
    contenedor.addEventListener("scroll", revisar, { passive: true });
    return () => contenedor.removeEventListener("scroll", revisar);
  }, [contenedor, desde]);

  const subir = () => {
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    contenedor?.scrollTo({ top: 0, behavior: reducido ? "auto" : "smooth" });
  };

  return (
    <div ref={ancla} className="ui-subir">
      <button type="button" className="ui-subir__boton" data-visible={visible} tabIndex={visible ? 0 : -1} aria-hidden={!visible} aria-label={etiqueta} title={etiqueta} onClick={subir}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
        </svg>
      </button>
    </div>
  );
}

export function BotonEnlace({ variante = "secundario", tamano = "m", bloque, className, ...resto }: Pick<BotonProps, "variante" | "tamano" | "bloque"> & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a className={clases("ui-boton", `ui-boton--${variante}`, tamano === "s" && "ui-boton--s", bloque && "ui-boton--bloque", className)} {...resto} />;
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
      const c = contenedor.current;
      const activo = c?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (!c || !activo) return;
      setIndicador({ width: activo.offsetWidth, height: activo.offsetHeight, transform: `translate(${activo.offsetLeft - 3}px, ${activo.offsetTop - 3}px)`, left: 3, top: 3, opacity: 1 });
      // Lleno y sin espacio, la fila se desliza de lado: la elegida queda a la vista, centrada si se puede.
      if (lleno && c.scrollWidth > c.clientWidth) c.scrollTo({ left: activo.offsetLeft - (c.clientWidth - activo.offsetWidth) / 2, behavior: "smooth" });
    };
    medir();
    const ro = new ResizeObserver(medir);
    if (contenedor.current) ro.observe(contenedor.current);
    return () => ro.disconnect();
  }, [valor, opciones.length, lleno]);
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

// ---------- Tirador de ancho ----------

/**
 * Franja para ajustar el ancho de un panel que crece hacia la derecha: se arrastra con el mouse o el dedo, o se mueve con
 * las flechas (Shift para pasos largos, Inicio y Fin para los extremos); doble clic vuelve al ancho inicial. Quien lo
 * usa lo ubica sobre el borde (className) y guarda el valor.
 */
export function TiradorAncho({ valor, min, max, inicial, onCambio, etiqueta, className }: { valor: number; min: number; max: number; inicial: number; onCambio: (ancho: number) => void; etiqueta: string; className?: string }) {
  const arrastre = useRef<{ x: number; ancho: number } | null>(null);
  const limitar = (n: number) => Math.round(Math.min(max, Math.max(min, n)));
  const terminar = () => {
    arrastre.current = null;
    document.documentElement.classList.remove("ui-arrastrando-ancho");
  };
  useEffect(() => terminar, []);
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    const paso = e.shiftKey ? 80 : 20;
    const destino = { ArrowLeft: valor - paso, ArrowRight: valor + paso, Home: min, End: max }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    onCambio(limitar(destino));
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={etiqueta}
      aria-valuenow={Math.round(valor)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Arrastra para cambiar el ancho · doble clic: ancho inicial"
      className={clases("ui-tirador", className)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastre.current = { x: e.clientX, ancho: valor };
        document.documentElement.classList.add("ui-arrastrando-ancho");
      }}
      onPointerMove={(e) => {
        const a = arrastre.current;
        if (a) onCambio(limitar(a.ancho + e.clientX - a.x));
      }}
      onPointerUp={terminar}
      onPointerCancel={terminar}
      onKeyDown={teclas}
      onDoubleClick={() => onCambio(limitar(inicial))}
    />
  );
}

// ---------- Selector ----------

/** Margen mínimo entre la lista del desplegable y el borde de la ventana. */
const MARGEN_LISTA = 8;
const SEPARACION_LISTA = 4;
const ALTO_MAXIMO_LISTA = 280;
const ALTO_MINIMO_LISTA = 120;

/**
 * Ubica la lista (position: fixed) respecto del campo: alineada a su borde izquierdo, o al derecho si así se saldría
 * de la ventana, y hacia arriba cuando abajo no hay espacio. Escribe los estilos directo en el nodo para no
 * re-renderizar al hacer scroll.
 */
/** ¿Se ve el campo? Dentro de la ventana y de cada contenedor con scroll o recorte que lo contiene. */
function campoVisible(campo: HTMLElement): boolean {
  const r = campo.getBoundingClientRect();
  let arriba = 0;
  let abajo = document.documentElement.clientHeight;
  for (let p = campo.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowY === "visible" && s.overflowX === "visible") continue;
    const c = p.getBoundingClientRect();
    arriba = Math.max(arriba, c.top);
    abajo = Math.min(abajo, c.bottom);
  }
  // Basta con que asome la mitad del campo.
  const medio = r.top + r.height / 2;
  return medio >= arriba && medio <= abajo;
}

function ubicarLista(campo: HTMLElement, lista: HTMLElement) {
  // Hay pantallas con tema propio: la lista, al salir a <body>, conserva el de la zona donde está el campo.
  const tema = campo.closest<HTMLElement>("[data-tema]")?.dataset.tema;
  if (tema) lista.dataset.tema = tema;
  const r = campo.getBoundingClientRect();
  const ancho = document.documentElement.clientWidth;
  const alto = document.documentElement.clientHeight;
  // Se mide el tamaño natural pegada al borde izquierdo (si no, al desplazarla a la derecha el ancho se encogería).
  lista.style.left = "0px";
  lista.style.width = "";
  lista.style.minWidth = `${r.width}px`;
  lista.style.maxHeight = `${ALTO_MAXIMO_LISTA}px`;
  // Hacia arriba: offsetWidth redondea hacia abajo y el texto más largo quedaba cortado por un píxel ("…").
  const w = Math.ceil(lista.getBoundingClientRect().width);
  const h = lista.offsetHeight;
  lista.style.width = `${w}px`;

  let izquierda = r.left;
  if (izquierda + w > ancho - MARGEN_LISTA) izquierda = r.right - w;
  izquierda = Math.max(MARGEN_LISTA, Math.min(izquierda, ancho - MARGEN_LISTA - w));
  lista.style.left = `${izquierda}px`;

  const abajo = alto - r.bottom - SEPARACION_LISTA - MARGEN_LISTA;
  const arriba = r.top - SEPARACION_LISTA - MARGEN_LISTA;
  const haciaArriba = h > abajo && arriba > abajo;
  const disponible = Math.max(ALTO_MINIMO_LISTA, haciaArriba ? arriba : abajo);
  lista.style.maxHeight = `${Math.min(ALTO_MAXIMO_LISTA, disponible)}px`;
  lista.classList.toggle("ui-lista--arriba", haciaArriba);
  if (haciaArriba) {
    lista.style.top = "auto";
    lista.style.bottom = `${alto - r.top + SEPARACION_LISTA}px`;
  } else {
    lista.style.bottom = "auto";
    lista.style.top = `${r.bottom + SEPARACION_LISTA}px`;
  }
}

export interface OpcionSelector {
  valor: string;
  etiqueta: string;
  /** Ícono opcional a la izquierda (p. ej. la insignia de una amenaza o la foto de una persona). */
  icono?: ReactNode;
  /** Una línea más pequeña bajo la etiqueta, solo en la lista (p. ej. cuántas visitas tiene ese día). */
  detalle?: string;
}

/**
 * Desplegable propio (no el nativo del sistema): mismo aspecto en todos los navegadores, ícono por opción y manejo
 * con teclado (flechas, Inicio/Fin, Enter, Esc y saltar escribiendo la primera letra). Patrón combobox + listbox.
 */
/** Más de estas opciones y el desplegable trae buscador. */
const OPCIONES_SIN_BUSCADOR = 7;

/** Para buscar sin importar tildes ni mayúsculas: "Ñaña Peña" → "nana pena". */
const sinTildes = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function Selector({ etiqueta, valor, opciones, onCambio, todas = "Todas", obligatorio, error, buscador }: {
  etiqueta: string;
  valor: string;
  opciones: OpcionSelector[];
  onCambio: (v: string) => void;
  todas?: string | null;
  obligatorio?: boolean;
  error?: string;
  /** Muestra un buscador arriba de la lista. Por defecto, solo con más de 7 opciones. */
  buscador?: boolean;
}) {
  const id = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLButtonElement>(null);
  const cajaRef = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);
  const buscarRef = useRef<HTMLInputElement>(null);
  const completa: OpcionSelector[] = todas !== null ? [{ valor: "", etiqueta: todas }, ...opciones] : opciones;
  const conBuscador = buscador ?? opciones.length > OPCIONES_SIN_BUSCADOR;
  const [consulta, setConsulta] = useState("");
  // Con algo escrito, solo las opciones que lo contienen (sin la de "Todas").
  const lista = consulta.trim()
    ? opciones.filter((o) => sinTildes(o.etiqueta).includes(sinTildes(consulta.trim())))
    : completa;
  const actual = completa.find((o) => o.valor === valor) ?? completa[0];
  const indiceActual = Math.max(0, lista.findIndex((o) => o.valor === valor));
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(indiceActual);

  // Cerrar al hacer clic afuera (la lista vive en un portal, fuera de la raíz del campo).
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      const destino = e.target as Node;
      if (!raiz.current?.contains(destino) && !cajaRef.current?.contains(destino)) setAbierto(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);

  // La lista es position: fixed (así nunca ensancha ni desborda el panel que hace scroll): se ubica al abrir y se
  // reubica al hacer scroll en cualquier contenedor o al cambiar el tamaño de la ventana.
  useLayoutEffect(() => {
    if (!abierto) return;
    const colocar = (e?: Event) => {
      // El scroll de la propia lista no mueve el campo.
      if (e && cajaRef.current?.contains(e.target as Node)) return;
      const campo = campoRef.current;
      if (!campo || !cajaRef.current) return;
      // Si el campo salió de la parte visible de su panel (lo tapó el scroll), la lista se cierra: si no, quedaría
      // flotando sola encima de lo demás.
      if (!campoVisible(campo)) return setAbierto(false);
      ubicarLista(campo, cajaRef.current);
    };
    colocar();
    window.addEventListener("scroll", colocar, true);
    window.addEventListener("resize", colocar);
    return () => {
      window.removeEventListener("scroll", colocar, true);
      window.removeEventListener("resize", colocar);
    };
  }, [abierto, lista.length]);

  // Al abrir con buscador, el foco va a la caja de búsqueda; al cerrar se limpia lo escrito.
  useEffect(() => {
    if (abierto && conBuscador) buscarRef.current?.focus({ preventScroll: true });
    if (!abierto) setConsulta("");
  }, [abierto, conBuscador]);

  // Mantener visible la opción activa al moverse con el teclado.
  useEffect(() => {
    if (abierto) listaRef.current?.children[activo]?.scrollIntoView({ block: "nearest" });
  }, [abierto, activo]);

  const abrir = () => {
    setActivo(indiceActual);
    setAbierto(true);
  };
  const elegir = (i: number) => {
    const o = lista[i];
    if (o) onCambio(o.valor);
    setAbierto(false);
    if (conBuscador) campoRef.current?.focus({ preventScroll: true });
  };

  // Teclado dentro del buscador: flechas e Intro mueven y eligen en la lista; Escape cierra y vuelve al campo.
  const tecladoBuscar = (e: KeyboardEvent<HTMLInputElement>) => {
    const ultimo = lista.length - 1;
    if (e.key === "ArrowDown") setActivo((i) => Math.min(ultimo, i + 1));
    else if (e.key === "ArrowUp") setActivo((i) => Math.max(0, i - 1));
    else if (e.key === "Enter") {
      if (lista.length) elegir(activo);
    } else if (e.key === "Escape") {
      setAbierto(false);
      campoRef.current?.focus({ preventScroll: true });
    } else if (e.key === "Tab") {
      setAbierto(false);
      return;
    } else return;
    e.preventDefault();
  };
  const teclado = (e: KeyboardEvent<HTMLButtonElement>) => {
    const ultimo = lista.length - 1;
    if (!abierto && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      abrir();
      return;
    }
    if (!abierto) return;
    if (e.key === "ArrowDown") setActivo((i) => Math.min(ultimo, i + 1));
    else if (e.key === "ArrowUp") setActivo((i) => Math.max(0, i - 1));
    else if (e.key === "Home") setActivo(0);
    else if (e.key === "End") setActivo(ultimo);
    else if (e.key === "Enter" || e.key === " ") elegir(activo);
    else if (e.key === "Escape" || e.key === "Tab") {
      setAbierto(false);
      if (e.key === "Tab") return;
    } else if (e.key.length === 1 && conBuscador) {
      // Con buscador, empezar a escribir abre la búsqueda con esa letra.
      setConsulta(e.key);
      setActivo(0);
      buscarRef.current?.focus({ preventScroll: true });
    } else if (e.key.length === 1) {
      const letra = e.key.toLowerCase();
      const desde = lista.findIndex((o, i) => i > activo && o.etiqueta.toLowerCase().startsWith(letra));
      const i = desde >= 0 ? desde : lista.findIndex((o) => o.etiqueta.toLowerCase().startsWith(letra));
      if (i >= 0) setActivo(i);
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={raiz} className={clases("ui-campo", "ui-desplegable", error && "ui-campo--error", abierto && "ui-desplegable--abierto")}>
      <span className="ui-campo__etiqueta" id={`${id}-etiqueta`}>
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </span>
      <button
        ref={campoRef}
        type="button"
        className="ui-select"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={`${id}-lista`}
        aria-labelledby={`${id}-etiqueta`}
        aria-activedescendant={abierto ? `${id}-${activo}` : undefined}
        aria-invalid={!!error}
        aria-required={obligatorio}
        onClick={() => (abierto ? setAbierto(false) : abrir())}
        onKeyDown={teclado}
      >
        {actual?.icono}
        <span className={clases("ui-select__texto", actual?.valor === "" && "ui-select__texto--vacio")}>{actual?.etiqueta}</span>
      </button>
      {abierto &&
        createPortal(
          <div ref={cajaRef} className={clases("ui-lista", conBuscador && "ui-lista--buscador")}>
            {conBuscador && (
              <div className="ui-lista__buscar">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
                <input
                  ref={buscarRef}
                  type="search"
                  value={consulta}
                  placeholder={`Buscar ${etiqueta.toLowerCase()}…`}
                  aria-label={`Buscar ${etiqueta.toLowerCase()}`}
                  aria-controls={`${id}-lista`}
                  aria-activedescendant={lista.length ? `${id}-${activo}` : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setConsulta(e.target.value);
                    setActivo(0);
                  }}
                  onKeyDown={tecladoBuscar}
                />
              </div>
            )}
            <ul ref={listaRef} id={`${id}-lista`} role="listbox" aria-labelledby={`${id}-etiqueta`} className="ui-lista__opciones">
            {lista.length === 0 && (
              <li className="ui-lista__vacio" role="presentation">
                Sin resultados para «{consulta.trim()}»
              </li>
            )}
            {lista.map((o, i) => (
              <li
                key={o.valor || "__todas"}
                id={`${id}-${i}`}
                role="option"
                aria-selected={o.valor === valor}
                className={clases("ui-lista__opcion", i === activo && "ui-lista__opcion--activa")}
                onPointerEnter={() => setActivo(i)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => elegir(i)}
              >
                {o.icono}
                <span className="ui-lista__texto">
                  {o.etiqueta}
                  {o.detalle && <span className="ui-lista__detalle">{o.detalle}</span>}
                </span>
                {o.valor === valor && (
                  <svg className="ui-lista__marca" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 12.5 10 17 19 7" />
                  </svg>
                )}
              </li>
            ))}
            </ul>
          </div>,
          document.body,
        )}
      {error && <span className="ui-campo__error">{error}</span>}
    </div>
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

export function Cifra({ valor, etiqueta, detalle, color, compacta, icono }: { valor: ReactNode; etiqueta: ReactNode; detalle?: ReactNode; color?: string; compacta?: boolean; icono?: ReactNode }) {
  return (
    <div className={clases("ui-cifra", compacta && "ui-cifra--compacta")}>
      {icono && (
        <span className="ui-cifra__icono" style={color ? { color } : undefined}>
          {icono}
        </span>
      )}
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

export function ChipNivel({ nivel, children, grande }: { nivel: NivelRiesgo; children?: ReactNode; /** Para fichas y titulares: más alto y con el nivel como protagonista. */ grande?: boolean }) {
  return (
    <span className={clases("ui-chip", grande && "ui-chip--grande")}>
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

/**
 * `escala`: los valores van en orden, de menor a mayor («asc», la altura) o de mayor a menor («desc», el riesgo). En un
 * mapa angosto la leyenda se dibuja como una barra de colores de menor a mayor en vez de una lista (la regla vive con el
 * mapa, en app.css).
 */
export function Leyenda({ titulo, filas, escala, className }: { titulo: string; filas: { color: string; etiqueta: ReactNode; forma?: "punto" | "area" | "linea"; icono?: ReactNode }[]; escala?: "asc" | "desc"; className?: string }) {
  return (
    <div className={clases("ui-leyenda", escala && "ui-leyenda--escala", escala === "desc" && "ui-leyenda--desc", className)}>
      <span className="ui-leyenda__titulo">{titulo}</span>
      {filas.map((f, i) => (
        <span key={i} className="ui-leyenda__fila">
          {f.icono ? (
            f.icono
          ) : f.forma === "area" ? (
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

export function Deslizador({ etiqueta, valor, min, max, paso, onCambio, formato = String, extremos, campo }: {
  etiqueta: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  onCambio: (v: number) => void;
  formato?: (v: number) => string;
  extremos?: [string, string];
  /** Un campo para escribir el valor exacto (p. ej. <CampoDinero>), en lugar de la cifra de la cabecera. */
  campo?: ReactNode;
}) {
  const avance = max > min ? ((Math.min(valor, max) - min) / (max - min)) * 100 : 0;
  // Con un campo dentro no puede ser <label>: dos controles en una misma etiqueta confunden el clic y el lector.
  const Raiz = campo ? "div" : "label";
  return (
    <Raiz className={clases("ui-deslizador", campo != null && "ui-deslizador--campo")}>
      <span className="ui-deslizador__cabecera">
        <span className="ui-campo__etiqueta">{etiqueta}</span>
        {campo ?? <span className="ui-deslizador__valor">{formato(valor)}</span>}
      </span>
      <input
        type="range"
        className="ui-deslizador__control"
        min={min}
        max={max}
        step={paso}
        value={Math.min(valor, max)}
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
    </Raiz>
  );
}

// ---------- Campo de dinero ----------

/** «20000000» → «20.000.000», también con ceros a la izquierda («0000000» → «0.000.000»). */
const conPuntos = (digitos: string) => digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * Una cifra en pesos para escribir a mano: pone los puntos de miles mientras se escribe y debajo dice la cifra en
 * palabras («cien mil pesos», «12 mil 500 millones de pesos») para confirmar los ceros. Avisa el cambio al dejar de
 * escribir un momento, con Enter o al salir del campo.
 */
export function CampoDinero({ etiqueta, valor, onCambio, espera = 500 }: { etiqueta: string; valor: number; onCambio: (v: number) => void; espera?: number }) {
  const [texto, setTexto] = useState(() => (valor ? conPuntos(String(valor)) : ""));
  const campo = useRef<HTMLInputElement>(null);
  const editando = useRef(false);
  const temporizador = useRef<number | undefined>(undefined);
  /** Cuántos dígitos quedan a la izquierda del cursor: al volver a poner los puntos, el cursor no salta al final. */
  const cursor = useRef<number | null>(null);
  const cifra = Number(texto.replace(/\D/g, "")) || 0;

  // Si el valor cambia desde fuera (el deslizador), el campo lo muestra; mientras se escribe, no se pisa.
  useEffect(() => {
    if (!editando.current) setTexto(valor ? conPuntos(String(valor)) : "");
  }, [valor]);
  useEffect(() => () => window.clearTimeout(temporizador.current), []);
  useLayoutEffect(() => {
    const el = campo.current;
    if (cursor.current === null || !el) return;
    let pos = 0;
    for (let vistos = 0; pos < texto.length && vistos < cursor.current; pos++) if (/\d/.test(texto.charAt(pos))) vistos++;
    el.setSelectionRange(pos, pos);
    cursor.current = null;
  }, [texto]);

  const enviar = (n: number) => {
    window.clearTimeout(temporizador.current);
    if (n !== valor) onCambio(n);
  };
  const cambiar = (el: HTMLInputElement) => {
    cursor.current = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, "").length;
    // Los ceros de la izquierda se dejan mientras se edita: al borrar el 2 de 20.000.000 queda 0.000.000 y basta con
    // escribir otro dígito, sin volver a teclear los ceros. Se limpian al salir del campo.
    const digitos = el.value.replace(/\D/g, "").slice(0, 15);
    setTexto(conPuntos(digitos));
    window.clearTimeout(temporizador.current);
    // Con un cero adelante falta el dígito que se está cambiando: no se recalcula el plan con esa cifra a medias.
    if (/^0\d/.test(digitos)) return;
    const n = Number(digitos) || 0;
    temporizador.current = window.setTimeout(() => onCambio(n), espera);
  };

  return (
    <span className="ui-dinero">
      <span className="ui-dinero__caja">
        <span className="ui-dinero__signo" aria-hidden="true">
          $
        </span>
        <input
          className="ui-input ui-dinero__input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={etiqueta}
          ref={campo}
          value={texto}
          placeholder="0"
          onFocus={() => (editando.current = true)}
          onChange={(e) => cambiar(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter") return enviar(cifra);
            // Borrar junto a un punto borra el dígito de al lado (el punto solo se vuelve a poner).
            const el = e.currentTarget;
            const pos = el.selectionStart;
            if (pos === null || pos !== el.selectionEnd) return;
            if (e.key === "Backspace" && texto[pos - 1] === ".") el.setSelectionRange(pos - 1, pos - 1);
            if (e.key === "Delete" && texto[pos] === ".") el.setSelectionRange(pos + 1, pos + 1);
          }}
          onBlur={() => {
            editando.current = false;
            enviar(cifra);
            setTexto(cifra ? conPuntos(String(cifra)) : "");
          }}
        />
      </span>
      <span className="ui-dinero__palabras" aria-live="polite">
        {pesosEnPalabras(cifra)}
      </span>
    </span>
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

/** Etiqueta corta con un punto de color, o con un ícono (`icono`): entonces el ícono y un fondo suave toman ese color. */
export function Chip({ color, icono, children }: { color: string; icono?: ReactNode; children: ReactNode }) {
  if (icono)
    return (
      <span className="ui-chip ui-chip--icono" style={{ "--chip": color } as CSSProperties}>
        <span className="ui-chip__icono">{icono}</span>
        {children}
      </span>
    );
  return (
    <span className="ui-chip">
      <Punto color={color} />
      {children}
    </span>
  );
}

// ---------- Campo de texto ----------

/** Una opción de la lista de sugerencias de `CampoTexto`. */
export interface Sugerencia {
  id: string;
  texto: string;
  /** Línea chica debajo: qué es (barrio, zona, lugar…). */
  detalle?: string;
}

export function CampoTexto({ etiqueta, valor, onCambio, tipo = "text", obligatorio, error, placeholder, autoComplete, id, ayuda, sugerencias, onElegir }: {
  /** Opciones que se muestran bajo el campo mientras se escribe; flechas, Enter y Escape las manejan. */
  sugerencias?: Sugerencia[];
  onElegir?: (s: Sugerencia) => void;
  /** Línea bajo el campo cuando no hay error: una pista o el resultado de una comprobación (`Comprobacion`). */
  ayuda?: ReactNode;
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
  const lista = useId();
  const [abierta, setAbierta] = useState(false);
  const [activa, setActiva] = useState(-1);
  const opciones = sugerencias ?? [];
  const ver = abierta && opciones.length > 0;
  // Al cambiar las opciones (no solo el arreglo, que llega nuevo en cada render) no queda ninguna marcada.
  const claveOpciones = opciones.map((o) => o.id).join("|");
  useEffect(() => setActiva(-1), [claveOpciones]);
  const elegir = (s: Sugerencia) => {
    setAbierta(false);
    onElegir?.(s);
  };
  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!opciones.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAbierta(true);
      const n = opciones.length;
      setActiva((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a - 1 + n) % n));
    } else if (e.key === "Enter" && ver && activa >= 0) {
      e.preventDefault(); // elige la sugerencia en vez de enviar el formulario
      elegir(opciones[activa]!);
    } else if (e.key === "Escape" && ver) {
      e.preventDefault();
      setAbierta(false);
    }
  };
  return (
    <label className={clases("ui-campo", error && "ui-campo--error")}>
      <span className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </span>
      <span className="ui-campo__control">
        <input
          id={id}
          className="ui-input"
          type={tipo}
          value={valor}
          placeholder={placeholder}
          autoComplete={sugerencias ? "off" : autoComplete}
          onChange={(e) => {
            onCambio(e.target.value);
            setAbierta(true);
          }}
          onKeyDown={sugerencias ? teclas : undefined}
          onFocus={() => setAbierta(true)}
          onBlur={() => setAbierta(false)}
          aria-invalid={!!error}
          aria-required={obligatorio}
          {...(sugerencias
            ? { role: "combobox", "aria-expanded": ver, "aria-controls": lista, "aria-autocomplete": "list" as const, "aria-activedescendant": ver && activa >= 0 ? `${lista}-${activa}` : undefined }
            : {})}
        />
        {ver && (
          <ul className="ui-sugerencias" id={lista} role="listbox">
            {opciones.map((s, i) => (
              <li
                key={s.id}
                id={`${lista}-${i}`}
                role="option"
                aria-selected={i === activa}
                className={clases("ui-sugerencias__opcion", i === activa && "ui-sugerencias__opcion--activa")}
                // mousedown y no click: el clic le quitaría el foco al campo y la lista se cerraría antes.
                onMouseDown={(e) => {
                  e.preventDefault();
                  elegir(s);
                }}
                onMouseEnter={() => setActiva(i)}
              >
                <span className="ui-sugerencias__texto">{s.texto}</span>
                {s.detalle && <span className="ui-sugerencias__detalle">{s.detalle}</span>}
              </li>
            ))}
          </ul>
        )}
      </span>
      {error ? <span className="ui-campo__error">{error}</span> : ayuda && <span className="ui-campo__ayuda">{ayuda}</span>}
    </label>
  );
}

/** Resultado de una comprobación en vivo bajo un campo (p. ej. si un correo está libre): girando mientras consulta, visto si sirve. */
export function Comprobacion({ estado, children }: { estado: "comprobando" | "ok"; children: ReactNode }) {
  return (
    <span className={clases("ui-comprobacion", estado === "ok" && "ui-comprobacion--ok")} role="status">
      {estado === "comprobando" ? (
        <span className="ui-giro ui-giro--s" aria-hidden />
      ) : (
        <svg className="ui-visto ui-visto--s" viewBox="0 0 24 24" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {children}
    </span>
  );
}

// ---------- Área de texto ----------

/** Como CampoTexto pero de varias líneas. `ayuda` va debajo (un contador, una nota) y deja paso al error. */
export function AreaTexto({ etiqueta, valor, onCambio, filas = 4, obligatorio, error, placeholder, ayuda, id, disabled }: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  filas?: number;
  obligatorio?: boolean;
  error?: string;
  placeholder?: string;
  ayuda?: ReactNode;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <label className={clases("ui-campo", error && "ui-campo--error")}>
      <span className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </span>
      <textarea
        disabled={disabled}
        id={id}
        className="ui-input ui-area"
        rows={filas}
        value={valor}
        placeholder={placeholder}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={!!error}
        aria-required={obligatorio}
      />
      {ayuda && <span className="ui-campo__ayuda">{ayuda}</span>}
      {error && <span className="ui-campo__error">{error}</span>}
    </label>
  );
}

// ---------- Casillas (varias opciones a la vez) ----------

/** Opciones que se prenden y apagan, como etiquetas. Para elegir uno o más (canales, días…). */
export function CampoCasillas<T extends string>({ etiqueta, opciones, valor, onCambio, obligatorio, error }: {
  etiqueta: string;
  opciones: { valor: T; etiqueta: ReactNode }[];
  valor: T[];
  onCambio: (v: T[]) => void;
  obligatorio?: boolean;
  error?: string;
}) {
  return (
    <fieldset className={clases("ui-campo", "ui-casillas", error && "ui-campo--error")}>
      <legend className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </legend>
      <div className="ui-casillas__opciones">
        {opciones.map((o) => (
          <label key={o.valor} className="ui-casilla">
            <input
              type="checkbox"
              className="ui-casilla__input"
              checked={valor.includes(o.valor)}
              onChange={(e) => onCambio(e.target.checked ? [...valor, o.valor] : valor.filter((v) => v !== o.valor))}
              aria-invalid={!!error}
              aria-required={obligatorio}
            />
            <span className="ui-casilla__texto">{o.etiqueta}</span>
          </label>
        ))}
      </div>
      {error && <span className="ui-campo__error">{error}</span>}
    </fieldset>
  );
}

// ---------- Archivo ----------

const tamanoArchivo = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

/**
 * Zona para soltar o elegir un archivo. El input real queda oculto a la vista pero enfocable (se enfoca con su `id`),
 * así el formulario puede llevar el foco al primer campo inválido.
 */
export function ZonaArchivo({ etiqueta, archivo, onArchivo, onRechazo, aceptar, ayuda, obligatorio, error, id }: {
  etiqueta: string;
  archivo: File | null;
  onArchivo: (f: File | null) => void;
  /** Se llama con un archivo que no tiene una de las extensiones de `aceptar` (soltar ignora `accept`). */
  onRechazo?: (f: File) => void;
  /** Extensiones aceptadas, como en `accept`: ".csv,.xlsx". */
  aceptar?: string;
  ayuda?: ReactNode;
  obligatorio?: boolean;
  error?: string;
  id?: string;
}) {
  const [encima, setEncima] = useState(false);
  const idPropio = useId();
  const idInput = id ?? idPropio;
  const elegir = (f: File | undefined) => {
    if (!f) return;
    const extensiones = (aceptar ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (extensiones.length && !extensiones.some((e) => f.name.toLowerCase().endsWith(e))) onRechazo?.(f);
    else onArchivo(f);
  };
  return (
    <div className={clases("ui-campo", error && "ui-campo--error")}>
      <span className="ui-campo__etiqueta">
        {etiqueta}
        {obligatorio && <span className="ui-campo__obligatorio"> *</span>}
      </span>
      <label
        htmlFor={idInput}
        className={clases("ui-archivo", encima && "ui-archivo--encima", archivo && "ui-archivo--lleno")}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={(e) => {
          // Pasar sobre el texto o el ícono dispara "leave" en la zona: solo cuenta si de verdad sale.
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          elegir(e.dataTransfer.files[0]);
        }}
      >
        <input
          id={idInput}
          className="ui-archivo__input"
          type="file"
          accept={aceptar}
          aria-invalid={!!error}
          aria-required={obligatorio}
          onChange={(e) => {
            elegir(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {encima ? (
          <svg className="ui-archivo__icono ui-archivo__icono--soltar" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3v11M7.5 9.5 12 14l4.5-4.5" />
            <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
          </svg>
        ) : (
          <svg className="ui-archivo__icono" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
          </svg>
        )}
        {encima ? (
          <span className="ui-archivo__texto">
            <strong>Suéltalo para cargarlo</strong>
            {ayuda && <span>{ayuda}</span>}
          </span>
        ) : archivo ? (
          <span className="ui-archivo__texto">
            <strong>{archivo.name}</strong>
            <span>{tamanoArchivo(archivo.size)} · clic para cambiarlo</span>
          </span>
        ) : (
          <span className="ui-archivo__texto">
            <strong>Suelta el archivo aquí o haz clic para elegirlo</strong>
            {ayuda && <span>{ayuda}</span>}
          </span>
        )}
      </label>
      {error && <span className="ui-campo__error">{error}</span>}
    </div>
  );
}

// ---------- Pasos de un proceso ----------

export interface Paso {
  id: string;
  titulo: ReactNode;
  detalle?: ReactNode;
  /** Cifra que cuenta desde 0 cuando el paso termina. */
  cifra?: number;
  hecho: boolean;
}

/** Cuenta desde 0 hasta `valor` al montarse (con NumeroAnimado). */
function Contador({ valor }: { valor: number }) {
  const [v, setV] = useState(0);
  useEffect(() => setV(valor), [valor]);
  return <NumeroAnimado valor={v} formato={(n) => new Intl.NumberFormat("es-CO").format(n)} />;
}

/** Lista de pasos que van apareciendo: gira mientras corre y queda con un visto bueno al terminar. */
export function Pasos({ pasos, etiqueta }: { pasos: Paso[]; etiqueta: string }) {
  return (
    <ol className="ui-pasos" aria-label={etiqueta} aria-live="polite">
      {pasos.map((p) => (
        <li key={p.id} className="ui-paso">
          {p.hecho ? (
            <svg className="ui-visto" viewBox="0 0 24 24" aria-label="hecho">
              <path d="M5 12.5 10 17l9-10" />
            </svg>
          ) : (
            <span className="ui-giro" aria-label="en curso" />
          )}
          <span>
            {p.titulo}
            {p.detalle && <span className="ui-paso__detalle">{p.detalle}</span>}
          </span>
          {p.cifra !== undefined && p.hecho && (
            <span className="ui-paso__cifra">
              <Contador valor={p.cifra} />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

// ---------- Aviso ----------

/** Mensaje en línea tras una acción: guardado (ok), error o información. Los errores se anuncian al lector de pantalla. */
export function Aviso({ tipo = "info", children }: { tipo?: "ok" | "error" | "info"; children: ReactNode }) {
  return (
    <p className={clases("ui-aviso", `ui-aviso--${tipo}`, "ui-aparecer")} role={tipo === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}

// ---------- Insignia de IA ----------

/**
 * De dónde salió un texto: redactado con QVAC o por la plantilla de respaldo. QVAC corre en un servidor de inferencia
 * propio (el de la entidad o, en el reto, el que presta la organización), nunca en una nube de pago; por eso la insignia
 * dice "QVAC" y no "local". Las cifras nunca las pone la IA: salen del motor.
 */
export function InsigniaIA({ fuente, modelo, equipo, onClick }: { fuente: "qvac" | "plantilla"; modelo?: string; equipo?: string; onClick?: () => void }) {
  const texto = fuente === "qvac" ? ["IA · QVAC", modelo, equipo].filter(Boolean).join(" · ") : "Plantilla";
  const titulo = fuente === "qvac" ? "Redactado con QVAC, un modelo abierto en un servidor de inferencia propio (no una nube de pago). Las cifras salen del motor de Cauce, no de la IA." : "QVAC no respondió: texto de plantilla con las mismas cifras.";
  const contenido = (
    <>
      {fuente === "qvac" ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="5" y="5" width="14" height="14" rx="2" />
          <path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4" />
        </svg>
      ) : (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />
        </svg>
      )}
      {texto}
    </>
  );
  const clase = clases("ui-insignia-ia", fuente === "plantilla" && "ui-insignia-ia--plantilla");
  return onClick ? (
    <button type="button" className={clase} title={titulo} onClick={onClick}>
      {contenido}
    </button>
  ) : (
    <span className={clase} title={titulo}>
      {contenido}
    </span>
  );
}
