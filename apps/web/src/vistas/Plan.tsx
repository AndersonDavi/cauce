// Simulador del plan: presupuesto y pesos en vivo, la cifra grande y qué zonas atender primero, con qué medida y por qué.

import { useEffect, useMemo, useState } from "react";
import { ETIQUETA_MEDIDA } from "@cauce/motor";
import type { PlanZona } from "@cauce/contrato";
import { Boton, CampoDinero, Chip, COLOR_MEDIDA, COLOR_NIVEL, Deslizador, IconoHecha, millones, numero, NumeroAnimado, porcentaje, Segmentado } from "../ui";
import { useCauce, type VistaMapa } from "../estado/cauce";
import { planHtml } from "../api/planDocumento";

/**
 * Por qué una intervención va en su puesto. El orden pesa también a las personas vulnerables que viven allí, pero sin dar
 * la cifra: una intervención puede cubrir una sola casa y diría quién vive en ella.
 */
function PorQueElPuesto({ z }: { z: PlanZona }) {
  const bajan = z.criticos_antes - z.criticos_despues;
  if (bajan <= 0) {
    return <p className="plan__regla">Puesto {z.orden}: alivia el riesgo sin bajar críticos, así que va después de las que sí los bajan, en orden de cuánto baja el puntaje por peso.</p>;
  }
  return (
    <p className="plan__regla">
      {z.dentro_presupuesto ? "" : "No entra: con este presupuesto, la combinación que más rinde usa la plata en otras. "}
      Puesto {z.orden} por rendimiento: {bajan === 1 ? "1 crítico baja de nivel" : `${numero(bajan)} críticos bajan de nivel`} con {millones(z.costo_cop)}. Cada crítico que
      baja cuenta más si allí viven menores de 5, adultos mayores o personas con discapacidad (esa cifra no se muestra por
      intervención para no señalar casas).
    </p>
  );
}

/** Mitigar o reubicar: la medida elegida frente a la otra opción, con costo y críticos que bajan (bonus del reto). */
function Comparacion({ z }: { z: PlanZona }) {
  const alt = z.alternativa!;
  const opciones = [
    { medida: z.medida, costo: z.costo_cop, bajan: z.criticos_antes - z.criticos_despues, elegida: true },
    { medida: alt.medida, costo: alt.costo_cop, bajan: z.criticos_antes - alt.criticos_despues, elegida: false },
  ];
  return (
    <div className="plan__comparar">
      <span className="plan__comparar-titulo">¿Mitigar o reubicar?</span>
      <div className="plan__comparar-opciones">
        {opciones.map((o) => (
          <div key={o.medida} className={o.elegida ? "plan__opcion plan__opcion--elegida" : "plan__opcion"}>
            {o.elegida && (
              <span className="plan__opcion-marca">
                <IconoHecha tamano={14} />
                Elegida
              </span>
            )}
            <span className="plan__opcion-nombre">{ETIQUETA_MEDIDA[o.medida]}</span>
            <strong>{millones(o.costo)}</strong>
            <span className="plan__tenue">
              {z.criticos_antes ? `baja ${numero(o.bajan)} de ${numero(z.criticos_antes)} crítico${z.criticos_antes === 1 ? "" : "s"}` : "sin críticos en el grupo"}
            </span>
          </div>
        ))}
      </div>
      <p className="plan__regla">{alt.conclusion}</p>
    </div>
  );
}

export function Plan() {
  const c = useCauce();
  const [abierto, setAbierto] = useState<number | null>(null);
  const nombreZona = useMemo(() => new Map((c.datos?.zonas.features ?? []).map((f) => [f.properties.id_zona, f.properties.nombre_zona])), [c.datos]);

  // La intervención abierta se ve en el mapa: sus inmuebles, de cerca. Se compara por la lista de ids para no volver a
  // encuadrar cada vez que el plan se recalcula (mover el presupuesto no cambia qué inmuebles tiene la intervención).
  const { setIntervencion } = c;
  const elegida = c.simulacion?.plan.zonas.find((z) => z.orden === abierto);
  const zonaAbierta = elegida?.id_zona ?? "";
  const idsAbierta = elegida?.inmuebles.join(",") ?? "";
  useEffect(() => setIntervencion(idsAbierta ? { id_zona: zonaAbierta, inmuebles: new Set(idsAbierta.split(",")) } : null), [zonaAbierta, idsAbierta, setIntervencion]);
  // Al salir de la pestaña Plan el mapa vuelve a mostrar todo.
  useEffect(() => () => setIntervencion(null), [setIntervencion]);

  if (!c.simulacion) return null;
  const { plan } = c.simulacion;
  const m = plan.meta;
  const tope = Math.ceil(c.costoTotal / 500_000_000) * 500_000_000;
  // Entregable 3: el plan como documento imprimible (o PDF desde el diálogo de impresión), con el presupuesto y los
  // pesos que hay en pantalla.
  const imprimir = () => {
    const ventana = window.open("", "_blank");
    if (!ventana) return;
    ventana.document.write(planHtml(plan, { nombreZona, fuente: c.datos?.carga.reporte.archivo }));
    ventana.document.close();
    ventana.addEventListener("load", () => ventana.print());
  };

  // Lo que se hace con el presupuesto va primero; lo que no, en su propio bloque (la combinación elegida no sigue el orden
  // de la fila, así que mezclados se alternarían).
  const dentro = plan.zonas.filter((z) => z.dentro_presupuesto);
  const fuera = plan.zonas.filter((z) => !z.dentro_presupuesto);
  const grupo = (z: (typeof plan.zonas)[number]) => {
    const bajan = z.criticos_antes - z.criticos_despues;
    const abiertoAqui = abierto === z.orden;
    return (
      <li key={z.orden} className={z.dentro_presupuesto ? "plan__grupo" : "plan__grupo plan__grupo--fuera"}>
        <button
          className="plan__grupo-cabecera"
          aria-expanded={abiertoAqui}
          title={abiertoAqui ? "Volver a ver todo el mapa" : "Ver sus inmuebles en el mapa"}
          onClick={() => setAbierto(abiertoAqui ? null : z.orden)}
        >
          <span className="plan__orden">{z.orden}</span>
          <span className="plan__grupo-cuerpo">
            <span className="plan__zona">{nombreZona.get(z.id_zona) ?? z.id_zona}</span>
            <span className="plan__grupo-detalle">
              <Chip color={COLOR_MEDIDA[z.medida]}>{ETIQUETA_MEDIDA[z.medida]}</Chip>
              <span>{numero(z.inmuebles.length)} inm.</span>
            </span>
          </span>
          <span className="plan__grupo-cifras">
            <strong>{millones(z.costo_cop)}</strong>
            {bajan > 0 ? (
              <>
                <span style={{ color: COLOR_NIVEL.critico }}>
                  −{numero(bajan)} crítico{bajan === 1 ? "" : "s"}
                </span>
                <span className="plan__tenue">{millones(z.costo_cop / bajan)} c/u</span>
              </>
            ) : (
              <span className="plan__tenue">alivia riesgo</span>
            )}
          </span>
        </button>
        {abiertoAqui && (
          <div className="plan__grupo-abierto ui-aparecer">
            <p>{z.justificacion}</p>
            <PorQueElPuesto z={z} />
            <p className="plan__regla">{z.regla}</p>
            {z.alternativa && <Comparacion z={z} />}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="plan ui-aparecer">
      <section className="plan__meta" aria-live="polite">
        <span className="plan__pregunta">¿Cuántos inmuebles críticos bajarían de nivel?</span>
        {/* La respuesta de un vistazo: la cifra, cuánto es del total (barra) y a quiénes protege. */}
        <div className="plan__cabeza">
          <p className="plan__cifra">
            <strong>
              <NumeroAnimado valor={m.inmuebles_bajan} formato={numero} />
            </strong>
            <span>
              de {numero(m.criticos_antes)} críticos
              <br />
              bajan de nivel
            </span>
          </p>
          <span className="plan__porcentaje">−{porcentaje(m.inmuebles_bajan, m.criticos_antes)}</span>
        </div>
        <div
          className="plan__avance"
          role="img"
          aria-label={`${numero(m.inmuebles_bajan)} de ${numero(m.criticos_antes)} inmuebles críticos bajan de nivel`}
          style={{ ["--avance" as string]: `${m.criticos_antes ? (m.inmuebles_bajan / m.criticos_antes) * 100 : 0}%` }}
        />
        <ul className="plan__personas" aria-label="Personas que salen de riesgo crítico">
          <li className="plan__persona plan__persona--total">
            <strong>
              <NumeroAnimado valor={m.personas_bajan} formato={numero} />
            </strong>
            <span>personas salen de riesgo crítico</span>
          </li>
          {m.vulnerables_bajan.menores_5 !== null && (
            <>
              <li className="plan__persona">
                <strong>{numero(m.vulnerables_bajan.menores_5)}</strong>
                <span>menores de 5</span>
              </li>
              <li className="plan__persona">
                <strong>{numero(m.vulnerables_bajan.adultos_mayores ?? 0)}</strong>
                <span>adultos mayores</span>
              </li>
              <li className="plan__persona">
                <strong>{numero(m.vulnerables_bajan.personas_discapacidad ?? 0)}</strong>
                <span>con discapacidad</span>
              </li>
            </>
          )}
        </ul>
        <p className="plan__costo">
          <strong>{millones(m.costo_total_cop)}</strong> de {millones(c.presupuesto)} · {numero(m.zonas_atendidas)} zonas atendidas
        </p>
        <Segmentado<VistaMapa>
          lleno
          etiqueta="Mapa"
          valor={c.vistaMapa}
          onCambio={c.setVistaMapa}
          opciones={[
            { valor: "antes", etiqueta: "Mapa hoy" },
            { valor: "despues", etiqueta: "Mapa con el plan" },
          ]}
        />
        <Boton variante="secundario" tamano="s" onClick={imprimir} title="Abre el plan como documento para imprimir o guardar en PDF" data-guia="imprimir-plan">
          Imprimir plan
        </Boton>
      </section>

      <section className="plan__supuestos">
        <Deslizador
          etiqueta="Presupuesto"
          valor={c.presupuesto}
          min={0}
          max={tope}
          paso={250_000_000}
          onCambio={c.setPresupuesto}
          formato={millones}
          extremos={["$0", `${millones(tope)} (todo)`]}
          campo={<CampoDinero etiqueta="Presupuesto en pesos" valor={c.presupuesto} onCambio={c.setPresupuesto} />}
        />
        <p className="plan__ayuda">
          «Todo» es lo que cuesta atender todas las zonas con la medida que el plan elige para cada una (reubicar solo donde no se puede mitigar), no reubicar a todos.
        </p>
        <Deslizador
          etiqueta="Peso de la vulnerabilidad física frente a la social"
          valor={c.parametros.pesos.wf}
          min={0}
          max={1}
          paso={0.05}
          onCambio={(wf) => c.setParametros({ ...c.parametros, pesos: { wf: Math.round(wf * 100) / 100, ws: Math.round((1 - wf) * 100) / 100 } })}
          formato={(wf) => `${Math.round(wf * 100)} / ${Math.round((1 - wf) * 100)}`}
          extremos={["Solo social", "Solo física"]}
        />
      </section>

      <section className="plan__zonas">
        <span className="plan__pregunta">¿Qué zonas atiendo primero, con qué medida y por qué?</span>
        <p className="plan__ayuda">
          En orden de rendimiento: primero lo que baja más inmuebles críticos por cada peso, y cuentan más los inmuebles donde viven menores de 5 años, adultos mayores o personas con discapacidad. Después, lo que solo alivia el riesgo. Con el presupuesto se hace la combinación que más puntos suma, aunque eso deje fuera alguna de más arriba; con lo que sobra, lo que solo alivia.
        </p>
        <h3 className="plan__bloque">Se atienden con {millones(c.presupuesto)}</h3>
        <ol className="plan__lista">{dentro.map(grupo)}</ol>
        {dentro.length === 0 && <p className="plan__ayuda">Con este presupuesto no alcanza para ninguna zona.</p>}
        {fuera.length > 0 && (
          <>
            <h3 className="plan__bloque">No caben con este presupuesto</h3>
            <p className="plan__ayuda">Con su número de orden. Entran si sube el presupuesto o si con ellas se suman más puntos que con las elegidas.</p>
            <ol className="plan__lista">{fuera.map(grupo)}</ol>
          </>
        )}
      </section>
    </div>
  );
}
