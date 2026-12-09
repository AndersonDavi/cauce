// Asistente de Cauce: botón flotante con la mascota y chat. Pregunta con el contexto de la app (plan, indicadores,
// cargas) y abre las acciones dentro de la app. Solo para funcionarios.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BotonAsistente, PanelAsistente, type MensajeChat } from "../ui";
import { accionesDeTexto, preguntar, sugerenciasSiguientes } from "../api/asistente";
import { MODO } from "../api/cliente";
import { useCauce } from "../estado/cauce";
import { useRuta } from "../estado/ruta";

let siguiente = 0;
// Únicos también entre recargas: la conversación se guarda y vuelve con sus ids.
const nuevoId = () => `m${Date.now().toString(36)}${++siguiente}`;

// Las conversaciones se guardan en el navegador, por usuario, y sobreviven a recargar la página o cerrar el chat. "Nueva
// conversación" deja la actual en la lista de conversaciones, de donde se puede reabrir o borrar. Al servidor solo van los
// últimos mensajes de la conversación abierta como contexto.
const GUARDADOS = 60; // mensajes por conversación
const CONVERSACIONES = 20;
const CONTEXTO = 10;
interface Conversacion {
  id: string;
  actualizada: number;
  mensajes: MensajeChat[];
}
interface Chats {
  llave: string;
  actual: string;
  lista: Conversacion[];
}
const llaveChats = (usuario: string) => `cauce.chats.${usuario || "prueba"}`;
function leerChats(llave: string): Chats {
  try {
    const d = JSON.parse(localStorage.getItem(llave) ?? "null") as Omit<Chats, "llave"> | null;
    if (d && Array.isArray(d.lista)) return { llave, actual: d.actual ?? nuevoId(), lista: d.lista };
  } catch {
    // guardado ilegible: se empieza de cero
  }
  return { llave, actual: nuevoId(), lista: [] };
}
const tituloDe = (c: Conversacion) => {
  const t = c.mensajes.find((m) => m.de === "usuario")?.texto ?? "Conversación";
  return t.length > 60 ? `${t.slice(0, 58)}…` : t;
};
const fechaDe = (ms: number) => new Date(ms).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Asistente() {
  const c = useCauce();
  const [ruta] = useRuta();
  const [abierto, setAbierto] = useState(false);
  const llave = llaveChats(c.sesion?.usuario ?? "");
  // Las conversaciones van junto con la llave de su usuario: si entra otro en el mismo navegador, se leen las suyas.
  const [chats, setChats] = useState<Chats>(() => leerChats(llave));
  if (chats.llave !== llave) setChats(leerChats(llave));
  const actual = chats.actual;
  const mensajes = useMemo(() => (chats.llave === llave ? (chats.lista.find((x) => x.id === actual)?.mensajes ?? []) : []), [chats, llave, actual]);
  /** Cambia los mensajes de una conversación (la crea si es nueva). Va por id: una respuesta que llega tarde cae en la suya. */
  const setMensajesDe = useCallback((id: string, f: (ms: MensajeChat[]) => MensajeChat[]) => {
    setChats((ch) => {
      const previa = ch.lista.find((x) => x.id === id);
      const nueva: Conversacion = { id, actualizada: Date.now(), mensajes: f(previa?.mensajes ?? []).slice(-GUARDADOS) };
      const lista = [nueva, ...ch.lista.filter((x) => x.id !== id)].filter((x) => x.mensajes.length).slice(0, CONVERSACIONES);
      return { ...ch, lista };
    });
  }, []);
  useEffect(() => {
    localStorage.setItem(chats.llave, JSON.stringify({ actual: chats.actual, lista: chats.lista }));
  }, [chats]);
  const nuevaConversacion = () => setChats((ch) => ({ ...ch, actual: nuevoId() }));
  const abrirConversacion = (id: string) => setChats((ch) => ({ ...ch, actual: id }));
  const borrarConversacion = (id: string) =>
    setChats((ch) => ({ ...ch, lista: ch.lista.filter((x) => x.id !== id), actual: ch.actual === id ? nuevoId() : ch.actual }));
  const conversaciones = chats.lista.map((x) => ({ id: x.id, titulo: tituloDe(x), fecha: fechaDe(x.actualizada) }));
  const [pensando, setPensando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  // En ventanas angostas no caben el chat y la ficha de un inmueble: al elegir un inmueble el chat se guarda (la conversación
  // sigue ahí al reabrirlo). En pantallas anchas conviven: la ficha se corre a la izquierda del chat.
  const cerrar = useCallback(() => {
    setSaliendo(true);
    window.setTimeout(() => {
      setAbierto(false);
      setSaliendo(false);
    }, 260);
  }, []);
  // Y al revés: abrir el chat en una ventana angosta guarda la ficha del inmueble. Nunca quedan uno encima del otro.
  // La ficha que estaba abierta al abrir el chat sigue siendo el tema aunque se cierre para dejarle espacio.
  const fichaAlAbrir = useRef<string | null>(null);
  const abrir = useCallback(() => {
    fichaAlAbrir.current = c.seleccion;
    if (c.seleccion && window.innerWidth < 1280) c.seleccionar(null);
    setAbierto(true);
  }, [c]);
  useEffect(() => {
    if (c.seleccion && abierto && window.innerWidth < 1280) cerrar();
    // Solo al elegir un inmueble: no debe volver a cerrarlo si la persona reabre el chat con la ficha puesta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.seleccion]);
  // Las sugerencias se renuevan con cada respuesta: no repiten lo ya preguntado y siguen el hilo de la última.
  const sugerencias = useMemo(() => {
    const ultima = [...mensajes].reverse().find((m) => m.de === "asistente");
    return sugerenciasSiguientes(mensajes.filter((m) => m.de === "usuario").map((m) => m.texto), ultima?.herramientas?.[0]?.nombre);
  }, [mensajes]);

  const enviar = useCallback(
    async (texto: string) => {
      if (!c.datos) return;
      const historial = mensajes.filter((m) => !m.error).slice(-CONTEXTO).map((m) => ({ de: m.de, texto: m.texto }));
      const conversacion = actual;
      const setMensajes = (f: (ms: MensajeChat[]) => MensajeChat[]) => setMensajesDe(conversacion, f);
      setMensajes((ms) => [...ms, { id: nuevoId(), de: "usuario", texto }]);
      setPensando(true);
      try {
        // La pantalla va con la pregunta (el servidor la pone en el prompt): la vista y, si hay una ficha abierta, su
        // inmueble, para que "¿por qué está en crítico?" sepa de cuál se habla. Solo el código: nada del hogar.
        const vista = [ruta, (c.seleccion ?? fichaAlAbrir.current) ? `ficha de ${c.seleccion ?? fichaAlAbrir.current}` : null].filter(Boolean).join(" · ").slice(0, 40);
        const r = await preguntar(texto, historial, vista, {
          simulacion: c.simulacion,
          presupuesto: c.presupuesto,
          parametros: c.parametros,
          resultados: c.resultados,
          inmueblePorId: c.inmueblePorId,
          zonas: c.datos.zonas,
          historial: c.historial,
          vigentes: c.vigentes,
        });
        setMensajes((ms) => [...ms, { id: nuevoId(), de: "asistente", texto: r.texto, fuente: r.fuente, herramientas: r.herramientas, acciones: accionesDeTexto(r.texto, r.acciones) }]);
      } catch (e) {
        setMensajes((ms) => [
          ...ms,
          { id: nuevoId(), de: "asistente", texto: `No pude responder: ${e instanceof Error ? e.message : String(e)}. Intenta de nuevo.`, error: true },
        ]);
      } finally {
        setPensando(false);
      }
    },
    [c, mensajes, ruta, actual, setMensajesDe],
  );

  /** Acciones del chat: "#/territorio?pestana=plan" va al mapa y abre esa pestaña del panel. */
  const accion = (destino: string) => {
    const [hash, consulta] = destino.split("?");
    const pestana = new URLSearchParams(consulta ?? "").get("pestana");
    location.hash = hash!.replace(/^#/, "");
    if (pestana) setTimeout(() => window.dispatchEvent(new CustomEvent("cauce:pestana", { detail: pestana })), 0);
    if (matchMedia("(max-width: 900px)").matches) setAbierto(false);
  };

  if (!c.sesion || c.sesion.rol === "publico") return null;
  return (
    <>
      {abierto && (
        <PanelAsistente
          mensajes={mensajes}
          pensando={pensando}
          sugerencias={sugerencias}
          fuente={MODO === "real" ? "qvac" : "plantilla"}
          onEnviar={(t) => void enviar(t)}
          onAccion={accion}
          onCerrar={cerrar}
          saliendo={saliendo}
          onReiniciar={nuevaConversacion}
          conversacion={actual}
          conversaciones={conversaciones}
          onAbrirConversacion={abrirConversacion}
          onBorrarConversacion={borrarConversacion}
        />
      )}
      <BotonAsistente abierto={abierto && !saliendo} onClick={() => (abierto ? cerrar() : abrir())} estado={pensando ? "pensando" : "reposo"} />
    </>
  );
}
