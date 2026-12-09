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

// La conversación se guarda en el navegador, una por usuario, y sobrevive a recargar la página o cerrar el chat.
// "Nueva conversación" la borra. Al servidor solo van los últimos mensajes como contexto.
const GUARDADOS = 60;
const CONTEXTO = 10;
const llaveChat = (usuario: string) => `cauce.chat.${usuario || "prueba"}`;
function leerChat(llave: string): MensajeChat[] {
  try {
    const m = JSON.parse(localStorage.getItem(llave) ?? "[]") as MensajeChat[];
    return Array.isArray(m) ? m : [];
  } catch {
    return [];
  }
}

export function Asistente() {
  const c = useCauce();
  const [ruta] = useRuta();
  const [abierto, setAbierto] = useState(false);
  const llave = llaveChat(c.sesion?.usuario ?? "");
  // La conversación va junto con la llave de su usuario: si entra otro en el mismo navegador, se lee la suya.
  const [chat, setChat] = useState(() => ({ llave, mensajes: leerChat(llave) }));
  if (chat.llave !== llave) setChat({ llave, mensajes: leerChat(llave) });
  const mensajes = chat.llave === llave ? chat.mensajes : [];
  const setMensajes = useCallback(
    (f: MensajeChat[] | ((ms: MensajeChat[]) => MensajeChat[])) => setChat((ch) => ({ ...ch, mensajes: typeof f === "function" ? f(ch.mensajes) : f })),
    [],
  );
  useEffect(() => {
    if (chat.mensajes.length) localStorage.setItem(chat.llave, JSON.stringify(chat.mensajes.slice(-GUARDADOS)));
    else localStorage.removeItem(chat.llave);
  }, [chat]);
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
    [c, mensajes, ruta],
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
          onReiniciar={() => setMensajes([])}
        />
      )}
      <BotonAsistente abierto={abierto && !saliendo} onClick={() => (abierto ? cerrar() : abrir())} estado={pensando ? "pensando" : "reposo"} />
    </>
  );
}
