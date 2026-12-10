// Plan de prevención: cada inmueble en riesgo recibe una medida por reglas; se agrupan por zona y medida,
// se ordenan por beneficio / costo para leerlos y se elige la combinación que más beneficio suma con el presupuesto.

import type { AlternativaMedida, CostoReferencia, EfectosMedidas, Inmueble, Medida, MetaReduccion, ParametrosPlan, Plan, PlanZona, Posicion, ResultadoInmueble } from "@cauce/contrato";
import { PARAMETROS_POR_DEFECTO, planSinPersonas } from "@cauce/contrato";
import { aplicarEfecto, asignarPosiciones, vulnerables, type DatosMotor, type Efecto } from "./riesgo.js";

export const EFECTOS_POR_DEFECTO: EfectosMedidas = {
  reubicar: { E: 0 },
  mitigar_obra: { factorA: 0.5 },
  mitigar_mejoramiento: { factorVf: 0.5 },
  vigilar: { factorVf: 0.8 },
  comunicar: { factorVs: 0.8 },
};

export const PARAMETROS_PLAN_POR_DEFECTO: ParametrosPlan = {
  // Con el sample, atender todo cuesta unos $25.800 M; por defecto se simula una decisión real.
  presupuesto_cop: 10_000_000_000,
  modelo: PARAMETROS_POR_DEFECTO,
  efectos: EFECTOS_POR_DEFECTO,
};

/** Costos de costos_referencia.csv (ficticios) y supuestos propios, marcados. */
export const COSTOS = {
  reubicacion_vivienda: 135_000_000,
  mejoramiento_vivienda: 28_000_000,
  muro_m: 3_200_000,
  drenaje_ladera_m: 650_000,
  canalizacion_m: 18_000_000,
  cortafuego_ha: 4_500_000,
  visita: 350_000,
  /** Supuesto propio: simulacro, ruta de evacuación y mensajes, por hogar. */
  comunicacion_hogar: 100_000,
  /** Supuesto propio: metros de obra por inmueble protegido. */
  muro_m_por_inmueble: 10,
  canalizacion_m_por_inmueble: 4,
  canalizacion_m_minimo: 100,
} as const;

export type TablaCostos = { -readonly [K in keyof typeof COSTOS]: number };

/** Palabras que reconocen cada costo en la columna `intervencion` de costos_referencia. */
const COSTO_POR_INTERVENCION: [RegExp, keyof typeof COSTOS][] = [
  [/reubic/i, "reubicacion_vivienda"],
  [/mejoramiento/i, "mejoramiento_vivienda"],
  [/muro/i, "muro_m"],
  [/drenaje/i, "drenaje_ladera_m"],
  [/canaliz|control de inundaci/i, "canalizacion_m"],
  [/cortafuego/i, "cortafuego_ha"],
  [/visita/i, "visita"],
];

/**
 * Tabla de costos del plan a partir de la versión vigente de costos_referencia: cada intervención se reconoce por
 * palabras clave; lo que no venga (o los supuestos propios) queda con el valor por defecto.
 */
export function costosDesde(referencia: CostoReferencia[] | undefined): TablaCostos {
  const tabla: TablaCostos = { ...COSTOS };
  for (const c of referencia ?? []) {
    const clave = COSTO_POR_INTERVENCION.find(([re]) => re.test(c.intervencion))?.[1];
    if (clave && c.costo_referencia_cop > 0) tabla[clave] = c.costo_referencia_cop;
  }
  return tabla;
}

export const ETIQUETA_MEDIDA: Record<Medida, string> = {
  reubicar: "Reubicar",
  mitigar_obra: "Mitigar con obra",
  mitigar_mejoramiento: "Mitigar con mejoramiento",
  vigilar: "Vigilar y controlar la ocupación",
  comunicar: "Comunicar a las familias",
};

// ---------- Reglas ----------

interface Asignacion {
  medida: Medida;
  regla: string;
}

/** Regla de decisión por inmueble. El orden importa: gana la primera que aplica. */
export function asignarMedida(inm: Inmueble, r: Pick<ResultadoInmueble, "nivel" | "Vf" | "Vs">): Asignacion | null {
  const enRiesgo = r.nivel === "critico" || r.nivel === "alto";
  if (enRiesgo && inm.tipo_amenaza === "deslizamiento" && inm.nivel_amenaza === "alta" && r.Vf >= 0.6) {
    return { medida: "reubicar", regla: "R1 · Deslizamiento con amenaza alta y vivienda frágil (Vf ≥ 0,6): no se puede mitigar" };
  }
  if (enRiesgo && inm.tipo_amenaza === "inundacion" && (inm.nivel_amenaza === "alta" || (inm.distancia_cauce_m ?? Infinity) <= 100)) {
    return { medida: "mitigar_obra", regla: "R2 · Inundación alta o a menos de 100 m del cauce: canalización del tramo" };
  }
  if (enRiesgo && inm.tipo_amenaza === "deslizamiento") {
    return { medida: "mitigar_obra", regla: "R3 · Deslizamiento en riesgo alto: muro de contención y drenaje" };
  }
  if (enRiesgo && inm.tipo_amenaza === "incendio_forestal" && (inm.nivel_amenaza === "alta" || (inm.distancia_vegetacion_m ?? Infinity) <= 100)) {
    return { medida: "mitigar_obra", regla: "R4 · Vegetación a menos de 100 m o amenaza alta: franja cortafuego" };
  }
  if (enRiesgo && r.Vf >= 0.5) {
    return { medida: "mitigar_mejoramiento", regla: "R5 · Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural" };
  }
  if (enRiesgo || inm.marcas.includes("construccion_nueva")) {
    return { medida: "vigilar", regla: inm.marcas.includes("construccion_nueva") ? "R6 · Construcción nueva en zona de amenaza: visita y control de la ocupación" : "R6 · Riesgo alto con vivienda resistente: visita técnica y seguimiento" };
  }
  if (r.nivel === "medio" && r.Vs >= 0.6) {
    return { medida: "comunicar", regla: "R7 · Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro" };
  }
  return null;
}

function efectoDe(medida: Medida, efectos: EfectosMedidas): Efecto {
  return efectos[medida];
}

/** La otra opción para comparar: reubicar frente a mitigar. Vigilar y comunicar no se comparan. */
export function alternativaDe(medida: Medida): Medida | null {
  if (medida === "reubicar") return "mitigar_obra";
  if (medida === "mitigar_obra" || medida === "mitigar_mejoramiento") return "reubicar";
  return null;
}

/** Por qué se queda la medida elegida frente a la alternativa, con las cifras de las dos. */
export function concluir(
  elegida: { medida: Medida; costo_cop: number; criticos_antes: number; criticos_despues: number },
  alt: { medida: Medida; costo_cop: number; criticos_despues: number },
): string {
  const baja = elegida.criticos_antes - elegida.criticos_despues;
  const bajaAlt = elegida.criticos_antes - alt.criticos_despues;
  const diferencia = alt.costo_cop - elegida.costo_cop;
  const otra = ETIQUETA_MEDIDA[alt.medida].toLowerCase();
  const esta = ETIQUETA_MEDIDA[elegida.medida].toLowerCase();
  const costo = diferencia >= 0 ? `${pesos(diferencia)} más` : `${pesos(-diferencia)} menos`;
  if (!elegida.criticos_antes) {
    return diferencia > 0
      ? `Sin inmuebles críticos: ${otra} costaría ${costo} para el mismo fin; se elige ${esta}.`
      : `Sin inmuebles críticos: ${otra} costaría ${costo}, pero ${esta} es la medida que corresponde a esta amenaza.`;
  }
  const criticos = (n: number) => (n === 1 ? "1 crítico" : `${n} críticos`);
  const mismos = baja === 1 ? "el mismo inmueble crítico" : `los mismos ${baja} críticos`;
  const Otra = ETIQUETA_MEDIDA[alt.medida];
  if (bajaAlt < baja) return `${Otra} costaría ${costo} y bajaría ${criticos(bajaAlt)} de ${elegida.criticos_antes} (con ${esta}, ${baja}): se elige ${esta} porque protege a más familias.`;
  if (bajaAlt > baja) return `${Otra} bajaría ${criticos(bajaAlt)} de ${elegida.criticos_antes} (con ${esta}, ${baja}), pero costaría ${costo}: con ${esta} el presupuesto alcanza para más zonas.`;
  if (diferencia > 0) return `${Otra} bajaría ${mismos}, pero costaría ${costo}: ${esta} logra lo mismo por menos.`;
  if (elegida.medida === "reubicar") return `${Otra} costaría ${costo} y en el modelo bajaría ${mismos}, pero se mantiene reubicar: en ladera con amenaza alta y vivienda frágil una obra no garantiza que la casa resista (regla R1).`;
  return `${Otra} costaría apenas ${costo} para el mismo efecto, pero se prefiere ${esta}: no saca a las familias de su barrio y la obra protege el tramo entero, no solo estas viviendas.`;
}

// ---------- Geometría para costos ----------

function longitudM(coords: Posicion[]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1]!;
    const [lon2, lat2] = coords[i]!;
    const rad = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
    total += 2 * 6_371_000 * Math.asin(Math.sqrt(a));
  }
  return total;
}

function areaHa(anillo: Posicion[]): number {
  const lat0 = (anillo.reduce((s, p) => s + p[1], 0) / anillo.length) * (Math.PI / 180);
  const xy = anillo.map(([lon, lat]) => [lon * 111_320 * Math.cos(lat0), lat * 110_540] as const);
  let a = 0;
  for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) a += (xy[j]![0] + xy[i]![0]) * (xy[j]![1] - xy[i]![1]);
  return Math.abs(a / 2) / 10_000;
}

function medidasZona(datos: Pick<DatosMotor, "zonas">) {
  const cauce = new Map<string, number>();
  const hectareas = new Map<string, number>();
  for (const f of datos.zonas.features) {
    const p = f.properties;
    if (f.geometry.type === "LineString") cauce.set(p.id_zona, (cauce.get(p.id_zona) ?? 0) + longitudM(f.geometry.coordinates));
    if (f.geometry.type === "Polygon" && p.elemento === "zona" && p.nivel_amenaza === "alta") hectareas.set(p.id_zona, areaHa(f.geometry.coordinates[0]!));
  }
  return { cauce, hectareas };
}

function costoGrupo(medida: Medida, inmuebles: Inmueble[], id_zona: string, geo: ReturnType<typeof medidasZona>, hogares: number, COSTOS: TablaCostos): number {
  const n = inmuebles.length;
  switch (medida) {
    case "reubicar":
      return n * COSTOS.reubicacion_vivienda;
    case "mitigar_mejoramiento":
      return n * COSTOS.mejoramiento_vivienda;
    case "vigilar":
      return n * COSTOS.visita;
    case "comunicar":
      return hogares * COSTOS.comunicacion_hogar;
    case "mitigar_obra": {
      const tipo = inmuebles[0]!.tipo_amenaza;
      if (tipo === "inundacion") {
        const largo = geo.cauce.get(id_zona) ?? Infinity;
        const metros = Math.min(largo, Math.max(COSTOS.canalizacion_m_minimo, COSTOS.canalizacion_m_por_inmueble * n));
        return Math.round(metros * COSTOS.canalizacion_m);
      }
      if (tipo === "deslizamiento") return n * COSTOS.muro_m_por_inmueble * (COSTOS.muro_m + COSTOS.drenaje_ladera_m);
      return Math.round((geo.hectareas.get(id_zona) ?? 1) * COSTOS.cortafuego_ha);
    }
  }
}

// ---------- Plan ----------

/**
 * Pesos colombianos para leer de un vistazo: en millones desde $1 M ($10.000 M, $2,4 M) y en pesos por debajo
 * ($350.000), para que una visita no aparezca como "$0 M". Lo usan el plan, la app y el documento del plan.
 */
export function pesos(cop: number): string {
  const n = Math.round(cop);
  if (Math.abs(n) < 1_000_000) return `$${n.toLocaleString("es-CO")}`;
  const m = n / 1_000_000;
  return `$${m.toLocaleString("es-CO", { maximumFractionDigits: Math.abs(m) < 10 ? 1 : 0 })} M`;
}
const millones = pesos;

/** «1 inmueble», «3 inmuebles»; «la vivienda», «las 3 viviendas». */
const cuantos = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;

/** Qué se propone hacer, dicho como lo diría un funcionario: sale de la medida y de la regla que la eligió. */
function queSeHace(g: Pick<PlanZona, "medida" | "regla" | "inmuebles">): string {
  const n = g.inmuebles.length;
  const regla = g.regla.split(" · ")[0];
  const inmuebles = cuantos(n, "inmueble", "inmuebles");
  const viviendas = cuantos(n, "vivienda", "viviendas");
  switch (g.medida) {
    case "reubicar":
      return `lo más seguro es reubicar a las familias de ${viviendas} en ladera con amenaza alta: son tan frágiles que una obra no garantiza su seguridad.`;
    case "mitigar_obra":
      if (regla === "R2") return `conviene canalizar el tramo del cauce que pasa junto a ${inmuebles}.`;
      if (regla === "R3") return `conviene construir muros de contención y drenaje en la ladera donde están ${inmuebles}.`;
      return `conviene abrir una franja cortafuego entre la vegetación y ${inmuebles} que están cerca.`;
    case "mitigar_mejoramiento":
      return `conviene reforzar ${n === 1 ? "la vivienda" : `las ${viviendas}`}: el riesgo viene sobre todo de lo frágil de la construcción.`;
    case "vigilar":
      return regla === "R6" && /Construcción nueva/.test(g.regla)
        ? `hay que visitar ${inmuebles} construidos hace poco en zona de amenaza y controlar que la ocupación no siga creciendo.`
        : `basta con una visita técnica y seguimiento a ${inmuebles}: las viviendas son resistentes.`;
    case "comunicar":
      return `lo que más ayuda es hablar con las familias de ${inmuebles} y hacer un simulacro: saber qué hacer baja el riesgo.`;
  }
}

function justificar(g: Omit<PlanZona, "orden" | "justificacion" | "dentro_presupuesto">, nombreZona: string): string {
  // Sin personas ni vulnerables: una intervención puede cubrir un solo inmueble y la cifra señalaría esa casa.
  const bajan = g.criticos_antes - g.criticos_despues;
  const efecto = !g.criticos_antes
    ? "No hay inmuebles críticos: reduce el riesgo de los que están en alto o medio."
    : bajan === g.criticos_antes
      ? g.criticos_antes === 1
        ? "Con eso, su inmueble crítico baja de nivel."
        : `Con eso, sus ${g.criticos_antes} inmuebles críticos bajan de nivel.`
      : bajan > 0
        ? `Con eso, ${bajan} de sus ${g.criticos_antes} inmuebles críticos bajan de nivel.`
        : `No alcanza para bajar de nivel a ${g.criticos_antes === 1 ? "su inmueble crítico" : `sus ${g.criticos_antes} críticos`}, pero reduce su riesgo.`;
  return `En ${nombreZona}, ${queSeHace(g)} ${efecto} Cuesta unos ${millones(g.costo_cop)}.`;
}

export interface ResultadoPlan {
  plan: Plan;
  /** Resultados por inmueble si se ejecuta el plan (para el antes y después del mapa). */
  despues: ResultadoInmueble[];
}

/**
 * Genera el plan a partir de los resultados actuales (`antes`). Solo necesita inmuebles y zonas, no hogares:
 * el efecto de cada medida se simula sobre los factores A, Vf, Vs y E de cada resultado.
 */
/** Tamaño máximo de la tabla de la mochila (grupos × unidades de presupuesto): por encima, la unidad crece. */
const MAXIMO_TABLA = 10_000_000;

/**
 * Mochila 0/1: qué grupos tomar para sumar el mayor beneficio sin pasar el presupuesto. Exacta en millones de pesos: el
 * costo se redondea hacia arriba y el presupuesto hacia abajo, así que lo elegido nunca pasa del presupuesto real. Si
 * la tabla quedara enorme (muchos grupos o un presupuesto muy alto), la unidad pasa a varios millones. Si todo cabe, se
 * toma todo. Devuelve, en el orden recibido, si cada grupo se toma.
 */
export function mejorCombinacion(grupos: { costo_cop: number; beneficio: number }[], presupuesto_cop: number): boolean[] {
  const total = grupos.reduce((s, g) => s + g.costo_cop, 0);
  if (total <= presupuesto_cop) return grupos.map(() => true);
  const n = grupos.length;
  let unidad = 1_000_000;
  while (n * Math.floor(presupuesto_cop / unidad) > MAXIMO_TABLA) unidad *= 2;
  const capacidad = Math.floor(presupuesto_cop / unidad);
  const costo = grupos.map((g) => Math.max(0, Math.ceil(g.costo_cop / unidad)));
  const mejor = new Float64Array(capacidad + 1);
  const toma = grupos.map(() => new Uint8Array(capacidad + 1));
  grupos.forEach((g, i) => {
    for (let b = capacidad; b >= costo[i]!; b--) {
      const con = mejor[b - costo[i]!]! + g.beneficio;
      // Solo si mejora de verdad: a igual beneficio se queda lo que ya estaba (los de más rendimiento van antes).
      if (con > mejor[b]! + 1e-9) {
        mejor[b] = con;
        toma[i]![b] = 1;
      }
    }
  });
  const elegidos = grupos.map(() => false);
  let b = capacidad;
  for (let i = n - 1; i >= 0; i--) {
    if (toma[i]![b]) {
      elegidos[i] = true;
      b -= costo[i]!;
    }
  }
  return elegidos;
}

export function generarPlan(
  datos: Pick<DatosMotor, "inmuebles" | "zonas"> & { costos?: CostoReferencia[] },
  parametros: ParametrosPlan,
  ids: { id_plan: string; id_carga: string; autor: string; fecha: string },
  antes: ResultadoInmueble[],
): ResultadoPlan {
  const modelo = parametros.modelo;
  const porId = new Map(datos.inmuebles.map((i) => [i.id_inmueble, i]));
  const resultadosAntes = new Map(antes.map((r) => [r.id_inmueble, aplicarEfecto(r, {}, modelo)]));
  const nombreZona = new Map(datos.zonas.features.map((f) => [f.properties.id_zona, f.properties.nombre_zona]));
  const geo = medidasZona(datos);
  const costos = costosDesde(datos.costos);

  // 1. Medida por inmueble y efecto simulado.
  const grupos = new Map<string, { id_zona: string; medida: Medida; regla: string; inmuebles: Inmueble[] }>();
  const despuesSiSeAplica = new Map<string, ResultadoInmueble>();
  for (const inm of datos.inmuebles) {
    const r = resultadosAntes.get(inm.id_inmueble)!;
    const a = asignarMedida(inm, r);
    if (!a) continue;
    const clave = `${inm.id_zona}|${a.medida}`;
    const g = grupos.get(clave) ?? { id_zona: inm.id_zona, medida: a.medida, regla: a.regla, inmuebles: [] };
    g.inmuebles.push(inm);
    grupos.set(clave, g);
    const efecto = efectoDe(a.medida, parametros.efectos);
    despuesSiSeAplica.set(inm.id_inmueble, aplicarEfecto(r, efecto, modelo));
  }

  // 2. Beneficio y costo por grupo.
  const candidatos = [...grupos.values()].map((g) => {
    let criticos_antes = 0;
    let criticos_despues = 0;
    let beneficio = 0; // críticos que bajan, ponderados por personas vulnerables
    let alivio = 0; // reducción del puntaje, para ordenar lo que no baja críticos
    let hogares = 0;
    for (const inm of g.inmuebles) {
      const r0 = resultadosAntes.get(inm.id_inmueble)!;
      const r1 = despuesSiSeAplica.get(inm.id_inmueble)!;
      hogares += inm.num_hogares;
      if (r0.nivel === "critico") criticos_antes++;
      if (r1.nivel === "critico") criticos_despues++;
      if (r0.nivel === "critico" && r1.nivel !== "critico") {
        beneficio += 1 + 0.5 * vulnerables(inm);
      }
      alivio += r0.puntaje - r1.puntaje;
    }
    const costo_cop = costoGrupo(g.medida, g.inmuebles, g.id_zona, geo, hogares, costos);
    const costoM = Math.max(1, costo_cop / 1_000_000);

    // Comparación mitigar vs. reubicar: la otra opción sobre los mismos inmuebles.
    let alternativa: AlternativaMedida | undefined;
    const otra = alternativaDe(g.medida);
    if (otra) {
      const efecto = efectoDe(otra, parametros.efectos);
      const criticosAlt = g.inmuebles.filter((inm) => aplicarEfecto(resultadosAntes.get(inm.id_inmueble)!, efecto, modelo).nivel === "critico").length;
      const alt = { medida: otra, costo_cop: costoGrupo(otra, g.inmuebles, g.id_zona, geo, hogares, costos), criticos_despues: criticosAlt };
      alternativa = { ...alt, conclusion: concluir({ medida: g.medida, costo_cop, criticos_antes, criticos_despues }, alt) };
    }
    return {
      g,
      // Primero lo que baja críticos (por millón invertido); después, lo que solo alivia. El beneficio pesa a las
      // personas vulnerables, pero no sale en la fila: por grupo señalaría casas.
      bajaCriticos: beneficio > 0,
      beneficio,
      prioridad: beneficio > 0 ? beneficio / costoM : alivio / costoM,
      fila: {
        id_zona: g.id_zona,
        medida: g.medida,
        regla: g.regla,
        inmuebles: g.inmuebles.map((i) => i.id_inmueble),
        costo_cop,
        criticos_antes,
        criticos_despues,
        ...(alternativa ? { alternativa } : {}),
      },
    };
  });

  // 3. Orden para leer: por beneficio / costo (rendimiento). Selección: la combinación de grupos que bajan críticos que
  // más beneficio suma dentro del presupuesto (mochila 0/1); con lo que sobre, los que solo alivian, en su orden.
  candidatos.sort((a, b) => Number(b.bajaCriticos) - Number(a.bajaCriticos) || b.prioridad - a.prioridad || b.fila.criticos_antes - a.fila.criticos_antes);
  const deCriticos = candidatos.filter((c) => c.bajaCriticos);
  const elegidos = mejorCombinacion(
    deCriticos.map((c) => ({ costo_cop: c.fila.costo_cop, beneficio: c.beneficio })),
    parametros.presupuesto_cop,
  );
  const ejecutar = new Set(deCriticos.filter((_, i) => elegidos[i]));
  let restante = parametros.presupuesto_cop - [...ejecutar].reduce((s, c) => s + c.fila.costo_cop, 0);
  for (const c of candidatos) {
    if (c.bajaCriticos || c.fila.costo_cop > restante) continue;
    ejecutar.add(c);
    restante -= c.fila.costo_cop;
  }
  const zonas: PlanZona[] = candidatos.map((c, i) => ({
    orden: i + 1,
    ...c.fila,
    dentro_presupuesto: ejecutar.has(c),
    justificacion: justificar(c.fila, nombreZona.get(c.fila.id_zona) ?? c.fila.id_zona),
  }));

  // 4. Meta: se recalcula con las medidas que caben en el presupuesto.
  const ejecutados = new Set(zonas.filter((z) => z.dentro_presupuesto).flatMap((z) => z.inmuebles));
  const despues = asignarPosiciones(
    datos.inmuebles.map((inm) => (ejecutados.has(inm.id_inmueble) ? despuesSiSeAplica.get(inm.id_inmueble)! : resultadosAntes.get(inm.id_inmueble)!)),
    datos.inmuebles,
  );
  const vulnerablesBajan = { menores_5: 0, adultos_mayores: 0, personas_discapacidad: 0 };
  const meta: MetaReduccion = { criticos_antes: 0, criticos_despues: 0, inmuebles_bajan: 0, personas_bajan: 0, vulnerables_bajan: vulnerablesBajan, costo_total_cop: 0, zonas_atendidas: 0 };
  for (const r1 of despues) {
    const r0 = resultadosAntes.get(r1.id_inmueble)!;
    const inm = porId.get(r1.id_inmueble)!;
    if (r0.nivel === "critico") meta.criticos_antes++;
    if (r1.nivel === "critico") meta.criticos_despues++;
    if (r0.nivel === "critico" && r1.nivel !== "critico") {
      meta.inmuebles_bajan++;
      meta.personas_bajan += inm.num_personas;
      vulnerablesBajan.menores_5 += inm.menores_5;
      vulnerablesBajan.adultos_mayores += inm.adultos_mayores;
      vulnerablesBajan.personas_discapacidad += inm.personas_discapacidad;
    }
  }
  const dentro = zonas.filter((z) => z.dentro_presupuesto);
  meta.costo_total_cop = dentro.reduce((s, z) => s + z.costo_cop, 0);
  meta.zonas_atendidas = new Set(dentro.map((z) => z.id_zona)).size;

  return {
    plan: planSinPersonas({ ...ids, estado: "borrador", aprobado_por: null, parametros, zonas, meta }),
    despues,
  };
}
