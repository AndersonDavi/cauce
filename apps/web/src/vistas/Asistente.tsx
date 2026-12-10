// Asistente de Cauce: botón flotante con la mascota y chat. Pregunta con el contexto de la app (plan, indicadores,
// cargas) y abre las acciones dentro de la app. Solo para funcionarios.

import { useCallback, useEffect, useMemo, useState } from "react";
import { BotonAsistente, duracion, numero, PanelAsistente, type InfoIA, type MensajeChat } from "../ui";
import { accionesDeTexto, estadoIA, preguntar, sugerenciasSiguientes, ultimaMedida } from "../api/asistente";
import type { EstadoIA } from "@cauce/contrato";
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
  const [pensandoDesde, setPensandoDesde] = useState<number | null>(null);
  // Panel "IA local · QVAC": se consulta al abrirlo (GET /ia/estado; mientras la API no la tenga, solo lo medido aquí).
  const [infoIA, setInfoIA] = useState<InfoIA>({ cargando: true, filas: [], nota: "" });
  const verIA = useCallback(() => {
    setInfoIA((i) => ({ ...i, cargando: true }));
    void estadoIA()
      .catch(() => null)
      .then((e) => setInfoIA(armarInfoIA(e)));
  }, []);
  const [saliendo, setSaliendo] = useState(false);
  // El chat y la ficha de un inmueble no se cierran el uno al otro. En ventanas angostas el chat queda encima de la ficha;
  // en las anchas (desde 1280 px) la ficha se corre a la izquierda del chat.
  const cerrar = useCallback(() => {
    setSaliendo(true);
    window.setTimeout(() => {
      setAbierto(false);
      setSaliendo(false);
    }, 260);
  }, []);
  const abrir = useCallback(() => setAbierto(true), []);
  // Las sugerencias se renuevan con cada respuesta: no repiten lo ya preguntado y siguen el hilo de la última.
  const sugerencias = useMemo(() => {
    const ultima = [...mensajes].reverse().find((m) => m.de === "asistente");
    return sugerenciasSiguientes(mensajes.filter((m) => m.de === "usuario").map((m) => m.texto), ultima?.herramientas?.[0]?.nombre, c.sesion?.rol);
  }, [mensajes, c.sesion?.rol]);

  const enviar = useCallback(
    async (texto: string) => {
      if (!c.datos) return;
      const historial = mensajes.filter((m) => !m.error).slice(-CONTEXTO).map((m) => ({ de: m.de, texto: m.texto }));
      const conversacion = actual;
      const setMensajes = (f: (ms: MensajeChat[]) => MensajeChat[]) => setMensajesDe(conversacion, f);
      setMensajes((ms) => [...ms, { id: nuevoId(), de: "usuario", texto }]);
      setPensando(true);
      const inicio = performance.now();
      setPensandoDesde(inicio);
      try {
        // La pantalla va con la pregunta (el servidor la pone en el prompt): la vista y, si hay una ficha abierta, su
        // inmueble, para que "¿por qué está en crítico?" sepa de cuál se habla. Solo el código: nada del hogar.
        const vista = [ruta, c.seleccion ? `ficha de ${c.seleccion}` : null].filter(Boolean).join(" · ").slice(0, 40);
        const r = await preguntar(texto, historial, vista, {
          simulacion: c.simulacion,
          presupuesto: c.presupuesto,
          costoTotal: c.costoTotal,
          parametros: c.parametros,
          resultados: c.resultados,
          inmueblePorId: c.inmueblePorId,
          zonas: c.datos.zonas,
          historial: c.historial,
          vigentes: c.vigentes,
          usuario: c.sesion ? { nombre: c.perfil?.nombre ?? c.sesion.usuario, rol: c.sesion.rol } : undefined,
        });
        setMensajes((ms) => [...ms, { id: nuevoId(), de: "asistente", texto: r.texto, fuente: r.fuente, herramientas: r.herramientas, acciones: accionesDeTexto(r.texto, r.acciones), ms: performance.now() - inicio }]);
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
          pensandoDesde={pensandoDesde}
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
          infoIA={infoIA}
          onVerIA={verIA}
        />
      )}
      <BotonAsistente abierto={abierto && !saliendo} onClick={() => (abierto ? cerrar() : abrir())} estado={pensando ? "pensando" : "reposo"} />
    </>
  );
}

const segundos = (ms: number) => duracion(ms, 1);

/** Dónde corre QVAC, dicho para quien mira la demo. */
const DONDE: Record<NonNullable<EstadoIA["ubicacion"]>, string> = {
  local: "Local: en este mismo equipo",
  red: "Local: en un equipo de la red",
  remoto: "Por API: servidor remoto",
};

/** Filas del panel "IA local · QVAC" con lo que diga la API y lo que midió el navegador. */
function armarInfoIA(e: EstadoIA | null): InfoIA {
  const nota = "Las cifras salen del motor de Cauce; la IA solo redacta. Ningún dato de un hogar viaja al modelo.";
  if (MODO !== "real") return { cargando: false, titulo: "IA · QVAC", nota, filas: [{ etiqueta: "Modelo", valor: "Sin modelo: datos de ejemplo con respuestas de plantilla" }] };
  // Solo lo que se sabe: sin GET /ia/estado (issue #41) no hay modelo ni velocidad, y esas filas no se muestran.
  const filas: InfoIA["filas"] = [];
  if (e) filas.push({ etiqueta: "Modelo", valor: e.modelo });
  filas.push({ etiqueta: "Servidor", valor: e?.servidor ?? "QVAC (servidor de inferencia, sin nubes de pago)" });
  if (e?.ubicacion) filas.push({ etiqueta: "Dónde corre", valor: DONDE[e.ubicacion] });
  if (e) filas.push({ etiqueta: "Estado", valor: e.disponible ? "Respondiendo" : "No responde: se usan plantillas" });
  if (e?.ultima) {
    const u = e.ultima;
    filas.push({ etiqueta: "Última respuesta del modelo", valor: `${segundos(u.ms_total)} · ${numero(Math.round(u.tokens_por_segundo))} tokens/s` });
    filas.push({ etiqueta: "Tokens", valor: `${numero(u.tokens_entrada)} de entrada · ${numero(u.tokens_salida)} de salida` });
  }
  const m = ultimaMedida();
  filas.push({
    etiqueta: "Medido en este navegador",
    valor: m ? `${segundos(m.ms)} la última respuesta completa${m.fuente === "plantilla" ? " (plantilla)" : ""}` : "Todavía no hay preguntas en esta sesión",
  });
  const titulo = e?.ubicacion === "remoto" ? "IA por API · QVAC" : e?.ubicacion ? "IA local · QVAC" : "IA · QVAC";
  return { cargando: false, titulo, nota, filas };
}
