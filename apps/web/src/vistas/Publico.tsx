// Consulta pública: solo agregados por zona, sin inmuebles ni hogares (Ley 1581).

import { useEffect, useMemo, useRef } from "react";
import { NIVELES } from "@cauce/contrato";
import { Chip, COLOR_NIVEL, ETIQUETA_AMENAZA, IconoAmenaza, numero, Punto } from "../ui";
import { useCauce } from "../estado/cauce";
import { resumenPublico, tramoZona } from "../api/publico";
import { inmueblesVigentesMock, MODO } from "../api/cliente";
import { CONTACTOS, MENSAJE_SIN_PUNTO_ENCUENTRO, QUE_HACER, SI_PASA } from "../ficha/contenido";
import { MiZona } from "../publico/MiZona";
import { Bienvenida } from "../publico/Bienvenida";
import { usePestanaPublica } from "../publico/estado";

/** Resumen por zona de la consulta pública: con la API llega agregado (GET /publico/zonas); con los datos de ejemplo se
 * arma aquí con la misma forma (con los inmuebles completos del mock, porque cuenta personas). Lo usan la lista y el
 * color del mapa. */
export function useResumenPublico() {
  const { datos, publico, resultadoPorId } = useCauce();
  return useMemo(() => {
    const local = MODO === "mock" && datos ? resumenPublico(datos.zonas, inmueblesVigentesMock(), (id) => resultadoPorId.get(id)?.nivel) : [];
    const resumen = publico?.resumen ?? local;
    return [...resumen].sort((a, b) => b.inmuebles_por_nivel.critico - a.inmuebles_por_nivel.critico || b.inmuebles_por_nivel.alto - a.inmuebles_por_nivel.alto);
  }, [datos, publico, resultadoPorId]);
}

export function Publico() {
  const pestana = usePestanaPublica();
  return (
    <>
      <Bienvenida />
      {pestana === "casa" ? (
        <div className="publico ui-aparecer">
          <MiZona />
        </div>
      ) : (
        <ZonasPublicas />
      )}
    </>
  );
}

/** «Zonas de riesgo»: el riesgo agregado de cada zona y, al elegir una, qué hacer si se vive en ella. */
function ZonasPublicas() {
  const zonas = useResumenPublico();
  const { filtros, setFiltros } = useCauce();
  // Si se llega con una zona elegida («Qué hacer si vives aquí»), la lista baja hasta ella.
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => {
    lista.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "start" });
    // Solo al abrir la pestaña.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="publico ui-aparecer">
      <h3 className="publico__titulo">Zonas de riesgo en Barranquilla</h3>
      <p className="publico__nota">Vista de consulta pública: el riesgo se muestra agregado por zona. No incluye inmuebles ni datos de las familias.</p>
      <ul ref={lista} className="publico__zonas">
        {zonas.map((z) => {
          const niveles = z.inmuebles_por_nivel;
          const total = NIVELES.reduce((s, n) => s + niveles[n], 0);
          const elegida = filtros.id_zona === z.id_zona;
          return (
            <li key={z.id_zona}>
              {/* Al elegir una zona el mapa se acerca a ella y marca su contorno; volver a tocarla la suelta. */}
              <button
                type="button"
                className="publico__zona"
                aria-pressed={elegida}
                title={elegida ? "Volver a ver todas las zonas" : "Ver esta zona en el mapa"}
                onClick={() => setFiltros({ ...filtros, id_zona: elegida ? "" : z.id_zona })}
              >
              <span className="publico__cabecera">
                <span>
                  <IconoAmenaza tipo={z.tipo_amenaza} tamano={18} /> <strong>{z.nombre_zona}</strong>
                  {z.alerta_activa && (
                    <>
                      {" "}
                      <Chip color="var(--senal-alerta)">Alerta por lluvia</Chip>
                    </>
                  )}
                </span>
                <span className="publico__sub">
                  {ETIQUETA_AMENAZA[z.tipo_amenaza]} · {z.localidad.replace("Localidad ", "")} · Riesgo de la zona:{" "}
                  {/* El nivel va en el punto, no en el texto: el carmesí de «muy alto» casi no se lee sobre el fondo oscuro. */}
                  <span className="publico__nivel">
                    <Punto color={COLOR_NIVEL[tramoZona(z).nivel]} />
                    <strong>{tramoZona(z).etiqueta.toLowerCase()}</strong>
                  </span>
                </span>
              </span>
              <span className="publico__barra" aria-label={`${niveles.critico} críticos, ${niveles.alto} altos, ${niveles.medio} medios, ${niveles.bajo} bajos`}>
                {[...NIVELES].reverse().map((n) => (niveles[n] ? <span key={n} style={{ flex: niveles[n], background: COLOR_NIVEL[n] }} title={`${niveles[n]} ${n}`} /> : null))}
              </span>
              <span className="publico__sub">
                {numero(total)} inmuebles · {numero(z.personas_expuestas)} personas expuestas · {numero(niveles.critico)} en riesgo crítico
              </span>
              </button>
              {/* Al elegir la zona: qué hacer si se vive en ella. Consejos generales por amenaza, nada de una vivienda. */}
              {elegida && (
                <section className="publico__hacer ui-aparecer" aria-label={`Qué hacer si vives en ${z.nombre_zona}`}>
                  <h3>Qué hacer si vives aquí</h3>
                  {z.barrios.length > 0 && <p className="publico__sub">Barrios: {z.barrios.join(", ")}</p>}
                  <p className={z.alerta_activa ? "publico__urgente publico__urgente--alerta" : "publico__urgente"}>
                    {z.alerta_activa && <strong>Hay alerta por lluvia en esta zona. </strong>}
                    <strong>{SI_PASA[z.tipo_amenaza].titulo}:</strong> {SI_PASA[z.tipo_amenaza].accion}
                  </p>
                  <h4>Desde ya</h4>
                  <ul>
                    {QUE_HACER[z.tipo_amenaza].antes.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                  <h4>Durante la emergencia</h4>
                  <ul>
                    {QUE_HACER[z.tipo_amenaza].durante.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                  <p className="publico__sub">{MENSAJE_SIN_PUNTO_ENCUENTRO}</p>
                  <div className="publico__llamar">
                    {CONTACTOS.map((c) => (
                      <a key={c.telefono} className="ui-boton ui-boton--secundario ui-boton--s" href={`tel:${c.telefono}`}>
                        {c.nombre}: {c.telefono}
                      </a>
                    ))}
                  </div>
                  <p className="publico__sub">El riesgo de cada vivienda no se publica: cada familia lo recibe en su ficha, en la visita técnica.</p>
                </section>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
