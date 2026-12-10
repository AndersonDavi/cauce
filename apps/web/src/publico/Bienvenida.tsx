// Bienvenida de la consulta pública: la primera vez que alguien entra, antes del mapa y la lista, se le pregunta lo que
// vino a saber, «¿vives en una zona de riesgo?», y se le pide la dirección diciendo en palabras simples que no se guarda.
// Va como portada: el logo con las tres amenazas alrededor, un título grande, una línea de texto y una sola acción
// principal. Se recuerda en este navegador (no hace falta cuenta): al cerrarla, de cualquier forma, no vuelve a salir.

import { useState } from "react";
import { Boton, CampoTexto, Dialogo, IconoAmenaza, IconoCandado, IconoUbicacion, Marca } from "../ui";
import { useBuscador } from "./MiZona";

const LLAVE = "cauce.publico.bienvenida";

export function Bienvenida() {
  const [abierta, setAbierta] = useState(() => localStorage.getItem(LLAVE) !== "vista");
  const cerrar = () => {
    localStorage.setItem(LLAVE, "vista");
    setAbierta(false);
  };
  const { texto, cambiar, error, buscando, campo, buscar, miUbicacion } = useBuscador(cerrar);

  return (
    <Dialogo abierto={abierta} onCerrar={cerrar} titulo="¿Vives en una zona de riesgo?" ancho={440} portada>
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
            <CampoTexto etiqueta="Tu dirección o tu barrio" valor={texto} onCambio={cambiar} placeholder="Calle 72 # 41C-64 o Rebolo" autoComplete="street-address" obligatorio error={error} />
          </div>
          <Boton type="submit" variante="primario" bloque disabled={!!buscando}>
            {buscando === "texto" ? "Buscando…" : "Buscar mi casa"}
          </Boton>
          <Boton variante="fantasma" bloque onClick={miUbicacion} disabled={!!buscando}>
            <IconoUbicacion tamano={18} /> {buscando === "gps" ? "Ubicando…" : "Usar mi ubicación"}
          </Boton>
        </form>
        <p className="bienvenida__privacidad">
          <IconoCandado tamano={16} />
          <span>
            <strong>No guardamos tu dirección.</strong> Se busca aquí, en tu teléfono.
          </span>
        </p>
        <button type="button" className="bienvenida__saltar" onClick={cerrar}>
          Prefiero ver el mapa
        </button>
      </div>
    </Dialogo>
  );
}
