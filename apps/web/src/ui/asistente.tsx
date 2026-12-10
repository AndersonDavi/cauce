// Asistente: botón flotante con la mascota y panel de chat (solo presentación; quien lo usa decide qué responder).
// Basado en el chat de soporte de Mackia: bienvenida con preguntas sugeridas, puntos de "escribiendo", texto que
// aparece de a poco, insignia de dónde salió la respuesta, herramientas usadas y botones de acción.

import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Mascota, type EstadoMascota } from "./mascota";
import { NOMBRE_ASISTENTE } from "./nombre-asistente";
import { BotonCerrar, Esqueleto, InsigniaIA } from "./componentes";
import { bloqueMatematico, conMatematicas, Latex, prepararMatematicas } from "./formula";
import { BarraPesos, EscalaCortes } from "./graficas-chat";
import { EntradaMensaje, PensandoIA, TextoEnVivo, useSeguirFinal } from "./animaciones-chat";

/** Panel "IA · QVAC": qué modelo responde, dónde corre y qué tan rápido (quien usa el chat arma las filas). */
export interface InfoIA {
  cargando: boolean;
  /** «IA local · QVAC» o «IA por API · QVAC», según dónde corra el servidor. */
  titulo?: string;
  filas: { etiqueta: string; valor: string }[];
  nota: string;
}

function TarjetaIA({ info, onCerrar }: { info: InfoIA; onCerrar: () => void }) {
  return (
    <section className="ui-ia-estado ui-aparecer" aria-label={info.titulo ?? "IA · QVAC"}>
      <div className="ui-ia-estado__cab">
        <strong>{info.titulo ?? "IA · QVAC"}</strong>
        <BotonCerrar onClick={onCerrar} etiqueta="Cerrar el estado de la IA" />
      </div>
      {info.cargando ? (
        <div aria-busy>
          <Esqueleto alto={14} />
          <Esqueleto alto={14} ancho="70%" />
          <Esqueleto alto={14} ancho="80%" />
        </div>
      ) : (
        <dl className="ui-ia-estado__datos">
          {info.filas.map((f) => (
            <div key={f.etiqueta}>
              <dt>{f.etiqueta}</dt>
              <dd>{f.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="ui-ia-estado__nota">{info.nota}</p>
    </section>
  );
}

export interface MensajeChat {
  id: string;
  de: "usuario" | "asistente";
  texto: string;
  fuente?: "qvac" | "plantilla";
  herramientas?: { nombre: string; resumen: string }[];
  acciones?: { etiqueta: string; ruta: string }[];
  error?: boolean;
  /** Cuánto tardó la respuesta, en milisegundos: desde que se envió la pregunta hasta que llegó. */
  ms?: number;
}

/** Un tiempo legible: «850 ms», «12,35 s», «1 min 12 s» o «1 h 05 min». */
export function duracion(ms: number, decimales = 2): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(decimales).replace(".", ",")} s`;
  const total = Math.round(s);
  if (total < 3600) return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
  const min = Math.round(total / 60);
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** Cronómetro en vivo mientras Tino piensa: se refresca cada décima. */
function Cronometro({ desde }: { desde: number }) {
  const [ahora, setAhora] = useState(() => performance.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(performance.now()), 100);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, ahora - desde);
  const s = ms / 1000;
  const texto = duracion(Math.max(ms, 1000), 1);
  return (
    <span className="ui-chat__cronometro" aria-hidden>
      {texto}
    </span>
  );
}

function Reloj() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2M10 2h4" />
    </svg>
  );
}

/** Código en línea (`así`) y matemáticas en línea ($w_f$) dentro de un trozo de texto. */
function codigoYMatematicas(t: string): ReactNode[] {
  return conMatematicas(t, (plano) =>
    plano.split(/(`[^`]+`)/g).map((parte, i) =>
      parte.length > 1 && parte.startsWith("`") && parte.endsWith("`") ? (
        <code key={i} className="ui-chat__codigo-linea">
          {parte.slice(1, -1)}
        </code>
      ) : (
        <Fragment key={i}>{parte}</Fragment>
      ),
    ),
  );
}

/**
 * Negritas (**así**), código en línea y matemáticas en línea dentro de una línea. La negrita se separa primero, para
 * que una fórmula en negrita (**$V_s$**) no deje los asteriscos a la vista.
 */
export function enLinea(t: string): ReactNode[] {
  return t.split(/(\*\*[^*\n]+?\*\*)/g).map((parte, i) =>
    parte.length > 4 && parte.startsWith("**") && parte.endsWith("**") ? (
      <strong key={i}>{codigoYMatematicas(parte.slice(2, -2))}</strong>
    ) : (
      <Fragment key={i}>{codigoYMatematicas(parte)}</Fragment>
    ),
  );
}

/**
 * Gráfica dentro de una respuesta, en su propia línea: [[escala:20,35,50]] (cortes de nivel, con el puntaje como
 * cuarto número opcional) o [[pesos:0.5,0.5]] (pesos wf / ws). Mientras se escribe, una marca a medias no se muestra.
 */
function grafica(linea: string): ReactNode | undefined {
  if (!linea.startsWith("[[")) return undefined;
  const m = /^\[\[(escala|pesos):([\d.,\s]+)\]\]$/.exec(linea.trim());
  if (!m) return null;
  const n = m[2]!.split(",").map(Number);
  if (m[1] === "escala") return <EscalaCortes medio={n[0]} alto={n[1]} critico={n[2]} valor={n[3]} />;
  return (
    <BarraPesos
      partes={[
        { etiqueta: "Física (wf)", valor: n[0] ?? 0.5 },
        { etiqueta: "Social (ws)", valor: n[1] ?? 0.5 },
      ]}
    />
  );
}

/** Markdown mínimo y seguro (sin innerHTML): párrafos, listas, fórmulas LaTeX ($$…$$ y $…$) y gráficas [[…]]. */
function Texto({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: { tipo: "ul" | "ol"; items: string[] } | null = null;
  // Bloque de código entre ``` (con o sin lenguaje); a medio escribir se muestra lo que va llegando.
  let codigo: string[] | null = null;
  const cerrarCodigo = () => {
    if (!codigo) return;
    bloques.push(
      <pre key={bloques.length} className="ui-chat__codigo">
        <code>{codigo.join("\n")}</code>
      </pre>,
    );
    codigo = null;
  };
  const cerrar = () => {
    if (!lista) return;
    const Etiqueta = lista.tipo;
    bloques.push(
      <Etiqueta key={bloques.length} className="ui-chat__lista">
        {lista.items.map((it, i) => (
          <li key={i}>{enLinea(it)}</li>
        ))}
      </Etiqueta>,
    );
    lista = null;
  };
  // Junta los bloques $$…$$ / \[…\] de varias líneas en una y oculta el que todavía se está escribiendo.
  for (const linea of prepararMatematicas(texto).split("\n")) {
    if (linea.trimStart().startsWith("```")) {
      if (codigo) cerrarCodigo();
      else {
        cerrar();
        codigo = [];
      }
      continue;
    }
    if (codigo) {
      codigo.push(linea);
      continue;
    }
    // Fórmula LaTeX en bloque ("$$R = 100 \times A$$"); a medio escribir (sin el cierre) todavía no se muestra.
    if (linea.trimStart().startsWith("$$")) {
      cerrar();
      const latex = bloqueMatematico(linea);
      if (latex) bloques.push(<Latex key={bloques.length} texto={latex} bloque />);
      continue;
    }
    const g = grafica(linea);
    if (g !== undefined) {
      cerrar();
      if (g) bloques.push(<div key={bloques.length} className="ui-chat__grafica">{g}</div>);
      continue;
    }
    const ul = /^- (.*)/.exec(linea);
    const ol = /^\d+\. (.*)/.exec(linea);
    if (ul || ol) {
      const tipo = ul ? "ul" : "ol";
      if (lista && lista.tipo !== tipo) cerrar();
      lista ??= { tipo, items: [] };
      lista.items.push((ul ?? ol)![1]!);
    } else {
      cerrar();
      if (linea.trim()) bloques.push(<p key={bloques.length}>{enLinea(linea)}</p>);
    }
  }
  cerrar();
  cerrarCodigo();
  return <>{bloques}</>;
}

export function BotonAsistente({ abierto, onClick, estado, aviso }: { abierto: boolean; onClick: () => void; estado: EstadoMascota; aviso?: string }) {
  return (
    <button type="button" className="ui-asistente__boton" aria-expanded={abierto} aria-label={abierto ? "Cerrar el asistente" : `Abrir el chat con ${NOMBRE_ASISTENTE}`} onClick={onClick}>
      <Mascota estado={estado} tamano={32} />
      {aviso && !abierto && <span className="ui-asistente__globo">{aviso}</span>}
    </button>
  );
}

export function PanelAsistente({ nombre = NOMBRE_ASISTENTE, mensajes, pensando, sugerencias, fuente, onEnviar, onAccion, onCerrar, onReiniciar, alerta, saliendo, conversacion, conversaciones = [], onAbrirConversacion, onBorrarConversacion, infoIA, onVerIA, pensandoDesde }: {
  nombre?: string;
  mensajes: MensajeChat[];
  pensando: boolean;
  /** performance.now() de cuando se envió la pregunta: alimenta el cronómetro mientras piensa. */
  pensandoDesde?: number | null;
  sugerencias: string[];
  /** De dónde salen las respuestas (para la insignia de la cabecera). */
  fuente: "qvac" | "plantilla";
  onEnviar: (texto: string) => void;
  onAccion: (ruta: string) => void;
  onCerrar: () => void;
  onReiniciar: () => void;
  alerta?: boolean;
  /** Se está cerrando: el panel vuelve al botón con animación. */
  saliendo?: boolean;
  /** Conversación abierta: al cambiar, sus mensajes se muestran quietos (sin volver a escribirse). */
  conversacion?: string;
  /** Conversaciones guardadas, la más reciente primero. */
  conversaciones?: { id: string; titulo: string; fecha: string }[];
  onAbrirConversacion?: (id: string) => void;
  onBorrarConversacion?: (id: string) => void;
  /** Estado del modelo para el panel que abre la insignia "IA · QVAC". */
  infoIA?: InfoIA;
  onVerIA?: () => void;
}) {
  const [borrador, setBorrador] = useState("");
  const [verIA, setVerIA] = useState(false);
  const abrirIA = infoIA
    ? () => {
        if (!verIA) onVerIA?.();
        setVerIA(!verIA);
      }
    : undefined;
  const [escribiendo, setEscribiendo] = useState<string | null>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const ultimo = mensajes[mensajes.length - 1];

  // El chat baja solo mientras se escribe, salvo que la persona haya subido a leer (animaciones del chat de Cashew).
  const { alCrecer, volverAlFinal } = useSeguirFinal(scroll);
  // Los mensajes que ya estaban al abrir el panel no vuelven a entrar con animación.
  const previos = useRef(new Set(mensajes.map((m) => m.id)));
  const conversacionVista = useRef(conversacion);
  if (conversacionVista.current !== conversacion) {
    conversacionVista.current = conversacion;
    previos.current = new Set(mensajes.map((m) => m.id));
  }
  const [verLista, setVerLista] = useState(false);

  // La última respuesta aparece de a poco (la mascota "habla" mientras tanto).
  useEffect(() => {
    if (ultimo?.de === "asistente" && !ultimo.error && !previos.current.has(ultimo.id)) setEscribiendo(ultimo.id);
  }, [ultimo?.id, ultimo?.de, ultimo?.error]);
  useEffect(() => {
    alCrecer();
  }, [mensajes.length, pensando, alCrecer]);
  useEffect(() => caja.current?.focus(), []);

  const estado: EstadoMascota = pensando ? "pensando" : escribiendo ? "hablando" : alerta ? "alerta" : "reposo";
  const enviar = (t: string) => {
    const limpio = t.trim();
    if (!limpio || pensando) return;
    onEnviar(limpio);
    setBorrador("");
    volverAlFinal();
  };
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enviar(borrador);
    } else if (e.key === "Escape") onCerrar();
  };

  return (
    <section className={saliendo ? "ui-asistente ui-asistente--saliendo" : "ui-asistente"} role="dialog" aria-label={`Asistente ${nombre}`}>
      <header className="ui-asistente__cabecera">
        <Mascota estado={estado} tamano={32} />
        <div className="ui-asistente__titulo">
          <strong>{nombre}</strong>
          <span>{pensando ? "Pensando…" : escribiendo ? "Escribiendo…" : alerta ? "Hay una alerta de lluvia activa" : "Responde con las cifras del plan"}</span>
        </div>
        {conversaciones.length > 0 && (
          <button
            type="button"
            className="ui-asistente__icono"
            title="Conversaciones"
            aria-label="Conversaciones guardadas"
            aria-pressed={verLista}
            onClick={() => setVerLista(!verLista)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 12a9 9 0 1 0 2.6-6.4M3 4v4h4M12 7v5l3 2" />
            </svg>
          </button>
        )}
        {(mensajes.length > 0 || verLista) && (
          <button
            type="button"
            className="ui-asistente__icono"
            title="Nueva conversación"
            aria-label="Nueva conversación"
            onClick={() => {
              setVerLista(false);
              onReiniciar();
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
            </svg>
          </button>
        )}
        <button type="button" className="ui-asistente__icono" title="Cerrar" aria-label="Cerrar el asistente" onClick={onCerrar}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      {verLista && (
        <div className="ui-asistente__cuerpo ui-asistente__conversaciones">
          <p className="ui-asistente__conversaciones-titulo">Conversaciones guardadas en este navegador</p>
          <ul>
            {conversaciones.map((x) => (
              <li key={x.id} className={x.id === conversacion ? "ui-asistente__conversacion ui-asistente__conversacion--actual" : "ui-asistente__conversacion"}>
                <button
                  type="button"
                  className="ui-asistente__conversacion-abrir"
                  onClick={() => {
                    onAbrirConversacion?.(x.id);
                    setVerLista(false);
                  }}
                >
                  <strong>{x.titulo}</strong>
                  <span>{x.fecha}</span>
                </button>
                <button type="button" className="ui-asistente__icono" title="Borrar" aria-label={`Borrar la conversación «${x.titulo}»`} onClick={() => onBorrarConversacion?.(x.id)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="ui-asistente__cuerpo" ref={scroll} hidden={verLista}>
        {verIA && infoIA && <TarjetaIA info={infoIA} onCerrar={() => setVerIA(false)} />}
        {mensajes.length === 0 && (
          <div className="ui-asistente__bienvenida">
            <Mascota estado={alerta ? "alerta" : "reposo"} tamano={72} />
            <p className="ui-asistente__saludo">Hola, soy {nombre}.</p>
            <p className="ui-asistente__nota">Te respondo con las cifras del plan y los datos vigentes, y te ayudo a usar la app. Las cifras salen del motor, no de la IA.</p>
            <InsigniaIA fuente={fuente} onClick={abrirIA} />
          </div>
        )}

        <div className="ui-asistente__log" role="log" aria-live="polite">
          {mensajes.map((m) => {
            const fila =
              m.de === "usuario" ? (
              <div className="ui-chat__fila ui-chat__fila--usuario">
                <div className="ui-chat__burbuja ui-chat__burbuja--usuario">{m.texto}</div>
              </div>
            ) : (
              <div className="ui-chat__fila">
                <div className={`ui-chat__burbuja${m.error ? " ui-chat__burbuja--error" : ""}`}>
                  {escribiendo === m.id ? (
                    <TextoEnVivo
                      texto={m.texto}
                      // Una negrita a medio escribir se cierra para que no se vean los "**".
                      pintar={(visible) => <Texto texto={(visible.match(/\*\*/g)?.length ?? 0) % 2 ? `${visible}**` : visible} />}
                      alCrecer={alCrecer}
                      alTerminar={() => setEscribiendo(null)}
                    />
                  ) : (
                    <Texto texto={m.texto} />
                  )}
                  {escribiendo !== m.id && (m.herramientas?.length || m.fuente || m.ms != null) && (
                    <div className="ui-chat__pie">
                      {m.fuente && <InsigniaIA fuente={m.fuente} onClick={abrirIA} />}
                      {m.ms != null && (
                        <span className="ui-chat__tiempo" title="Desde que enviaste la pregunta hasta que llegó la respuesta">
                          <Reloj />
                          {duracion(m.ms)}
                        </span>
                      )}
                      {/* El modelo puede llamar la misma herramienta varias veces: se muestra una sola. */}
                      {m.herramientas?.filter((h, i, todas) => todas.findIndex((x) => x.nombre === h.nombre) === i).map((h) => (
                        <span key={h.nombre} className="ui-chat__herramienta" title={h.resumen}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                            <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />
                          </svg>
                          {h.nombre}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {escribiendo !== m.id && !!m.acciones?.length && (
                  <div className="ui-chat__acciones">
                    {m.acciones.map((a) => (
                      <button key={a.ruta + a.etiqueta} type="button" className="ui-chat__accion" onClick={() => onAccion(a.ruta)}>
                        {a.etiqueta}
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                          <path d="M5 12h14M13 6l6 6-6 6" />
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
            return previos.current.has(m.id) ? (
              <div key={m.id}>{fila}</div>
            ) : (
              <EntradaMensaje key={m.id} deUsuario={m.de === "usuario"}>
                {fila}
              </EntradaMensaje>
            );
          })}
          {pensando && (
            <div className="ui-chat__fila ui-chat__fila--pensando">
              <PensandoIA etiqueta="Pensando…" tamano={34} />
              {pensandoDesde != null && <Cronometro desde={pensandoDesde} />}
            </div>
          )}
        </div>

        {!pensando && !escribiendo && (mensajes.length === 0 || ultimo?.de === "asistente") && sugerencias.length > 0 && (
          <div className="ui-asistente__sugerencias" role="group" aria-label="Preguntas sugeridas">
            {sugerencias.map((s) => (
              <button key={s} type="button" className="ui-asistente__sugerencia" onClick={() => enviar(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        className="ui-asistente__caja"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(borrador);
        }}
      >
        <textarea
          ref={caja}
          rows={1}
          value={borrador}
          maxLength={500}
          placeholder="Pregúntale al plan…"
          aria-label="Escribe tu pregunta"
          onChange={(e) => setBorrador(e.target.value)}
          onKeyDown={tecla}
        />
        <button type="submit" className="ui-asistente__enviar" disabled={!borrador.trim() || pensando} aria-label="Enviar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>
    </section>
  );
}
