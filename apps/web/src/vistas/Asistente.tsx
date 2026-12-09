// Asistente de Cauce: botón flotante con la mascota y chat. Pregunta con el contexto de la app (plan, indicadores,
// cargas) y abre las acciones dentro de la app. Solo para funcionarios.

import { useCallback, useEffect, useState } from "react";
import { BotonAsistente, PanelAsistente, type MensajeChat } from "../ui";
import { preguntar, SUGERENCIAS } from "../api/asistente";
import { MODO } from "../api/cliente";
import { useCauce } from "../estado/cauce";
import { useRuta } from "../estado/ruta";

let siguiente = 0;
const nuevoId = () => `m${++siguiente}`;

export function Asistente() {
  const c = useCauce();
  const [ruta] = useRuta();
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [pensando, setPensando] = useState(false);

  const enviar = useCallback(
    async (texto: string) => {
      if (!c.datos) return;
      const historial = mensajes.map((m) => ({ de: m.de, texto: m.texto }));
      setMensajes((ms) => [...ms, { id: nuevoId(), de: "usuario", texto }]);
      setPensando(true);
      try {
        const r = await preguntar(texto, historial, ruta, {
          simulacion: c.simulacion,
          presupuesto: c.presupuesto,
          parametros: c.parametros,
          resultados: c.resultados,
          inmueblePorId: c.inmueblePorId,
          zonas: c.datos.zonas,
          historial: c.historial,
          vigentes: c.vigentes,
        });
        setMensajes((ms) => [...ms, { id: nuevoId(), de: "asistente", texto: r.texto, fuente: r.fuente, herramientas: r.herramientas, acciones: r.acciones }]);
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

  // En escritorio el panel abierto se acopla como columna a la derecha (app.css): no tapa el mapa, su leyenda ni el
  // encabezado. El mapa se redimensiona solo (ResizeObserver).
  useEffect(() => {
    document.documentElement.dataset.asistente = abierto ? "abierto" : "";
    return () => {
      document.documentElement.dataset.asistente = "";
    };
  }, [abierto]);

  if (!c.sesion || c.sesion.rol === "publico") return null;
  return (
    <>
      {abierto && (
        <PanelAsistente
          nombre="Cauce"
          mensajes={mensajes}
          pensando={pensando}
          sugerencias={SUGERENCIAS}
          fuente={MODO === "real" ? "qvac" : "plantilla"}
          onEnviar={(t) => void enviar(t)}
          onAccion={accion}
          onCerrar={() => setAbierto(false)}
          onReiniciar={() => setMensajes([])}
        />
      )}
      <BotonAsistente abierto={abierto} onClick={() => setAbierto(!abierto)} estado={pensando ? "pensando" : "reposo"} />
    </>
  );
}
