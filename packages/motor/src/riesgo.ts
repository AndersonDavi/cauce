// Puntaje de riesgo explicable por inmueble: R = 100 × A × (wf·Vf + ws·Vs) × E.
// Cada factor es un promedio ponderado de variables normalizadas a [0,1]; cada variable queda como `Contribucion`.

import {
  MINIMO_INMUEBLES_VULNERABLES,
  NIVELES,
  type ConteoNivel,
  type Contribucion,
  type EventoHistorico,
  type Factor,
  type Hogar,
  type Indicadores,
  type Inmueble,
  type InmuebleMapa,
  type NivelRiesgo,
  type ParametrosModelo,
  type ResultadoInmueble,
  type ZonasGeoJSON,
  type CostoReferencia,
} from "@cauce/contrato";

export interface DatosMotor {
  inmuebles: Inmueble[];
  hogares: Hogar[];
  zonas: ZonasGeoJSON;
  eventos?: EventoHistorico[];
  costos?: CostoReferencia[];
}

/** Modificadores que aplica una medida del plan sobre los factores. */
export interface Efecto {
  factorA?: number;
  factorVf?: number;
  factorVs?: number;
  E?: number;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const redondear = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

// ---------- Escalas (supuestos visibles en docs/modelo.md) ----------

export const ESCALAS = {
  nivelAmenaza: { alta: 0.85, media: 0.55, baja: 0.25 },
  material: { "Bloque/concreto": 0.2, Mixto: 0.5, Bahareque: 0.7, Madera: 0.8, "Materiales recuperados": 1 },
  estado: { Bueno: 0.1, Regular: 0.5, Malo: 1 },
  sisben: { A: 1, B: 0.75, C: 0.4, D: 0.15, "Sin encuesta": 0.5 },
  tenencia: { "Posesión sin título": 1, Arriendo: 0.6, "Familiar/cedida": 0.5, Propia: 0.2 },
  estrato: { 1: 1, 2: 0.6, 3: 0.3 } as Record<number, number>,
  /** Distancia (m) a partir de la cual la cercanía ya no suma. */
  distanciaCauceMax: 300,
  distanciaVegetacionMax: 250,
  /** Pendiente (%) desde la que empieza a sumar y en la que llega al máximo. */
  pendienteMin: 5,
  pendienteMax: 50,
} as const;

export const PESOS = {
  amenaza: { nivel: 0.5, cercania: 0.35, historial: 0.15 },
  fisica: { material: 0.25, estado: 0.25, ocupacion: 0.15, alcantarillado: 0.1, muro: 0.1, eventos: 0.1, nueva_sin_visita: 0.05 },
  social: { dependientes: 0.3, sisben: 0.25, tenencia: 0.15, personas: 0.15, estrato: 0.15 },
} as const;

// ---------- Contexto precalculado ----------

export interface Contexto {
  hogaresPorInmueble: Map<string, Hogar[]>;
  historialZona: Map<string, number>; // eventos de la zona / máximo de eventos por zona
  eventosZona: Map<string, number>;
}

export function crearContexto(datos: DatosMotor): Contexto {
  const hogaresPorInmueble = new Map<string, Hogar[]>();
  for (const h of datos.hogares) {
    const l = hogaresPorInmueble.get(h.id_inmueble) ?? [];
    l.push(h);
    hogaresPorInmueble.set(h.id_inmueble, l);
  }
  const eventosZona = new Map<string, number>();
  for (const e of datos.eventos ?? []) eventosZona.set(e.id_zona, (eventosZona.get(e.id_zona) ?? 0) + 1);
  const max = Math.max(1, ...eventosZona.values());
  const historialZona = new Map([...eventosZona].map(([z, n]) => [z, n / max]));
  return { hogaresPorInmueble, historialZona, eventosZona };
}

// ---------- Factores ----------

interface Termino {
  variable: string;
  etiqueta: string;
  valor: number;
  peso: number;
  imputado?: boolean;
}

function combinar(factor: Factor, terminos: Termino[]): { valor: number; contribuciones: Contribucion[] } {
  const total = terminos.reduce((s, t) => s + t.peso, 0) || 1;
  const contribuciones = terminos.map<Contribucion>((t) => ({
    factor,
    variable: t.variable,
    etiqueta: t.etiqueta,
    valor: redondear(t.valor),
    aporte: redondear((t.peso / total) * t.valor),
    imputado: t.imputado ?? false,
  }));
  return { valor: redondear(contribuciones.reduce((s, c) => s + c.aporte, 0)), contribuciones };
}

function amenaza(inm: Inmueble, ctx: Contexto) {
  const p = PESOS.amenaza;
  const t: Termino[] = [
    { variable: "nivel_amenaza", etiqueta: `Amenaza ${inm.nivel_amenaza} del sitio`, valor: ESCALAS.nivelAmenaza[inm.nivel_amenaza], peso: p.nivel },
  ];
  if (inm.tipo_amenaza === "inundacion") {
    const d = inm.distancia_cauce_m ?? ESCALAS.distanciaCauceMax;
    t.push({ variable: "distancia_cauce_m", etiqueta: `A ${Math.round(d)} m del cauce`, valor: clamp(1 - d / ESCALAS.distanciaCauceMax), peso: p.cercania, imputado: inm.distancia_cauce_m === null });
  } else if (inm.tipo_amenaza === "deslizamiento") {
    const s = inm.pendiente_terreno_pct ?? 0;
    t.push({ variable: "pendiente_terreno_pct", etiqueta: `Pendiente de ${s.toFixed(1)} %`, valor: clamp((s - ESCALAS.pendienteMin) / (ESCALAS.pendienteMax - ESCALAS.pendienteMin)), peso: p.cercania, imputado: inm.pendiente_terreno_pct === null });
  } else {
    const d = inm.distancia_vegetacion_m ?? ESCALAS.distanciaVegetacionMax;
    t.push({ variable: "distancia_vegetacion_m", etiqueta: `A ${Math.round(d)} m de la vegetación`, valor: clamp(1 - d / ESCALAS.distanciaVegetacionMax), peso: p.cercania, imputado: inm.distancia_vegetacion_m === null });
  }
  const n = ctx.eventosZona.get(inm.id_zona) ?? 0;
  t.push({ variable: "eventos_zona", etiqueta: `${n} emergencias en la zona desde 2015`, valor: ctx.historialZona.get(inm.id_zona) ?? 0, peso: p.historial });
  return combinar("amenaza", t);
}

function fisica(inm: InmuebleMapa) {
  const p = PESOS.fisica;
  const imputadoMaterial = inm.marcas.includes("material_imputado");
  const imputadoEstado = inm.marcas.includes("estado_imputado");
  const t: Termino[] = [
    { variable: "material_predominante", etiqueta: inm.material_predominante ? `Material: ${inm.material_predominante}${imputadoMaterial ? " (sin dato, moda de la zona)" : ""}` : "Material sin dato", valor: inm.material_predominante ? ESCALAS.material[inm.material_predominante] : 0.5, peso: p.material, imputado: imputadoMaterial || !inm.material_predominante },
    { variable: "estado_estructural", etiqueta: inm.estado_estructural ? `Estado ${inm.estado_estructural.toLowerCase()}${imputadoEstado ? " (sin dato, moda de la zona)" : ""}` : "Estado sin dato", valor: inm.estado_estructural ? ESCALAS.estado[inm.estado_estructural] : 0.5, peso: p.estado, imputado: imputadoEstado || !inm.estado_estructural },
    { variable: "tipo_ocupacion", etiqueta: `Ocupación ${inm.tipo_ocupacion.toLowerCase()}`, valor: inm.tipo_ocupacion === "Informal" ? 1 : 0, peso: p.ocupacion },
    { variable: "tiene_alcantarillado", etiqueta: inm.tiene_alcantarillado ? "Con alcantarillado" : "Sin alcantarillado", valor: inm.tiene_alcantarillado ? 0 : 1, peso: p.alcantarillado },
    { variable: "eventos_previos", etiqueta: `${inm.eventos_previos} eventos previos en el inmueble`, valor: clamp(inm.eventos_previos / 3), peso: p.eventos },
  ];
  if (inm.tipo_amenaza === "deslizamiento" && inm.tiene_muro_contencion !== null) {
    t.push({ variable: "tiene_muro_contencion", etiqueta: inm.tiene_muro_contencion ? "Con muro de contención" : "Sin muro de contención", valor: inm.tiene_muro_contencion ? 0 : 1, peso: p.muro });
  }
  const nueva = inm.marcas.includes("construccion_nueva");
  const sinVisita = inm.fecha_ultima_visita === null;
  t.push({ variable: "construccion_nueva", etiqueta: nueva ? (sinVisita ? "Construcción de 2026 sin visita técnica" : "Construcción de 2026, ya visitada") : `Construida hacia ${inm.anio_construccion_aprox}`, valor: nueva ? (sinVisita ? 1 : 0.5) : 0, peso: p.nueva_sin_visita });
  return combinar("fisica", t);
}

function social(inm: Inmueble, hogares: Hogar[]) {
  const p = PESOS.social;
  const personas = inm.num_personas;
  const dependientes = inm.menores_5 + inm.adultos_mayores + inm.personas_discapacidad;
  const peorSisben = hogares.reduce((m, h) => Math.max(m, ESCALAS.sisben[h.grupo_sisben] ?? 0.5), hogares.length ? 0 : 0.5);
  const peorTenencia = hogares.reduce((m, h) => Math.max(m, ESCALAS.tenencia[h.tenencia] ?? 0.5), hogares.length ? 0 : 0.5);
  // Las etiquetas del factor social no llevan valores (ni conteos ni SISBÉN ni tenencia): viajan con cada resultado
  // y no deben decir quién vive en el inmueble.
  const t: Termino[] = [
    { variable: "dependientes", etiqueta: "Población dependiente (menores, mayores o con discapacidad)", valor: personas ? clamp(dependientes / personas / 0.6) : 0, peso: p.dependientes },
    { variable: "grupo_sisben", etiqueta: "Condición socioeconómica (SISBÉN)", valor: peorSisben, peso: p.sisben, imputado: hogares.length === 0 },
    { variable: "tenencia", etiqueta: "Tenencia de la vivienda", valor: peorTenencia, peso: p.tenencia, imputado: hogares.length === 0 },
    { variable: "num_personas", etiqueta: "Personas en el hogar", valor: clamp(personas / 10), peso: p.personas },
    { variable: "estrato", etiqueta: `Estrato ${inm.estrato}`, valor: ESCALAS.estrato[inm.estrato] ?? 0.6, peso: p.estrato },
  ];
  return combinar("social", t);
}

/** Vulnerabilidad física (0 a 1) de un inmueble: material, estado, ocupación, servicios, eventos y visita técnica. */
export const vulnerabilidadFisica = (inm: InmuebleMapa): number => fisica(inm).valor;

export function nivelDe(puntaje: number, cortes: ParametrosModelo["cortes"]): NivelRiesgo {
  if (puntaje >= cortes.critico) return "critico";
  if (puntaje >= cortes.alto) return "alto";
  if (puntaje >= cortes.medio) return "medio";
  return "bajo";
}

export function puntajeDe(A: number, Vf: number, Vs: number, E: number, pesos: ParametrosModelo["pesos"]): number {
  return Math.round(1000 * A * (pesos.wf * Vf + pesos.ws * Vs) * E) / 10;
}

/** Evalúa un inmueble; `efecto` simula una medida aplicada (para el plan). Sin posición: la asigna `calcularRiesgo`. */
export function evaluarInmueble(inm: Inmueble, ctx: Contexto, parametros: ParametrosModelo, efecto: Efecto = {}): Omit<ResultadoInmueble, "posicion"> {
  const a = amenaza(inm, ctx);
  const f = fisica(inm);
  const s = social(inm, ctx.hogaresPorInmueble.get(inm.id_inmueble) ?? []);
  const ocupado = inm.num_personas > 0;
  const E = efecto.E ?? (ocupado ? 1 : 0.5);
  const A = redondear(a.valor * (efecto.factorA ?? 1));
  const Vf = redondear(f.valor * (efecto.factorVf ?? 1));
  const Vs = redondear(s.valor * (efecto.factorVs ?? 1));
  const puntaje = puntajeDe(A, Vf, Vs, E, parametros.pesos);
  const exposicion: Contribucion = {
    factor: "exposicion",
    variable: "num_personas",
    etiqueta: efecto.E === 0 ? "Reubicado: sin exposición" : ocupado ? "Inmueble habitado" : "Sin residentes: solo bienes expuestos",
    valor: E,
    aporte: E,
    imputado: false,
  };
  return {
    id_inmueble: inm.id_inmueble,
    puntaje,
    nivel: nivelDe(puntaje, parametros.cortes),
    A,
    Vf,
    Vs,
    E,
    contribuciones: [...a.contribuciones, ...f.contribuciones, ...s.contribuciones, exposicion],
  };
}

/**
 * Recalcula un resultado a partir de sus factores, con otros pesos o cortes o con el efecto de una medida.
 * Solo usa A, Vf, Vs y E: el navegador puede simular sin recibir los datos de hogares.
 */
export function aplicarEfecto<R extends Omit<ResultadoInmueble, "posicion">>(r: R, efecto: Efecto, parametros: ParametrosModelo): R {
  const A = redondear(r.A * (efecto.factorA ?? 1));
  const Vf = redondear(r.Vf * (efecto.factorVf ?? 1));
  const Vs = redondear(r.Vs * (efecto.factorVs ?? 1));
  const E = efecto.E ?? r.E;
  const puntaje = puntajeDe(A, Vf, Vs, E, parametros.pesos);
  return { ...r, A, Vf, Vs, E, puntaje, nivel: nivelDe(puntaje, parametros.cortes) };
}

/**
 * Mismos factores, otros pesos o cortes: puntaje, nivel y posición nuevos. No necesita los inmuebles: a igual puntaje
 * se respeta la posición que ya traían (que desempató por personas vulnerables en el servidor), así el navegador puede
 * reordenar sin recibir cuántas personas vulnerables vive en cada inmueble.
 */
export function reponderar(resultados: ResultadoInmueble[], parametros: ParametrosModelo): ResultadoInmueble[] {
  return resultados
    .map((r) => ({ ...aplicarEfecto(r, {}, parametros), previa: r.posicion }))
    .sort((a, b) => b.puntaje - a.puntaje || a.previa - b.previa || a.id_inmueble.localeCompare(b.id_inmueble))
    .map(({ previa: _previa, ...r }, i) => ({ ...r, posicion: i + 1 }));
}

/** Vulnerables de un inmueble: menores de 5, adultos mayores y personas con discapacidad. */
export const vulnerables = (inm: Inmueble) => inm.menores_5 + inm.adultos_mayores + inm.personas_discapacidad;

/** Ordena: mayor puntaje primero; a igual puntaje, más personas vulnerables. */
export function asignarPosiciones(resultados: Omit<ResultadoInmueble, "posicion">[], inmuebles: Inmueble[]): ResultadoInmueble[] {
  const porId = new Map(inmuebles.map((i) => [i.id_inmueble, i]));
  return [...resultados]
    .sort((a, b) => b.puntaje - a.puntaje || vulnerables(porId.get(b.id_inmueble)!) - vulnerables(porId.get(a.id_inmueble)!) || a.id_inmueble.localeCompare(b.id_inmueble))
    .map((r, i) => ({ ...r, posicion: i + 1 }));
}

export function calcularRiesgo(datos: DatosMotor, parametros: ParametrosModelo, ctx = crearContexto(datos)): ResultadoInmueble[] {
  return asignarPosiciones(datos.inmuebles.map((i) => evaluarInmueble(i, ctx, parametros)), datos.inmuebles);
}

/**
 * Inmuebles y personas por nivel. Los menores de 5, adultos mayores y personas con discapacidad solo se dan cuando no
 * señalan casas: sin filtros (`conFiltros`, porque un barrio y un nivel pueden dejar un solo inmueble) y en niveles con
 * al menos MINIMO_INMUEBLES_VULNERABLES inmuebles. Si no, van en `null`.
 */
export function calcularIndicadores(
  datos: Pick<DatosMotor, "inmuebles">,
  resultados: Pick<ResultadoInmueble, "id_inmueble" | "nivel">[],
  { conFiltros = false }: { conFiltros?: boolean } = {},
): Indicadores {
  const porId = new Map(datos.inmuebles.map((i) => [i.id_inmueble, i]));
  const suma = Object.fromEntries(NIVELES.map((n) => [n, { inmuebles: 0, personas: 0, menores_5: 0, adultos_mayores: 0, personas_discapacidad: 0 }])) as Record<NivelRiesgo, Record<keyof ConteoNivel, number>>;
  for (const r of resultados) {
    const inm = porId.get(r.id_inmueble);
    if (!inm) continue;
    const c = suma[r.nivel];
    c.inmuebles++;
    c.personas += inm.num_personas;
    c.menores_5 += inm.menores_5;
    c.adultos_mayores += inm.adultos_mayores;
    c.personas_discapacidad += inm.personas_discapacidad;
  }
  return Object.fromEntries(
    NIVELES.map((n) => {
      const c = suma[n];
      const ocultar = conFiltros || c.inmuebles < MINIMO_INMUEBLES_VULNERABLES;
      return [n, ocultar ? { ...c, menores_5: null, adultos_mayores: null, personas_discapacidad: null } : c];
    }),
  ) as Indicadores;
}
