// Consulta pública: solo agregados por zona, sin inmuebles ni hogares (Ley 1581).

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { NIVELES } from "@cauce/contrato";
import { Chip, COLOR_AMENAZA, COLOR_NIVEL, ETIQUETA_AMENAZA, IconoAlerta, IconoAmenaza, IconoReloj, Leyenda, numero, Punto } from "../ui";
import { useCauce } from "../estado/cauce";
import { aproximado, resumenPublico, TRAMOS_ZONA, tramoZona } from "../api/publico";

/** Un conteo publicado: null es «entre 1 y 4», que no se muestra para no señalar una vivienda. */
const conteo = (n: number | null) => (n === null ? "menos de 5" : numero(n));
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
    const n = (z: (typeof resumen)[number], nivel: "critico" | "alto") => aproximado(z.inmuebles_por_nivel[nivel]);
    return [...resumen].sort((a, b) => n(b, "critico") - n(a, "critico") || n(b, "alto") - n(a, "alto"));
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

/** Una fila que se despliega con sus consejos: ícono, título, cuántos consejos trae y una flecha que gira al abrir. */
function Plegable({ icono, titulo, consejos }: { icono: ReactNode; titulo: string; consejos: string[] }) {
  return (
    <details className="publico__plegable">
      <summary>
        <span className="publico__plegable-icono">{icono}</span>
        <span className="publico__plegable-texto">
          <strong>{titulo}</strong>
          <span>{consejos.length} consejos</span>
        </span>
        <svg className="publico__plegable-flecha" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <ol>
        {consejos.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
    </details>
  );
}

/** «Zonas de riesgo»: el riesgo agregado de cada zona y, al elegir una, qué hacer si se vive en ella. */
function ZonasPublicas() {
  const zonas = useResumenPublico();
  const { filtros, setFiltros } = useCauce();
  // Con una zona elegida (al tocarla o al llegar desde «Qué hacer si vives aquí»), la lista sube hasta su título. Va
  // después de dibujar: si otra zona se cierra arriba, la lista se corre y un desplazamiento hecho antes quedaba corto.
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!filtros.id_zona) return;
    const li = lista.current?.querySelector('[aria-pressed="true"]')?.closest("li");
    li?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [filtros.id_zona]);


  return (
    <div className="publico ui-aparecer">
      <h3 className="publico__titulo">Zonas de riesgo en Barranquilla</h3>
      {/* En el celular la leyenda va aquí y no flotando sobre el mapa, donde tapaba media pantalla. */}
      <div className="publico__leyenda ui-leyendas-compactas">
        <Leyenda escala="desc" titulo="Riesgo de la zona" filas={TRAMOS_ZONA.map((t) => ({ color: COLOR_NIVEL[t.nivel], etiqueta: t.etiqueta }))} />
        <Leyenda
          titulo="Amenaza"
          filas={[
            { color: COLOR_AMENAZA.inundacion, etiqueta: "Inundación", icono: <IconoAmenaza tipo="inundacion" tamano={16} /> },
            { color: COLOR_AMENAZA.deslizamiento, etiqueta: "Deslizamiento", icono: <IconoAmenaza tipo="deslizamiento" tamano={16} /> },
            { color: COLOR_AMENAZA.incendio_forestal, etiqueta: "Incendio", icono: <IconoAmenaza tipo="incendio_forestal" tamano={16} /> },
            { color: COLOR_AMENAZA.inundacion, etiqueta: "Cauce", forma: "linea" },
          ]}
        />
      </div>
      <p className="publico__nota">Vista de consulta pública: el riesgo se muestra agregado por zona. No incluye inmuebles ni datos de las familias.</p>
      <ul ref={lista} className="publico__zonas">
        {zonas.map((z) => {
          const niveles = z.inmuebles_por_nivel;
          // Con algún conteo oculto (1 a 4), el total exacto lo dejaría deducir: va redondeado a la decena.
          const oculto = NIVELES.some((n) => niveles[n] === null);
          const suma = NIVELES.reduce((s, n) => s + aproximado(niveles[n]), 0);
          const total = oculto ? `cerca de ${numero(Math.round(suma / 10) * 10)}` : numero(suma);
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
              <span className="publico__barra" aria-label={`${conteo(niveles.critico)} críticos, ${conteo(niveles.alto)} altos, ${conteo(niveles.medio)} medios, ${conteo(niveles.bajo)} bajos`}>
                {[...NIVELES].reverse().map((n) => (niveles[n] !== 0 ? <span key={n} style={{ flex: aproximado(niveles[n]), background: COLOR_NIVEL[n] }} title={`${conteo(niveles[n])} ${n}`} /> : null))}
              </span>
              <span className="publico__sub">
                {total} inmuebles · cerca de {numero(z.personas_expuestas)} personas expuestas · {conteo(niveles.critico)} en riesgo crítico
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
                  {/* A quién llamar, siempre a la vista: tres botones parejos con el número en grande. */}
                  <div className="publico__telefonos">
                    {CONTACTOS.map((c) => (
                      <a key={c.telefono} className="publico__telefono" href={`tel:${c.telefono}`}>
                        <strong>{c.telefono}</strong>
                        <span>{c.nombre.replace("Línea de emergencias", "Emergencias")}</span>
                      </a>
                    ))}
                  </div>
                  {/* Lo demás se despliega: abierto todo, en el celular era una pantalla entera de texto. */}
                  <Plegable icono={<IconoReloj tamano={20} />} titulo="Prepárate desde ya" consejos={QUE_HACER[z.tipo_amenaza].antes} />
                  <Plegable icono={<IconoAlerta tamano={20} />} titulo="Si llega la emergencia" consejos={QUE_HACER[z.tipo_amenaza].durante} />
                  <p className="publico__sub">{MENSAJE_SIN_PUNTO_ENCUENTRO}</p>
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
