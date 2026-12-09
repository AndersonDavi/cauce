// Panel "por qué": qué variables subieron el puntaje de un inmueble.

import type { Contribucion, Factor } from "@cauce/contrato";
import { Barra, Boton, ChipNivel, COLOR_AMENAZA, COLOR_FACTOR, ETIQUETA_AMENAZA, ETIQUETA_FACTOR, IconoAmenaza, numero, unDecimal } from "../ui";
import { useEffect, useState } from "react";
import { useCauce } from "../estado/cauce";
import { ModalFicha } from "../ficha/ModalFicha";

const FACTORES: Factor[] = ["amenaza", "fisica", "social"];

const MARCA: Record<string, string> = {
  coordenadas_invertidas_corregidas: "Coordenadas corregidas (venían invertidas)",
  barrio_normalizado: "Nombre del barrio normalizado",
  material_imputado: "Material sin dato: se usó el más común de la zona",
  estado_imputado: "Estado sin dato: se usó el más común de la zona",
  construccion_nueva: "Construcción nueva (2026) en zona de amenaza",
  sin_visita_tecnica: "Nunca visitado por Gestión del Riesgo",
  valor_corregido: "Algún dato venía ilegible: se usó el valor más común de la zona",
};

// Datos del hogar: no se muestran junto a la dirección. Por defecto la ficha dice qué variable pesó y cuánto aportó, sin
// conteos ni categorías de las personas que viven ahí; "Ver composición del hogar" las revela (solo funcionarios) y
// se vuelve a ocultar al cambiar de inmueble.
const GENERICA: Record<string, string> = {
  dependientes: "Población dependiente (menores, mayores o con discapacidad)",
  grupo_sisben: "Condición socioeconómica (SISBÉN)",
  tenencia: "Tenencia de la vivienda",
  num_personas: "Personas en el hogar",
  estrato: "Estrato",
};

export function Detalle() {
  const { seleccion, seleccionar, inmueblePorId, resultadoPorId, datos, parametros, rol } = useCauce();
  const [verFicha, setVerFicha] = useState(false);
  const [verHogar, setVerHogar] = useState(false);
  useEffect(() => setVerHogar(false), [seleccion]);
  const puedeVerHogar = rol !== "publico";
  if (!seleccion) return null;
  const inm = inmueblePorId.get(seleccion);
  const r = resultadoPorId.get(seleccion);
  if (!inm || !r) return null;
  const zona = datos?.zonas.features.find((f) => f.properties.id_zona === inm.id_zona)?.properties.nombre_zona;
  const valorFactor: Record<Factor, number> = { amenaza: r.A, fisica: r.Vf, social: r.Vs, exposicion: r.E };
  const pesoFactor: Partial<Record<Factor, number>> = { fisica: parametros.pesos.wf, social: parametros.pesos.ws };

  return (
    <aside className="detalle ui-aparecer" aria-label={`Por qué ${inm.id_inmueble} tiene su puntaje`}>
      <header className="detalle__cabecera">
        <div>
          <span className="detalle__id">
            {inm.id_inmueble} · posición {numero(r.posicion)}
          </span>
          <h2 className="detalle__titulo">{inm.direccion_aprox}</h2>
          <span className="detalle__sub">
            {inm.barrio} · {zona ?? inm.id_zona}
          </span>
        </div>
        <Boton variante="fantasma" tamano="s" onClick={() => seleccionar(null)} aria-label="Cerrar">
          ✕
        </Boton>
      </header>

      <div className="detalle__puntaje">
        <span className="detalle__numero">{unDecimal(r.puntaje)}</span>
        <ChipNivel nivel={r.nivel} />
      </div>
      <Boton variante="secundario" bloque onClick={() => setVerFicha(true)}>
        Ficha para la familia
      </Boton>
      {verFicha && <ModalFicha id_inmueble={inm.id_inmueble} onCerrar={() => setVerFicha(false)} />}
      <p className="detalle__formula">
        100 × A {unDecimal(r.A * 100)} % × ({parametros.pesos.wf} · Vf {unDecimal(r.Vf * 100)} % + {parametros.pesos.ws} · Vs {unDecimal(r.Vs * 100)} %) × E {r.E}
      </p>

      {FACTORES.map((f) => {
        const contribuciones = r.contribuciones.filter((c) => c.factor === f).sort((a, b) => b.aporte - a.aporte);
        return (
          <section key={f} className="detalle__factor">
            <div className="detalle__factor-cabecera">
              <span>
                {ETIQUETA_FACTOR[f]}
                {pesoFactor[f] !== undefined && <span className="detalle__peso"> · peso {pesoFactor[f]}</span>}
              </span>
              <strong>{unDecimal(valorFactor[f] * 100)} %</strong>
            </div>
            {/* La amenaza va en el color de su tipo (inundación azul, deslizamiento café, incendio naranja). */}
            <Barra valor={valorFactor[f]} color={f === "amenaza" ? COLOR_AMENAZA[inm.tipo_amenaza] : COLOR_FACTOR[f]} etiqueta={ETIQUETA_FACTOR[f]} />
            <ul className="detalle__variables">
              {contribuciones.map((c: Contribucion) => (
                <li key={c.variable} className={c.aporte === 0 ? "detalle__variable detalle__variable--nula" : "detalle__variable"}>
                  <span>
                    {c.factor === "social" && !verHogar ? (GENERICA[c.variable] ?? "Dato del hogar") : c.etiqueta}
                    {c.imputado && <span className="detalle__imputado"> · sin dato</span>}
                  </span>
                  <span className="detalle__aporte">+{unDecimal(c.aporte * 100)}</span>
                </li>
              ))}
            </ul>
            {f === "social" && puedeVerHogar && (
              <Boton variante="fantasma" tamano="s" onClick={() => setVerHogar(!verHogar)} aria-pressed={verHogar}>
                {verHogar ? "Ocultar composición del hogar" : "Ver composición del hogar"}
              </Boton>
            )}
          </section>
        );
      })}

      <section className="detalle__factor">
        <div className="detalle__factor-cabecera">
          <span className="detalle__amenaza">
            <IconoAmenaza tipo={inm.tipo_amenaza} tamano={18} /> {ETIQUETA_AMENAZA[inm.tipo_amenaza]}
          </span>
          <span className="detalle__peso">{inm.fuente_amenaza}</span>
        </div>
        {inm.marcas.length > 0 && (
          <ul className="detalle__marcas">
            {inm.marcas.map((m) => (
              <li key={m}>{MARCA[m] ?? m}</li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
