// Bienvenida de la consulta pública: la primera vez que alguien entra, antes del mapa y la lista, se le pregunta lo que
// vino a saber, «¿vives en una zona de riesgo?», y se le pide la dirección diciendo en palabras simples que no se guarda.
// Va como portada en dos pasos:
//   1. el logo con las tres amenazas, un título grande, una línea de texto y la búsqueda;
//   2. la respuesta en grande («Tu casa está en una zona de riesgo» o «no está») y lo que sigue: recibir las alertas,
//      qué hacer, ver las zonas de Barranquilla o ver la casa en el mapa.
// Se recuerda en este navegador (no hace falta cuenta): al cerrarla, de cualquier forma, no vuelve a salir.

import { useEffect, useState } from "react";
import { Boton, BotonEnlace, CampoTexto, ChipNivel, Dialogo, ETIQUETA_AMENAZA, IconoAmenaza, IconoHecha, IconoUbicacion, Marca, numero } from "../ui";
import { CHIP_RELACION, NIVEL_RELACION, NotaPrivacidad, useBuscador, useVerQueHacer, useZonasDelLugar } from "./MiZona";
import { ponerPestanaPublica, useLugarPublico } from "./estado";
import { enlaceWhatsapp, hayCanalWhatsapp } from "./canal";

const LLAVE = "cauce.publico.bienvenida";

/** #/publico?bienvenida la abre siempre, aunque este navegador ya la haya visto: para una demo o para mostrarla de nuevo. */
const forzada = () => /[?&]bienvenida(?:$|[&=])/.test(location.hash);

export function Bienvenida() {
  const [abierta, setAbierta] = useState(() => forzada() || localStorage.getItem(LLAVE) !== "vista");
  const [paso, setPaso] = useState<"buscar" | "respuesta">("buscar");
  const cerrar = () => {
    localStorage.setItem(LLAVE, "vista");
    setAbierta(false);
    // Fuera «?bienvenida» de la dirección (sin recargar ni disparar hashchange): si se queda, cualquier cambio de la
    // dirección la volvía a abrir.
    if (forzada()) history.replaceState(null, "", location.hash.replace(/[?&]bienvenida(?:=[^&]*)?/, "").replace(/#\/publico&/, "#/publico?"));
  };
  const buscador = useBuscador(() => setPaso("respuesta"));
  const lugar = useLugarPublico();
  // También si el enlace cambia sin recargar la página (se pega #/publico?bienvenida en la misma pestaña).
  useEffect(() => {
    const revisar = () => {
      if (!forzada()) return;
      setPaso("buscar");
      setAbierta(true);
    };
    addEventListener("hashchange", revisar);
    return () => removeEventListener("hashchange", revisar);
  }, []);

  return (
    <Dialogo abierto={abierta} onCerrar={cerrar} titulo={paso === "buscar" ? "¿Vives en una zona de riesgo?" : "Tu respuesta"} ancho={440} portada>
      {paso === "respuesta" && lugar ? <Respuesta cerrar={cerrar} volver={() => setPaso("buscar")} /> : <Buscar cerrar={cerrar} {...buscador} />}
    </Dialogo>
  );
}

function Buscar({ cerrar, texto, cambiar, error, buscando, campo, buscar, miUbicacion, sugerencias, elegir }: { cerrar: () => void } & ReturnType<typeof useBuscador>) {
  return (
    <div className="bienvenida">
      <div className="bienvenida__sello" aria-hidden>
        <Marca tamano={64} animada />
        <span className="bienvenida__amenaza bienvenida__amenaza--1">
          <IconoAmenaza tipo="inundacion" tamano={30} />
        </span>
        <span className="bienvenida__amenaza bienvenida__amenaza--2">
          <IconoAmenaza tipo="deslizamiento" tamano={30} />
        </span>
        <span className="bienvenida__amenaza bienvenida__amenaza--3">
          <IconoAmenaza tipo="incendio_forestal" tamano={30} />
        </span>
      </div>
      <h1 className="bienvenida__titulo">¿Vives en una zona de riesgo?</h1>
      <p className="bienvenida__texto">Escribe tu dirección y te lo decimos al instante.</p>
      <form className="bienvenida__buscar" onSubmit={buscar} noValidate>
        <div ref={campo}>
          <CampoTexto etiqueta="Tu dirección o tu barrio" valor={texto} onCambio={cambiar} placeholder="Calle 72 # 41C-64, tu barrio o un lugar" autoComplete="street-address" obligatorio error={error} sugerencias={sugerencias} onElegir={elegir} />
        </div>
        <Boton type="submit" variante="primario" bloque disabled={!!buscando}>
          {buscando === "texto" ? "Buscando…" : "Buscar mi casa"}
        </Boton>
        <Boton bloque onClick={miUbicacion} disabled={!!buscando}>
          <IconoUbicacion tamano={18} /> {buscando === "gps" ? "Ubicando…" : "Usar mi ubicación"}
        </Boton>
      </form>
      <NotaPrivacidad className="nota-privacidad bienvenida__privacidad" />
      <button type="button" className="bienvenida__saltar" onClick={cerrar}>
        Prefiero ver el mapa
      </button>
    </div>
  );
}

/** Paso 2: si la casa está en una zona de riesgo, cerca o fuera, y qué hacer ahora. */
function Respuesta({ cerrar, volver }: { cerrar: () => void; volver: () => void }) {
  const lugar = useLugarPublico()!;
  const zonas = useZonasDelLugar(lugar);
  const verQueHacer = useVerQueHacer();
  const principal = zonas[0] ?? null;
  const ir = (pestana: "casa" | "zonas") => {
    ponerPestanaPublica(pestana);
    cerrar();
  };

  const titulo = !principal ? "Tu casa no está en una zona de riesgo" : principal.relacion === "cerca" ? "Tu casa está cerca de una zona de riesgo" : "Tu casa está en una zona de riesgo";

  return (
    <div className="bienvenida ui-aparecer">
      <div className={principal ? "bienvenida__veredicto" : "bienvenida__veredicto bienvenida__veredicto--bien"} aria-hidden>
        {principal ? <IconoAmenaza tipo={principal.tipo_amenaza} tamano={72} /> : <IconoHecha tamano={44} />}
      </div>
      <h1 className="bienvenida__titulo">{titulo}</h1>
      {principal ? (
        <div className="bienvenida__zona">
          <strong>{principal.nombre_zona}</strong>
          <span className="bienvenida__chips">
            <ChipNivel nivel={NIVEL_RELACION[principal.relacion]}>{principal.relacion === "cerca" ? `A ${numero(principal.distancia)} m` : CHIP_RELACION[principal.relacion]}</ChipNivel>
            <span>{ETIQUETA_AMENAZA[principal.tipo_amenaza]}</span>
          </span>
        </div>
      ) : (
        <p className="bienvenida__texto">No está en ninguna de las zonas de amenaza que tiene mapeadas Barranquilla. Igual puedes recibir las alertas de la ciudad.</p>
      )}
      <p className="bienvenida__punto">
        {lugar.descripcion}
        {!lugar.exacto && " (aproximado)"} ·{" "}
        <button type="button" className="bienvenida__cambiar" onClick={volver}>
          Cambiar
        </button>
      </p>

      <div className="bienvenida__buscar">
        {hayCanalWhatsapp && (
          <BotonEnlace variante="primario" bloque href={enlaceWhatsapp(principal)} target="_blank" rel="noopener noreferrer" onClick={() => ir("casa")}>
            Recibir alertas por WhatsApp
          </BotonEnlace>
        )}
        {principal ? (
          <Boton
            variante={hayCanalWhatsapp ? "secundario" : "primario"}
            bloque
            onClick={() => {
              verQueHacer(principal.id_zona);
              cerrar();
            }}
          >
            Qué hacer si vives aquí
          </Boton>
        ) : (
          <Boton variante={hayCanalWhatsapp ? "secundario" : "primario"} bloque onClick={() => ir("zonas")}>
            Ver las zonas de riesgo de Barranquilla
          </Boton>
        )}
      </div>
      <button type="button" className="bienvenida__saltar" onClick={() => ir("casa")}>
        Ver mi casa en el mapa
      </button>
    </div>
  );
}
