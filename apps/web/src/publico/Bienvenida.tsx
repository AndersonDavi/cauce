// Bienvenida de la consulta pública: la primera vez que alguien entra, antes del mapa y la lista, se le pregunta lo que
// vino a saber, «¿vivo en una zona de riesgo?», y se le pide la dirección diciendo en palabras simples que no se guarda.
// Se recuerda en este navegador (no hace falta cuenta): al cerrarla, de cualquier forma, no vuelve a salir sola.

import { useState } from "react";
import { Boton, CampoTexto, Dialogo, IconoAmenaza } from "../ui";
import { PRIVACIDAD_DIRECCION, useBuscador } from "./MiZona";

const LLAVE = "cauce.publico.bienvenida";

export function Bienvenida() {
  const [abierta, setAbierta] = useState(() => localStorage.getItem(LLAVE) !== "vista");
  const cerrar = () => {
    localStorage.setItem(LLAVE, "vista");
    setAbierta(false);
  };
  const { texto, cambiar, error, buscando, campo, buscar, miUbicacion } = useBuscador(cerrar);

  return (
    <Dialogo abierto={abierta} onCerrar={cerrar} titulo="¿Sabes si vives en una zona de riesgo?" ancho={480}>
      <div className="bienvenida">
        <p className="bienvenida__amenazas" aria-hidden>
          <IconoAmenaza tipo="inundacion" tamano={28} />
          <IconoAmenaza tipo="deslizamiento" tamano={28} />
          <IconoAmenaza tipo="incendio_forestal" tamano={28} />
        </p>
        <p className="bienvenida__texto">
          Escribe tu dirección o el nombre de tu barrio. Te decimos si tu casa queda en una zona donde puede haber inundaciones, deslizamientos o incendios, qué hacer y cómo recibir las alertas.
        </p>
        <form className="bienvenida__buscar" onSubmit={buscar} noValidate>
          <div ref={campo}>
            <CampoTexto etiqueta="Tu dirección o tu barrio" valor={texto} onCambio={cambiar} placeholder="Calle 72 # 41C-64 o Rebolo" autoComplete="street-address" obligatorio error={error} />
          </div>
          <Boton type="submit" variante="primario" bloque disabled={!!buscando}>
            {buscando === "texto" ? "Buscando…" : "Buscar mi casa"}
          </Boton>
          <Boton bloque onClick={miUbicacion} disabled={!!buscando}>
            {buscando === "gps" ? "Ubicando…" : "Usar mi ubicación"}
          </Boton>
        </form>
        <p className="bienvenida__privacidad">{PRIVACIDAD_DIRECCION}</p>
        <Boton variante="fantasma" tamano="s" className="bienvenida__saltar" onClick={cerrar}>
          Prefiero ver el mapa
        </Boton>
      </div>
    </Dialogo>
  );
}
