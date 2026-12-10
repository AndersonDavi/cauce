// Pestaña Datos: cómo se calcula el riesgo (fórmula y pesos internos de cada factor) y la calidad de la carga (qué se
// encontró y qué se hizo con cada hallazgo).

import { ESCALAS, PESOS } from "@cauce/motor";
import { Barra, BarraPesos, Cifra, COLOR_FACTOR, EscalaCortes, ETIQUETA_FACTOR, Formula, Latex, numero, Tarjeta } from "../ui";
import { useCauce } from "../estado/cauce";
import { MODO } from "../api/cliente";

/** 0.35 → «0,35» (texto) y «0{,}35» (LaTeX: sin las llaves, KaTeX deja un espacio tras la coma). */
const dec = (x: number) => String(x).replace(".", ",");
const decTex = (x: number) => String(x).replace(".", "{,}");
const pct = (x: number) => `${Math.round(x * 100)} %`;

interface Variable {
  nombre: string;
  peso: number;
  /** Cómo se lleva la variable a un número de 0 a 1. */
  medida: string;
}
type FactorPonderado = "amenaza" | "fisica" | "social";

const { amenaza: PA, fisica: PF, social: PS } = PESOS;
const E = ESCALAS;

/** Las variables de cada factor con su peso, tal como las usa el motor (packages/motor/src/riesgo.ts). */
const VARIABLES: Record<FactorPonderado, Variable[]> = {
  amenaza: [
    { nombre: "Nivel de amenaza de la zona", peso: PA.nivel, medida: `Alta ${dec(E.nivelAmenaza.alta)} · media ${dec(E.nivelAmenaza.media)} · baja ${dec(E.nivelAmenaza.baja)}` },
    {
      nombre: "Cercanía a la amenaza",
      peso: PA.cercania,
      medida: `Según el tipo: a menos distancia del cauce (hasta ${E.distanciaCauceMax} m), más pendiente (de ${E.pendienteMin} % a ${E.pendienteMax} %) o menos distancia a la vegetación (hasta ${E.distanciaVegetacionMax} m), más cerca de 1`,
    },
    { nombre: "Historial de emergencias", peso: PA.historial, medida: "Emergencias de la zona desde 2015, frente a la zona que más ha tenido" },
  ],
  fisica: [
    { nombre: "Material predominante", peso: PF.material, medida: `Bloque o concreto ${dec(E.material["Bloque/concreto"])} … materiales recuperados ${dec(E.material["Materiales recuperados"])}` },
    { nombre: "Estado estructural", peso: PF.estado, medida: `Bueno ${dec(E.estado.Bueno)} · regular ${dec(E.estado.Regular)} · malo ${dec(E.estado.Malo)}` },
    { nombre: "Ocupación", peso: PF.ocupacion, medida: "Informal 1 · formal 0" },
    { nombre: "Alcantarillado", peso: PF.alcantarillado, medida: "Sin alcantarillado 1 · con alcantarillado 0" },
    { nombre: "Muro de contención", peso: PF.muro, medida: "Solo en deslizamiento: sin muro 1 · con muro 0" },
    { nombre: "Eventos previos en el inmueble", peso: PF.eventos, medida: "De 0 a 3 o más eventos" },
    { nombre: "Construcción nueva sin visita", peso: PF.nueva_sin_visita, medida: "De 2026 sin visita técnica 1 · ya visitada 0,5" },
  ],
  social: [
    { nombre: "Población dependiente", peso: PS.dependientes, medida: "Menores de 5, adultos mayores y personas con discapacidad sobre el total; desde el 60 % cuenta 1" },
    { nombre: "SISBÉN", peso: PS.sisben, medida: `A ${dec(E.sisben.A)} · B ${dec(E.sisben.B)} · C ${dec(E.sisben.C)} · D ${dec(E.sisben.D)} (el peor hogar del inmueble)` },
    { nombre: "Tenencia de la vivienda", peso: PS.tenencia, medida: `Posesión sin título ${dec(E.tenencia["Posesión sin título"])} … propia ${dec(E.tenencia.Propia)}` },
    { nombre: "Personas en el hogar", peso: PS.personas, medida: "De 0 a 10 o más personas" },
    { nombre: "Estrato", peso: PS.estrato, medida: `Estrato 1 vale ${dec(E.estrato[1] ?? 1)} · estrato 2, ${dec(E.estrato[2] ?? 0.6)} · estrato 3, ${dec(E.estrato[3] ?? 0.3)}` },
  ],
};

const SIMBOLO: Record<FactorPonderado, string> = { amenaza: "A", fisica: "V_f", social: "V_s" };

/** Un factor: su fórmula con los pesos y, por variable, cuánto pesa y cómo se mide. */
function Factor({ factor }: { factor: FactorPonderado }) {
  const variables = VARIABLES[factor];
  const total = variables.reduce((s, v) => s + v.peso, 0);
  return (
    <Tarjeta className="modelo__factor">
      <h4 className="modelo__factor-titulo">
        <span className="modelo__punto" style={{ background: COLOR_FACTOR[factor] }} />
        {ETIQUETA_FACTOR[factor]} <Latex texto={SIMBOLO[factor]} />
      </h4>
      <ul className="modelo__variables">
        {variables.map((v) => (
          <li key={v.nombre} className="modelo__variable">
            <span className="modelo__variable-cabecera">
              <span>{v.nombre}</span>
              <strong>{pct(v.peso / total)}</strong>
            </span>
            <Barra valor={v.peso / Math.max(...variables.map((x) => x.peso))} color={COLOR_FACTOR[factor]} etiqueta={`${v.nombre}: ${pct(v.peso / total)}`} />
            <span className="modelo__medida">{v.medida}</span>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

/** La fórmula del puntaje, qué es cada símbolo, los pesos vigentes y los pesos internos de cada factor. */
function Modelo() {
  const { parametros } = useCauce();
  const { wf, ws } = parametros.pesos;
  return (
    <section className="modelo" aria-labelledby="modelo-titulo">
      <h3 id="modelo-titulo" className="modelo__titulo">
        Cómo se calcula el riesgo
      </h3>
      <Formula texto={String.raw`R = 100 \cdot A \cdot \left( w_f\,V_f + w_s\,V_s \right) \cdot E`} leyenda="Puntaje de riesgo de cada inmueble, de 0 a 100" />
      <dl className="modelo__simbolos">
        <dt>
          <Latex texto="A" />
        </dt>
        <dd>Amenaza del sitio, de 0 a 1.</dd>
        <dt>
          <Latex texto="V_f,\ V_s" />
        </dt>
        <dd>Vulnerabilidad física y social, de 0 a 1.</dd>
        <dt>
          <Latex texto="w_f,\ w_s" />
        </dt>
        <dd>
          Cuánto pesa cada vulnerabilidad: hoy {dec(wf)} y {dec(ws)}. Se cambia en la pestaña Plan.
        </dd>
        <dt>
          <Latex texto="E" />
        </dt>
        <dd>Exposición: 1 si el inmueble está habitado, 0,5 si solo hay bienes.</dd>
      </dl>
      <BarraPesos partes={[{ etiqueta: "Física (wf)", valor: wf, color: COLOR_FACTOR.fisica }, { etiqueta: "Social (ws)", valor: ws, color: COLOR_FACTOR.social }]} />
      <p className="modelo__texto">
        La amenaza multiplica a la vulnerabilidad en lugar de sumarse: un inmueble muy frágil lejos de toda amenaza no queda en riesgo, y
        uno en zona de amenaza alta pero bien construido y sin familias vulnerables tampoco sube mucho.
      </p>
      <p className="modelo__texto">Cada factor es un promedio ponderado de variables llevadas a una escala de 0 a 1:</p>
      <Formula
        texto={String.raw`\text{factor} = \frac{\sum_i p_i\,x_i}{\sum_i p_i}`}
        leyenda="pᵢ es el peso de cada variable y xᵢ su valor de 0 a 1"
      />
      <p className="modelo__texto">Por ejemplo, la amenaza:</p>
      <Formula texto={String.raw`A = ${decTex(PA.nivel)}\,x_{\text{nivel}} + ${decTex(PA.cercania)}\,x_{\text{cercanía}} + ${decTex(PA.historial)}\,x_{\text{historial}}`} />
      <div className="modelo__factores">
        <Factor factor="amenaza" />
        <Factor factor="fisica" />
        <Factor factor="social" />
      </div>
      <p className="modelo__texto">
        El muro de contención solo cuenta en zonas de deslizamiento; donde no aplica, su peso se reparte entre las demás variables físicas.
        Un dato que falta en la carga (material, estado) se completa con lo más común de la zona o con un valor medio, y queda marcado como
        imputado en la ficha del inmueble.
      </p>
      <EscalaCortes medio={parametros.cortes.medio} alto={parametros.cortes.alto} critico={parametros.cortes.critico} />
    </section>
  );
}

const TITULO: Record<string, string> = {
  duplicado: "Filas duplicadas",
  coordenadas_invertidas: "Latitud y longitud invertidas",
  barrio_inconsistente: "Barrio con nombre inconsistente",
  vacio_material: "Material sin dato",
  vacio_estado: "Estado estructural sin dato",
  construccion_nueva: "Construcciones nuevas (2026)",
  sin_visita_tecnica: "Sin visita técnica",
  fila_invalida: "Filas inválidas",
};

export function Datos() {
  const { datos } = useCauce();
  if (!datos) return null;
  const { carga } = datos;
  const fecha = new Date(carga.fecha).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="datos ui-aparecer">
      <Modelo />
      <h3 className="modelo__titulo">Calidad de la carga</h3>
      <Tarjeta>
        <div className="datos__resumen">
          <Cifra compacta valor={numero(carga.reporte.filas_leidas)} etiqueta="filas leídas" />
          <Cifra compacta valor={numero(carga.reporte.filas_validas)} etiqueta="inmuebles válidos" />
          <Cifra compacta valor={numero(carga.hogares)} etiqueta="hogares" />
        </div>
        <p className="datos__meta">
          {carga.id_carga} · {carga.reporte.archivo} · {fecha} · {MODO === "mock" ? "datos de ejemplo" : carga.usuario}
        </p>
      </Tarjeta>
      <ul className="datos__hallazgos">
        {carga.reporte.hallazgos.map((h) => (
          <li key={h.tipo} className="datos__hallazgo">
            <div className="datos__hallazgo-cabecera">
              <strong>{TITULO[h.tipo] ?? h.tipo}</strong>
              <span className="datos__cantidad">{numero(h.cantidad)}</span>
            </div>
            <span className="datos__accion">{h.accion}</span>
            {h.cantidad <= 6 && <span className="datos__ids">{h.ids.join(", ")}</span>}
          </li>
        ))}
      </ul>
      <p className="datos__nota">Datos sintéticos del reto: no representan ningún mapa oficial de amenaza.</p>
    </div>
  );
}
