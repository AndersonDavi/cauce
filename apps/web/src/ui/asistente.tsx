// Asistente: botón flotante con la mascota y panel de chat (solo presentación; quien lo usa decide qué responder).
// Basado en el chat de soporte de Mackia: bienvenida con preguntas sugeridas, puntos de "escribiendo", texto que
// aparece de a poco, insignia de dónde salió la respuesta, herramientas usadas y botones de acción.

import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Mascota, type EstadoMascota } from "./mascota";
import { InsigniaIA } from "./componentes";
import { Formula } from "./formula";
import { EntradaMensaje, PensandoIA, TextoEnVivo, useSeguirFinal } from "./animaciones-chat";

export interface MensajeChat {
  id: string;
  de: "usuario" | "asistente";
  texto: string;
  fuente?: "qvac" | "plantilla";
  herramientas?: { nombre: string; resumen: string }[];
  acciones?: { etiqueta: string; ruta: string }[];
  error?: boolean;
}

/** Negritas (**así**) dentro de una línea. */
function enLinea(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*)/g).map((parte, i) => (parte.startsWith("**") && parte.endsWith("**") ? <strong key={i}>{parte.slice(2, -2)}</strong> : <Fragment key={i}>{parte}</Fragment>));
}

/** Markdown mínimo y seguro (sin innerHTML): párrafos, listas con "- " y listas numeradas "1. ". */
function Texto({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: { tipo: "ul" | "ol"; items: string[] } | null = null;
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
  for (const linea of texto.split("\n")) {
    // Fórmula en bloque: "$$R = 100 × A × …$$" (mientras se escribe puede faltar el cierre).
    if (linea.startsWith("$$")) {
      cerrar();
      const formula = linea.replace(/^\$\$|\$\$$/g, "").trim();
      if (formula) bloques.push(<Formula key={bloques.length} texto={formula} />);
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
  return <>{bloques}</>;
}

export function BotonAsistente({ abierto, onClick, estado, aviso }: { abierto: boolean; onClick: () => void; estado: EstadoMascota; aviso?: string }) {
  return (
    <button type="button" className="ui-asistente__boton" aria-expanded={abierto} aria-label={abierto ? "Cerrar el asistente" : "Abrir el asistente de Cauce"} onClick={onClick}>
      <Mascota estado={estado} tamano={36} />
      {aviso && !abierto && <span className="ui-asistente__globo">{aviso}</span>}
    </button>
  );
}

export function PanelAsistente({ nombre, mensajes, pensando, sugerencias, fuente, onEnviar, onAccion, onCerrar, onReiniciar, alerta }: {
  nombre: string;
  mensajes: MensajeChat[];
  pensando: boolean;
  sugerencias: string[];
  /** De dónde salen las respuestas (para la insignia de la cabecera). */
  fuente: "qvac" | "plantilla";
  onEnviar: (texto: string) => void;
  onAccion: (ruta: string) => void;
  onCerrar: () => void;
  onReiniciar: () => void;
  alerta?: boolean;
}) {
  const [borrador, setBorrador] = useState("");
  const [escribiendo, setEscribiendo] = useState<string | null>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const ultimo = mensajes[mensajes.length - 1];

  // El chat baja solo mientras se escribe, salvo que la persona haya subido a leer (animaciones del chat de Cashew).
  const { alCrecer, volverAlFinal } = useSeguirFinal(scroll);
  // Los mensajes que ya estaban al abrir el panel no vuelven a entrar con animación.
  const previos = useRef(new Set(mensajes.map((m) => m.id)));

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
    <section className="ui-asistente" role="dialog" aria-label={`Asistente ${nombre}`}>
      <header className="ui-asistente__cabecera">
        <Mascota estado={estado} tamano={36} />
        <div className="ui-asistente__titulo">
          <strong>{nombre}</strong>
          <span>{pensando ? "Pensando…" : escribiendo ? "Escribiendo…" : alerta ? "Hay una alerta de lluvia activa" : "Responde con las cifras del plan"}</span>
        </div>
        {mensajes.length > 0 && (
          <button type="button" className="ui-asistente__icono" title="Nueva conversación" aria-label="Nueva conversación" onClick={onReiniciar}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />
            </svg>
          </button>
        )}
        <button type="button" className="ui-asistente__icono" title="Cerrar" aria-label="Cerrar el asistente" onClick={onCerrar}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div className="ui-asistente__cuerpo" ref={scroll}>
        {mensajes.length === 0 && (
          <div className="ui-asistente__bienvenida">
            <Mascota estado={alerta ? "alerta" : "reposo"} tamano={72} />
            <p className="ui-asistente__saludo">Hola, soy {nombre}.</p>
            <p className="ui-asistente__nota">Te respondo con las cifras del plan y los datos vigentes, y te ayudo a usar la app. Las cifras salen del motor, no de la IA.</p>
            <InsigniaIA fuente={fuente} />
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
                  {escribiendo !== m.id && (m.herramientas?.length || m.fuente) && (
                    <div className="ui-chat__pie">
                      {m.fuente && <InsigniaIA fuente={m.fuente} />}
                      {m.herramientas?.map((h) => (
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
            <div className="ui-chat__fila">
              <PensandoIA etiqueta="Pensando…" tamano={28} />
            </div>
          )}
        </div>

        {!pensando && !escribiendo && (mensajes.length === 0 || ultimo?.de === "asistente") && (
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
