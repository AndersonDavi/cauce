// Consultas que el asistente puede pedir. Todas leen resultados del motor (riesgo, indicadores, plan) y devuelven
// agregados o inmuebles sin dirección ni coordenadas. Ninguna devuelve hogares: los datos personales no salen de aquí.
// Los decimales van con dos cifras como máximo y el dinero en millones de pesos, para que el modelo los copie tal cual.

import { z } from "zod";
import { NIVELES, type Contribucion, type Factor, type Inmueble, type ResultadoInmueble } from "@cauce/contrato";
import { ESCALAS, ETIQUETA_MEDIDA, ETIQUETA_MOTIVO, PESOS, PARAMETROS_PLAN_POR_DEFECTO, asignarMedida, calcularIndicadores, generarPlan, motivosDeVisita } from "@cauce/motor";
import { hoyColombia } from "../visits/visitas.tipos.js";
import { pasaFiltros } from "../model/filtros.js";
import { TIPOS_AMENAZA } from "../model/modelo.tipos.js";
import type { Accion, ContextoChat, Fallo, Herramienta, HerramientaUsada } from "./chat.tipos.js";
import { hechosDeZona } from "./hechos.js";

const ZONAS_POR_DEFECTO = 5;
const INMUEBLES_POR_DEFECTO = 5;
const MAXIMO_INMUEBLES = 15;
const ZONAS_DEL_PLAN = 8;

const millones = (cop: number) => Math.round(cop / 1_000_000);
const num = (n: number) => n.toLocaleString("es-CO");
/** Fecha de una carga como se lee en Barranquilla: "9 de diciembre de 2026, 3:13 p. m.". */
const fechaLarga = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short", timeZone: "America/Bogota" });

/** Atajos de la app (rutas del front) que se ofrecen después de una consulta. */
const IR = {
  prioridad: { etiqueta: "Ver la lista priorizada", ruta: "#/territorio" },
  plan: { etiqueta: "Ver el plan", ruta: "#/territorio?pestana=plan" },
  modelo: { etiqueta: "Ver los datos del modelo", ruta: "#/territorio?pestana=datos" },
  cargas: { etiqueta: "Ir a Cargar datos", ruta: "#/cargas" },
  agenda: { etiqueta: "Ver la ruta en el mapa", ruta: "#/territorio" },
} as const satisfies Record<string, Accion>;
const dosDecimales = (n: number) => Math.round(n * 100) / 100;
const idsDeZona = (c: ContextoChat) => [...new Set(c.calculo.zonas.features.map((f) => f.properties.id_zona))];
const nombreDeZona = (c: ContextoChat, id_zona: string) => c.calculo.zonas.features.find((f) => f.properties.id_zona === id_zona)?.properties.nombre_zona ?? id_zona;

const texto = z.string().trim().min(1).max(60);
const amenaza = z.enum(TIPOS_AMENAZA);
const propiedadAmenaza = { type: "string", enum: [...TIPOS_AMENAZA], description: "Tipo de amenaza" };
const propiedadZona = { type: "string", description: "Identificador de la zona, por ejemplo ZI-01 (ZI inundación, ZD deslizamiento, ZF incendio forestal)" };

/**
 * Lo que sale de un inmueble hacia el modelo: sin dirección, coordenadas, predial ni hogares, y sin ningún dato de las
 * personas que viven en él (ni cuántas son). Esos datos se quedan en la API, que los usa para calcular; los conteos
 * de personas solo salen agregados por zona o por plan (docs/contrato.md).
 */
function filaDeInmueble(inmueble: Inmueble, resultado: ResultadoInmueble) {
  return {
    posicion: resultado.posicion,
    id_inmueble: inmueble.id_inmueble,
    id_zona: inmueble.id_zona,
    barrio: inmueble.barrio,
    nivel: resultado.nivel,
    puntaje: resultado.puntaje,
    medida: ((m) => (m ? ETIQUETA_MEDIDA[m] : null))(asignarMedida(inmueble, resultado)?.medida),
  };
}

/**
 * Las variables del factor social se nombran sin su valor: la etiqueta del motor trae conteos y categorías del hogar
 * ("3 menores de 5", "SISBÉN B", "8 personas"). Son los mismos nombres que usa la ficha del mapa (docs/contrato.md).
 */
const GENERICA: Record<string, string> = {
  dependientes: "Población dependiente (menores, mayores o con discapacidad)",
  grupo_sisben: "Condición socioeconómica (SISBÉN)",
  tenencia: "Tenencia de la vivienda",
  num_personas: "Personas en el hogar",
  estrato: "Estrato",
};

/** Cómo se nombra una variable que movió el puntaje. */
const razon = (c: Contribucion) => (c.factor === "social" ? (GENERICA[c.variable] ?? "Dato del hogar") : c.etiqueta);

/** Las variables que más aportan al puntaje, de mayor a menor. Con `factor`, solo las de ese factor. */
const razonesDe = (resultado: ResultadoInmueble, cuantas: number, factor?: Factor) =>
  resultado.contribuciones
    .filter((c) => (factor ? c.factor === factor : c.factor !== "exposicion") && c.aporte > 0)
    .sort((a, b) => b.aporte - a.aporte)
    .slice(0, cuantas)
    .map(razon);

const FACTORES = [
  ["amenaza", "amenaza"],
  ["fisica", "vulnerabilidad_fisica"],
  ["social", "vulnerabilidad_social"],
  ["exposicion", "exposicion"],
] as const satisfies readonly (readonly [Factor, string])[];

const herramienta = <A, R>(h: Herramienta<A, R>): Herramienta => h as unknown as Herramienta;
const fallo = (error: string, mas: Record<string, unknown> = {}): Fallo => ({ error, ...mas });

const MAXIMO_AGENDA = 15;
const DIAS = { hoy: 0, manana: 1 } as const;
/** "jueves, 10 de diciembre" para una fecha AAAA-MM-DD. */
const diaLargo = (fecha: string) => new Date(`${fecha}T12:00:00-05:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" });

/** Lo que devuelve mi_agenda (también lo usa la plantilla sin modelo). */
export interface AgendaConsulta {
  de: "tu agenda" | "agenda de todos los funcionarios";
  hoy: string;
  pendientes: number;
  pendientes_hoy: number;
  atrasadas: number;
  hechas_hoy: number;
  visitas: { dia: string; fecha: string; id_inmueble: string; barrio: string; zona: string; nivel: string; posicion: number | null; por_que: string[]; funcionario?: string }[];
}

export const HERRAMIENTAS: Herramienta[] = [

  herramienta({
    nombre: "zonas_por_prioridad",
    descripcion:
      "Zonas de amenaza ordenadas por prioridad: primero la que tiene más inmuebles en riesgo crítico. De cada una: puesto, inmuebles por nivel, personas en inmuebles de riesgo crítico o alto y la medida que el modelo asigna a más inmuebles. Sirve para saber qué zonas atender primero.",
    argumentos: z.object({ tipo_amenaza: amenaza.optional(), limite: z.number().int().min(1).max(20).optional() }),
    esquema: { type: "object", properties: { tipo_amenaza: propiedadAmenaza, limite: { type: "integer", description: `Cuántas zonas devolver (por defecto ${ZONAS_POR_DEFECTO})` } } },
    ejecutar: ({ tipo_amenaza, limite }, c) => {
      const zonas = idsDeZona(c)
        .map((id) => hechosDeZona(c.calculo, c.eventos, id)!)
        .filter((z) => !tipo_amenaza || z.tipo_amenaza === tipo_amenaza)
        .sort((a, b) => a.puesto - b.puesto);
      return {
        zonas_en_total: idsDeZona(c).length,
        zonas_que_cumplen: zonas.length,
        zonas: zonas.slice(0, limite ?? ZONAS_POR_DEFECTO).map((z) => ({
          puesto: z.puesto,
          id_zona: z.id_zona,
          nombre_zona: z.nombre_zona,
          tipo_amenaza: z.tipo_amenaza,
          localidad: z.localidad,
          inmuebles: z.inmuebles,
          inmuebles_criticos: z.por_nivel.critico,
          inmuebles_altos: z.por_nivel.alto,
          personas_en_riesgo_critico_o_alto: z.personas,
          medida_mas_asignada: z.medida?.etiqueta ?? null,
        })),
      };
    },
    resumir: (r) => `${num(r.zonas.length)} de ${num(r.zonas_que_cumplen)} zonas`,
    accion: IR.prioridad,
  }),

  herramienta({
    nombre: "detalle_zona",
    descripcion:
      "Todo lo que se sabe de una zona: inmuebles por nivel de riesgo, su puesto entre las zonas, personas en inmuebles de riesgo crítico o alto, variables que más pesan en el riesgo, medida que más asigna el modelo y emergencias registradas. No trae menores, adultos mayores ni personas con discapacidad por zona.",
    argumentos: z.object({ id_zona: texto }),
    esquema: { type: "object", properties: { id_zona: propiedadZona }, required: ["id_zona"] },
    ejecutar: ({ id_zona }, c) => {
      const zona = hechosDeZona(c.calculo, c.eventos, id_zona.toUpperCase());
      if (!zona) return fallo(`No existe la zona ${id_zona}`, { zonas_que_existen: idsDeZona(c) });
      const { razones, medida, por_nivel, zonas, ...resto } = zona;
      return { ...resto, zonas_en_total: zonas, inmuebles_por_nivel: por_nivel, lo_que_mas_pesa_en_el_riesgo: razones, medida_mas_asignada: medida };
    },
    resumir: (r) => `${r.id_zona}: ${num(r.inmuebles_por_nivel.critico)} críticos de ${num(r.inmuebles)} inmuebles`,
    accion: IR.prioridad,
  }),

  herramienta({
    nombre: "indicadores",
    descripcion:
      "Cuántos inmuebles y cuántas personas hay en cada nivel de riesgo. Sin filtros, de toda la ciudad y con menores de 5 años, adultos mayores y personas con discapacidad (null en un nivel con muy pocos inmuebles); con filtros (una zona, un tipo de amenaza, una localidad o un barrio), sin esos tres grupos, que no se dan por zona.",
    argumentos: z.object({ id_zona: texto.optional(), tipo_amenaza: amenaza.optional(), localidad: texto.optional(), barrio: texto.optional() }),
    esquema: { type: "object", properties: { id_zona: propiedadZona, tipo_amenaza: propiedadAmenaza, localidad: { type: "string" }, barrio: { type: "string" } } },
    ejecutar: (filtros, c) => {
      const inmuebles = c.calculo.inmuebles.filter((i) => pasaFiltros(i, undefined, { ...filtros, id_zona: filtros.id_zona?.toUpperCase() }));
      if (!inmuebles.length) return fallo("Ningún inmueble cumple esos filtros", { zonas_que_existen: idsDeZona(c) });
      const ids = new Set(inmuebles.map((i) => i.id_inmueble));
      const conFiltros = Object.values(filtros).some(Boolean);
      return { inmuebles: inmuebles.length, por_nivel: calcularIndicadores({ inmuebles }, c.calculo.resultados.filter((r) => ids.has(r.id_inmueble)), { conFiltros }) };
    },
    resumir: (r) => `${num(r.inmuebles)} inmuebles, ${num(r.por_nivel.critico.inmuebles)} críticos`,
    accion: IR.prioridad,
  }),

  herramienta({
    nombre: "inmuebles_prioritarios",
    descripcion:
      "Los inmuebles más urgentes (posición 1 = el más urgente de la ciudad), con puntaje, nivel, barrio, las variables que más pesan y la medida asignada. No trae datos de las personas que viven en ellos. Se puede filtrar por zona, tipo de amenaza, barrio o nivel de riesgo.",
    argumentos: z.object({ id_zona: texto.optional(), tipo_amenaza: amenaza.optional(), barrio: texto.optional(), nivel: z.enum(NIVELES).optional(), limite: z.number().int().min(1).max(50).optional() }),
    esquema: {
      type: "object",
      properties: { id_zona: propiedadZona, tipo_amenaza: propiedadAmenaza, barrio: { type: "string" }, nivel: { type: "string", enum: [...NIVELES] }, limite: { type: "integer", description: `Cuántos devolver (por defecto ${INMUEBLES_POR_DEFECTO}, máximo ${MAXIMO_INMUEBLES})` } },
    },
    ejecutar: ({ limite, ...filtros }, c) => {
      const porId = new Map(c.calculo.inmuebles.map((i) => [i.id_inmueble, i]));
      const cumplen = c.calculo.resultados.filter((r) => {
        const inmueble = porId.get(r.id_inmueble);
        return inmueble && pasaFiltros(inmueble, r.nivel, { ...filtros, id_zona: filtros.id_zona?.toUpperCase() });
      });
      return {
        inmuebles_que_cumplen: cumplen.length,
        inmuebles: cumplen.slice(0, Math.min(limite ?? INMUEBLES_POR_DEFECTO, MAXIMO_INMUEBLES)).map((r) => ({ ...filaDeInmueble(porId.get(r.id_inmueble)!, r), razones: razonesDe(r, 3) })),
      };
    },
    porInmueble: true,
    resumir: (r) => `${num(r.inmuebles.length)} de ${num(r.inmuebles_que_cumplen)} inmuebles`,
    accion: IR.prioridad,
  }),

  herramienta({
    nombre: "explicar_inmueble",
    descripcion:
      "Explica el puntaje de un inmueble: nivel, posición, los cuatro factores del modelo (amenaza, vulnerabilidad física, vulnerabilidad social y exposición, de 0 a 1), las variables que más aportan y la medida asignada con su regla. De las variables del hogar solo dice cuáles pesan, sin su valor: no trae cuántas personas viven allí ni ningún otro dato de ellas.",
    argumentos: z.object({ id_inmueble: texto }),
    esquema: { type: "object", properties: { id_inmueble: { type: "string", description: "Por ejemplo INM-00042" } }, required: ["id_inmueble"] },
    ejecutar: ({ id_inmueble }, c) => {
      const id = id_inmueble.toUpperCase();
      const inmueble = c.calculo.inmuebles.find((i) => i.id_inmueble === id);
      const resultado = c.calculo.porId.get(id);
      if (!inmueble || !resultado) return fallo(`No existe el inmueble ${id_inmueble}`);
      return {
        ...filaDeInmueble(inmueble, resultado),
        inmuebles_en_total: c.calculo.resultados.length,
        nombre_zona: nombreDeZona(c, inmueble.id_zona),
        tipo_amenaza: inmueble.tipo_amenaza,
        factores: { amenaza: dosDecimales(resultado.A), vulnerabilidad_fisica: dosDecimales(resultado.Vf), vulnerabilidad_social: dosDecimales(resultado.Vs), exposicion: dosDecimales(resultado.E) },
        // Las razones van separadas por factor para que el modelo no atribuya una variable al factor que no es.
        razones_por_factor: Object.fromEntries(FACTORES.map(([factor, nombre]) => [nombre, razonesDe(resultado, 3, factor)])),
        regla_de_la_medida: asignarMedida(inmueble, resultado)?.regla ?? null,
      };
    },
    porInmueble: true,
    resumir: (r) => `${r.id_inmueble}: riesgo ${r.nivel}, ${num(r.puntaje)} puntos`,
    accion: IR.prioridad,
  }),

  herramienta({
    nombre: "simular_plan",
    descripcion:
      "Simula el plan de prevención con un presupuesto: cuántos inmuebles críticos hay antes y después, cuántos inmuebles y personas bajan de nivel, cuánto se invierte, cuánto costaría atender todo y qué zonas se atienden primero con qué medida. Sirve para responder cuántos inmuebles críticos bajarían de nivel si se ejecuta el plan y las preguntas de presupuesto o costos.",
    argumentos: z.object({ presupuesto_millones_cop: z.number().positive().max(10_000_000).optional() }),
    esquema: { type: "object", properties: { presupuesto_millones_cop: { type: "number", description: `Presupuesto en millones de pesos (por defecto ${millones(PARAMETROS_PLAN_POR_DEFECTO.presupuesto_cop)})` } } },
    ejecutar: ({ presupuesto_millones_cop }, c) => {
      const presupuesto_cop = presupuesto_millones_cop ? presupuesto_millones_cop * 1_000_000 : PARAMETROS_PLAN_POR_DEFECTO.presupuesto_cop;
      const { plan } = generarPlan(
        { inmuebles: c.calculo.inmuebles, zonas: c.calculo.zonas, costos: c.costos },
        { ...PARAMETROS_PLAN_POR_DEFECTO, modelo: c.parametros, presupuesto_cop },
        { id_plan: "simulacion", id_carga: c.calculo.id_carga, autor: "asistente", fecha: "" },
        c.calculo.resultados,
      );
      const dentro = plan.zonas.filter((z) => z.dentro_presupuesto);
      // Lo mismo que el tope del deslizador de la pestaña Plan (estado/cauce.tsx): el plan sin límite de presupuesto.
      const costoTodo = generarPlan(
        { inmuebles: c.calculo.inmuebles, zonas: c.calculo.zonas, costos: c.costos },
        { ...PARAMETROS_PLAN_POR_DEFECTO, modelo: c.parametros, presupuesto_cop: Number.MAX_SAFE_INTEGER },
        { id_plan: "simulacion", id_carga: c.calculo.id_carga, autor: "asistente", fecha: "" },
        c.calculo.resultados,
      ).plan.meta.costo_total_cop;
      return {
        presupuesto_millones_cop: millones(presupuesto_cop),
        inmuebles_criticos_antes: plan.meta.criticos_antes,
        inmuebles_criticos_despues: plan.meta.criticos_despues,
        inmuebles_criticos_que_bajan_de_nivel: plan.meta.inmuebles_bajan,
        personas_en_esos_inmuebles: plan.meta.personas_bajan,
        ...plan.meta.vulnerables_bajan,
        costo_total_millones_cop: millones(plan.meta.costo_total_cop),
        costo_de_atender_todo_millones_cop: millones(costoTodo),
        zonas_atendidas: plan.meta.zonas_atendidas,
        intervenciones_dentro_del_presupuesto: dentro.length,
        intervenciones_que_no_caben: plan.zonas.length - dentro.length,
        primeras_intervenciones: dentro.slice(0, ZONAS_DEL_PLAN).map((z) => ({
          orden: z.orden,
          id_zona: z.id_zona,
          nombre_zona: nombreDeZona(c, z.id_zona),
          medida: ETIQUETA_MEDIDA[z.medida],
          inmuebles: z.inmuebles.length,
          costo_millones_cop: millones(z.costo_cop),
          criticos_antes: z.criticos_antes,
          criticos_despues: z.criticos_despues,
        })),
      };
    },
    resumir: (r) => `presupuesto $${num(r.presupuesto_millones_cop)} M, ${num(r.inmuebles_criticos_que_bajan_de_nivel)} críticos bajan`,
    accion: IR.plan,
  }),

  herramienta({
    nombre: "emergencias",
    descripcion: "Emergencias históricas por zona: cuántas hubo, viviendas afectadas y destruidas, personas afectadas y el año de la más reciente. Con id_zona, solo esa zona.",
    argumentos: z.object({ id_zona: texto.optional() }),
    esquema: { type: "object", properties: { id_zona: propiedadZona } },
    ejecutar: ({ id_zona }, c) => {
      const id = id_zona?.toUpperCase();
      const porZona = new Map<string, { id_zona: string; nombre_zona: string; emergencias: number; viviendas_afectadas: number; viviendas_destruidas: number; personas_afectadas: number; ultimo_anio: string }>();
      for (const e of c.eventos) {
        if (id && e.id_zona !== id) continue;
        const z = porZona.get(e.id_zona) ?? { id_zona: e.id_zona, nombre_zona: nombreDeZona(c, e.id_zona), emergencias: 0, viviendas_afectadas: 0, viviendas_destruidas: 0, personas_afectadas: 0, ultimo_anio: "" };
        z.emergencias++;
        z.viviendas_afectadas += e.viviendas_afectadas;
        z.viviendas_destruidas += e.viviendas_destruidas;
        z.personas_afectadas += e.personas_afectadas;
        if (e.fecha.slice(0, 4) > z.ultimo_anio) z.ultimo_anio = e.fecha.slice(0, 4);
        porZona.set(e.id_zona, z);
      }
      const zonas = [...porZona.values()].sort((a, b) => b.emergencias - a.emergencias);
      return { emergencias_en_total: zonas.reduce((s, z) => s + z.emergencias, 0), zonas };
    },
    resumir: (r) => `${num(r.emergencias_en_total)} emergencias en ${num(r.zonas.length)} zonas`,
  }),

  herramienta({
    nombre: "parametros_modelo",
    descripcion: "Cómo se calcula el riesgo: la fórmula del puntaje, qué mide cada factor, los pesos de la vulnerabilidad física y social, y los cortes de cada nivel. Sirve para explicar el modelo o por qué un puntaje cae en un nivel.",
    argumentos: z.object({}),
    esquema: { type: "object", properties: {} },
    ejecutar: (_argumentos, c) => ({
      formula_latex: "R = 100 \\times A \\times (w_f V_f + w_s V_s) \\times E",
      factores: {
        A: "amenaza del sitio: nivel de la zona ajustado por la distancia al cauce, la pendiente o la vegetación, y por las emergencias pasadas",
        V_f: "vulnerabilidad física: material, estado estructural, ocupación, alcantarillado, eventos previos y visitas técnicas",
        V_s: "vulnerabilidad social: menores, adultos mayores, discapacidad, SISBÉN, tenencia y número de personas",
        E: "exposición: si el inmueble está habitado",
      },
      calculo_de_la_amenaza: {
        formula_latex: `A = ${PESOS.amenaza.nivel}\\,x_{\\text{nivel}} + ${PESOS.amenaza.cercania}\\,x_{\\text{cercanía}} + ${PESOS.amenaza.historial}\\,x_{\\text{historial}}`,
        x_nivel: `la zona de amenaza donde queda el inmueble: alta ${ESCALAS.nivelAmenaza.alta}, media ${ESCALAS.nivelAmenaza.media}, baja ${ESCALAS.nivelAmenaza.baja}`,
        x_cercania: `según el tipo: inundación 1 − distancia al cauce / ${ESCALAS.distanciaCauceMax} m; deslizamiento (pendiente − ${ESCALAS.pendienteMin}) / ${ESCALAS.pendienteMax - ESCALAS.pendienteMin}; incendio 1 − distancia a la vegetación / ${ESCALAS.distanciaVegetacionMax} m`,
        x_historial: "emergencias de la zona desde 2015, frente a la zona que más ha tenido",
      },
      pesos: { w_f: c.parametros.pesos.wf, w_s: c.parametros.pesos.ws },
      cortes_de_nivel: { medio_desde: c.parametros.cortes.medio, alto_desde: c.parametros.cortes.alto, critico_desde: c.parametros.cortes.critico },
      grafica_de_pesos: `[[pesos:${c.parametros.pesos.wf},${c.parametros.pesos.ws}]]`,
      grafica_de_cortes: `[[escala:${c.parametros.cortes.medio},${c.parametros.cortes.alto},${c.parametros.cortes.critico}]]`,
    }),
    resumir: () => "pesos y cortes",
    accion: IR.modelo,
  }),

  herramienta({
    nombre: "ultima_carga",
    descripcion: "La versión vigente de cada conjunto de datos (inmuebles, hogares, zonas, eventos y costos): identificador de la carga, cuándo se cargó y cuántos registros trae.",
    argumentos: z.object({}),
    esquema: { type: "object", properties: {} },
    ejecutar: (_argumentos, c) => ({
      conjuntos: c.cargas.map((carga) => ({ conjunto: carga.conjunto ?? "inmuebles", id_carga: carga.id_carga, fecha: fechaLarga(carga.fecha), registros: carga.registros ?? carga.inmuebles })),
    }),
    resumir: (r) => `${num(r.conjuntos.length)} conjuntos`,
    accion: IR.cargas,
  }),
  herramienta({
    nombre: "mi_agenda",
    descripcion:
      "La agenda de visitas de campo: qué viviendas hay que visitar y qué día, cuántas quedan pendientes, cuántas para hoy y cuántas están atrasadas. Al funcionario de campo le da su propia agenda; a planeación, la de todos. Úsala cuando pregunten por la agenda, las visitas pendientes o la ruta del día.",
    argumentos: z.object({ dia: z.enum(["hoy", "manana", "pendientes"]).default("pendientes") }),
    esquema: { type: "object", properties: { dia: { type: "string", enum: ["hoy", "manana", "pendientes"], description: "hoy, manana o todas las pendientes (por defecto)" } } },
    ejecutar: ({ dia }, c): AgendaConsulta | Fallo => {
      if (!c.usuario) return fallo("No se sabe quién pregunta: la agenda necesita la sesión");
      const propia = c.usuario.rol === "campo";
      const hoy = hoyColombia();
      const manana = hoyColombia(new Date(Date.now() + 86_400_000));
      const pendientes = c.agenda.filter((p) => !p.id_visita);
      const elegidas = pendientes.filter((p) => (dia === "pendientes" ? true : p.fecha === (dia === "hoy" ? hoy : manana) || (dia === "hoy" && p.fecha < hoy)));
      const inmueble = new Map(c.calculo.inmuebles.map((i) => [i.id_inmueble, i]));
      return {
        de: propia ? "tu agenda" : "agenda de todos los funcionarios",
        hoy: diaLargo(hoy),
        pendientes: pendientes.length,
        pendientes_hoy: pendientes.filter((p) => p.fecha === hoy).length,
        atrasadas: pendientes.filter((p) => p.fecha < hoy).length,
        hechas_hoy: c.agenda.filter((p) => p.id_visita && p.fecha === hoy).length,
        visitas: elegidas.slice(0, MAXIMO_AGENDA).map((p) => {
          const inm = inmueble.get(p.id_inmueble);
          const r = c.calculo.porId.get(p.id_inmueble);
          const motivos = inm && r ? (motivosDeVisita(inm, r.nivel) ?? []) : [];
          return {
            dia: p.fecha < hoy ? "atrasada" : p.fecha === hoy ? "hoy" : p.fecha === manana ? "mañana" : "",
            fecha: diaLargo(p.fecha),
            id_inmueble: p.id_inmueble,
            barrio: inm?.barrio ?? "sin dato",
            zona: inm ? nombreDeZona(c, inm.id_zona) : "sin dato",
            nivel: r?.nivel ?? "sin dato",
            posicion: r?.posicion ?? null,
            por_que: motivos.map((m) => ETIQUETA_MOTIVO[m]),
            ...(propia ? {} : { funcionario: p.funcionario }),
          };
        }),
      };
    },
    resumir: (r) => ("error" in r ? "sin agenda" : `${num(r.pendientes)} pendientes`),
    accion: IR.agenda,
  }),
];

/** Las herramientas con la forma que espera el servidor de inferencia. */
export const DEFINICIONES = HERRAMIENTAS.map((h) => ({ type: "function" as const, function: { name: h.nombre, description: h.descripcion, parameters: h.esquema } }));

/** Lo que resulta de una consulta: el dato para el modelo y, si salió bien, cómo se le muestra a quien pregunta. */
export interface Consulta {
  resultado: unknown;
  usada: HerramientaUsada | null;
  accion: Accion | null;
  /** true si el resultado es de inmuebles concretos: la respuesta no puede traer datos de las personas que viven en ellos. */
  porInmueble: boolean;
}

/** Ejecuta una consulta pedida por el modelo. Nunca lanza: un error vuelve al modelo como dato para que corrija. */
export function ejecutarHerramienta(nombre: string, argumentos: string, contexto: ContextoChat): Consulta {
  const fallo = (error: string, mas: Record<string, unknown> = {}): Consulta => ({ resultado: { error, ...mas }, usada: null, accion: null, porInmueble: false });
  const elegida = HERRAMIENTAS.find((h) => h.nombre === nombre);
  if (!elegida) return fallo(`No existe la consulta ${nombre}`, { consultas_que_existen: HERRAMIENTAS.map((h) => h.nombre) });
  let crudos: unknown;
  try {
    crudos = argumentos.trim() ? JSON.parse(argumentos) : {};
  } catch {
    return fallo("Los argumentos no son JSON válido");
  }
  const leidos = elegida.argumentos.safeParse(crudos ?? {});
  if (!leidos.success) return fallo(`Argumentos no válidos: ${leidos.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const resultado = elegida.ejecutar(leidos.data, contexto);
  if (typeof resultado === "object" && resultado !== null && "error" in resultado) return { resultado, usada: null, accion: null, porInmueble: false };
  return { resultado, usada: { nombre: elegida.nombre, resumen: elegida.resumir(resultado) }, accion: elegida.accion ?? null, porInmueble: elegida.porInmueble === true };
}
