// Asistente de Cauce: responde preguntas sobre el plan, los datos y cómo usar la app.
// En real va a POST /ia/preguntar: el back le da a QVAC herramientas del motor (indicadores, simular plan, zonas,
// última carga) y la IA solo redacta. En mock se responde aquí con las mismas cifras que ya calculó el navegador y
// plantillas de texto: las cifras salen siempre del motor, nunca de la IA.

import { PREFIJO_API, type EstadoIA, type InmuebleMapa, type MensajeAsistente, type ParametrosModelo, type RespuestaAsistente, type ResultadoInmueble, type ZonasGeoJSON } from "@cauce/contrato";
import { ESCALAS, PESOS, pesos, type ResultadoPlan } from "@cauce/motor";
import { MODO, type VersionCarga } from "./cliente";
import { hoyLocal, listarAgenda } from "./visitas";
import { NOMBRE_ASISTENTE } from "../ui/nombre-asistente";

/** Lo que el asistente puede consultar (en mock): lo mismo que ya muestra la app. */
export interface ContextoAsistente {
  simulacion: ResultadoPlan | null;
  presupuesto: number;
  /** Lo que costaría atender todo: el tope del deslizador de presupuesto. */
  costoTotal: number;
  parametros: ParametrosModelo;
  resultados: ResultadoInmueble[];
  inmueblePorId: Map<string, InmuebleMapa>;
  zonas: ZonasGeoJSON;
  historial: VersionCarga[];
  vigentes: Record<string, string>;
  /** Quién pregunta: el funcionario de campo consulta su agenda; planeación, la de todos. */
  usuario?: { nombre: string; rol: string };
}

export const SUGERENCIAS = [
  "¿Qué zonas atiendo primero, con qué medida y por qué?",
  "¿Cuántos inmuebles críticos bajarían de nivel con el plan?",
  "¿Cuándo fue la última carga de datos?",
  "¿Cómo cargo datos nuevos?",
  "¿Cómo se calcula el riesgo?",
];

/** Pantallas de la app que una respuesta puede nombrar, con su atajo. */
const PANTALLAS: { patron: RegExp; etiqueta: string; ruta: string }[] = [
  { patron: /cargar datos/i, etiqueta: "Ir a Cargar datos", ruta: "#/cargas" },
  { patron: /avisos/i, etiqueta: "Ir a Avisos", ruta: "#/avisos" },
  { patron: /consulta p[uú]blica/i, etiqueta: "Ver la consulta pública", ruta: "#/publico" },
  { patron: /mi perfil/i, etiqueta: "Ir a Mi perfil", ruta: "#/perfil" },
];

/**
 * Atajos de una respuesta: los que trae del servidor y, si no trae ninguno pero nombra una pantalla de la app (por ejemplo
 * «Cargar datos»), el botón para ir a ella. Máximo dos.
 */
export function accionesDeTexto(texto: string, acciones: { etiqueta: string; ruta: string }[] = []): { etiqueta: string; ruta: string }[] {
  if (acciones.length) return acciones;
  return PANTALLAS.filter((p) => p.patron.test(texto))
    .slice(0, 2)
    .map(({ etiqueta, ruta }) => ({ etiqueta, ruta }));
}

const ZONAS = "¿Qué zonas atiendo primero, con qué medida y por qué?";
export const AGENDA = "¿Qué visitas tengo pendientes?";
const BAJAN = "¿Cuántos inmuebles críticos bajarían de nivel con el plan?";
const CALCULO = "¿Cómo se calcula el riesgo?";
const PEOR_ZONA = "¿Qué zona tiene más riesgo?";
const FICHA = "¿Cómo genero la ficha para la familia?";

/**
 * Qué conviene preguntar después de una respuesta, según la herramienta que usó (las del motor en el servidor y las de
 * las respuestas locales). Una respuesta sin herramienta (por ejemplo, cómo cargar datos) no propone nada.
 */
const SIGUE_DE: Record<string, string[]> = {
  zonas_por_prioridad: [BAJAN, CALCULO],
  detalle_zona: [ZONAS, BAJAN],
  simular_plan: [ZONAS, CALCULO],
  indicadores: [ZONAS, PEOR_ZONA],
  inmuebles_prioritarios: [FICHA, CALCULO],
  explicar_inmueble: [FICHA, ZONAS],
  emergencias: [PEOR_ZONA, ZONAS],
  parametros_modelo: [ZONAS, PEOR_ZONA],
  ultima_carga: ["¿Cómo cargo datos nuevos?", ZONAS],
  mi_agenda: ["¿Cómo se calcula el riesgo?", ZONAS],
};

/**
 * Sugerencias del chat. En la bienvenida, las de siempre. Después de cada respuesta, máximo dos y solo las que siguen de
 * esa respuesta (por la herramienta que usó), sin repetir lo ya preguntado: si no hay una buena continuación, ninguna.
 */
export function sugerenciasSiguientes(preguntadas: string[], ultimaHerramienta?: string, rol?: string): string[] {
  // Al funcionario de campo, lo primero que le sirve es su agenda.
  if (preguntadas.length === 0) return rol === "campo" ? [AGENDA, ...SUGERENCIAS.slice(0, 3)] : SUGERENCIAS.slice(0, 4);
  const hechas = new Set(preguntadas.map((t) => sinTildes(t).trim()));
  return (ultimaHerramienta ? (SIGUE_DE[ultimaHerramienta] ?? []) : []).filter((q) => !hechas.has(sinTildes(q).trim())).slice(0, 2);
}

const MEDIDA: Record<string, string> = {
  reubicar: "Reubicar",
  mitigar_obra: "Obra de mitigación",
  mitigar_mejoramiento: "Mejoramiento de vivienda",
  vigilar: "Vigilar y controlar la ocupación",
  comunicar: "Comunicar a las familias",
};
const CONJUNTO: Record<string, string> = { inmuebles: "Inmuebles", hogares: "Hogares", zonas: "Zonas", eventos: "Eventos", costos: "Costos" };

const n = (x: number) => x.toLocaleString("es-CO");
const millones = pesos;
/** Decimal con coma dentro de una fórmula LaTeX (0{,}35: sin las llaves KaTeX deja un espacio tras la coma). */
const coma = (x: number) => String(x).replace(".", "{,}");
const decimal = (x: number) => String(x).replace(".", ",");
const PA = PESOS.amenaza;
const EA = ESCALAS.nivelAmenaza;
const fecha = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" });
const sinTildes = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function nombreZona(zonas: ZonasGeoJSON, id: string) {
  return zonas.features.find((f) => f.properties.id_zona === id)?.properties.nombre_zona ?? id;
}

/** Responde en el navegador (modo mock). Exportada para probarla. */
export function responderLocal(pregunta: string, c: ContextoAsistente): RespuestaAsistente {
  const p = sinTildes(pregunta);
  const tiene = (...palabras: string[]) => palabras.some((w) => p.includes(w));
  const plan = c.simulacion?.plan;

  // 0. Datos de las personas de un inmueble o de una dirección: el asistente nunca los da (Ley 1581 de 2012), ni a funcionarios.
  const pideInmueble = /inm-?\d+|direccion|calle \d|carrera \d|esta casa|esa casa|esta vivienda|esa vivienda|ese inmueble|este inmueble|ese predio|este predio/.test(p);
  const pideGente = tiene("menores", "ninos", "bebes", "adultos mayores", "ancian", "discapacidad", "sisben", "tenencia", "quien vive", "quienes viven", "cuantas personas", "cuantos habitantes", "familia de", "telefono", "cedula", "nombre de");
  if (pideInmueble && pideGente) {
    return {
      texto:
        "No doy datos de las personas que viven en un inmueble o dirección (cuántos menores, adultos mayores, su SISBÉN o su teléfono): son datos personales protegidos. " +
        "Sí puedo darte cifras **agregadas por zona**, qué factores suben el puntaje de un inmueble y cómo se calcula.",
      fuente: "plantilla",
      herramientas: [],
      acciones: [],
    };
  }

  // 1. ¿Qué zonas atiendo primero?
  if (tiene("primero", "prioridad", "priorizar", "que zonas", "con que medida", "atiendo")) {
    if (!plan) return sinDatos();
    const dentro = plan.zonas.filter((z) => z.dentro_presupuesto).sort((a, b) => a.orden - b.orden);
    const top = dentro.slice(0, 5);
    const lineas = top.map(
      (z) =>
        `${z.orden}. **${z.id_zona} · ${nombreZona(c.zonas, z.id_zona)}**: ${MEDIDA[z.medida] ?? z.medida}. ${z.regla}. ` +
        `${n(z.criticos_antes)} → ${n(z.criticos_despues)} críticos, ${n(z.inmuebles.length)} inmuebles, ${millones(z.costo_cop)}.`,
    );
    return {
      texto:
        `Con ${millones(c.presupuesto)} el plan atiende **${n(plan.meta.zonas_atendidas)} zonas** con ${n(dentro.length)} intervenciones. ` +
        `Estas van primero, en orden de cuánto riesgo crítico bajan por peso invertido:\n` +
        lineas.join("\n") +
        (dentro.length > top.length ? `\nY ${n(dentro.length - top.length)} más en la pestaña Plan.` : ""),
      fuente: "plantilla",
      herramientas: [{ nombre: "simular_plan", resumen: `presupuesto ${millones(c.presupuesto)}, ${n(dentro.length)} intervenciones` }],
      acciones: [{ etiqueta: "Ver el plan", ruta: "#/territorio?pestana=plan" }],
    };
  }

  // 2. ¿Cuánto presupuesto hay? (va antes que "cuántos críticos": "¿cuánto cuesta?" no es esa pregunta)
  if (/presupuest|cuanto (cuesta|vale|costaria|cuestan|se invierte|dinero|plata)|cuanta plata|inversion|invertir|costo (del plan|total)/.test(p)) {
    if (!plan) return sinDatos();
    const m = plan.meta;
    return {
      texto:
        `El plan se simula con un presupuesto de **${millones(c.presupuesto)}**: se invierten ${millones(m.costo_total_cop)} en ${n(m.zonas_atendidas)} zonas ` +
        `y ${n(m.inmuebles_bajan)} de ${n(m.criticos_antes)} inmuebles críticos bajan de nivel. ` +
        `Atender todo costaría ${millones(c.costoTotal)}. El presupuesto se cambia con el deslizador de la pestaña Plan.`,
      fuente: "plantilla",
      herramientas: [{ nombre: "simular_plan", resumen: `presupuesto ${millones(c.presupuesto)}` }],
      acciones: [{ etiqueta: "Ver el plan", ruta: "#/territorio?pestana=plan" }],
    };
  }

  // 3. ¿Cuántos críticos bajan?
  if (tiene("cuantos", "criticos", "bajarian", "bajan de nivel", "reduce", "reduccion")) {
    if (!plan) return sinDatos();
    const m = plan.meta;
    const pct = m.criticos_antes ? Math.round((m.inmuebles_bajan / m.criticos_antes) * 100) : 0;
    return {
      texto:
        `Si se ejecuta el plan, **${n(m.inmuebles_bajan)} de ${n(m.criticos_antes)} inmuebles críticos bajan de nivel** (−${pct} %). ` +
        `Son ${n(m.personas_bajan)} personas que salen de riesgo crítico` +
        // Sin vulnerables si bajan muy pocos inmuebles: la cifra señalaría casas.
        (m.vulnerables_bajan.menores_5 === null
          ? ". "
          : `: ${n(m.vulnerables_bajan.menores_5)} menores de 5, ${n(m.vulnerables_bajan.adultos_mayores ?? 0)} adultos mayores y ${n(m.vulnerables_bajan.personas_discapacidad ?? 0)} personas con discapacidad. `) +
        `Se invierten ${millones(m.costo_total_cop)} de ${millones(c.presupuesto)} en ${n(m.zonas_atendidas)} zonas.`,
      fuente: "plantilla",
      herramientas: [{ nombre: "simular_plan", resumen: `${n(m.inmuebles_bajan)} críticos bajan` }],
      acciones: [{ etiqueta: "Ver el antes y después", ruta: "#/territorio?pestana=plan" }],
    };
  }

  // 4. ¿Cuándo fue la última carga?
  if (tiene("ultima carga", "ultimo cargue", "ultimo carga", "cuando se cargo", "cuando fue", "version vigente", "actualizad")) {
    const lineas = Object.entries(c.vigentes)
      .map(([conjunto, id]) => {
        const v = c.historial.find((x) => x.conjunto === conjunto && x.carga.id_carga === id);
        return v ? `- **${CONJUNTO[conjunto] ?? conjunto}**: ${v.carga.id_carga}, ${fecha(v.carga.fecha)}, por ${v.carga.usuario} (${n(v.carga.registros ?? 0)} registros).` : null;
      })
      .filter(Boolean);
    return {
      texto: lineas.length ? `Versión vigente de cada conjunto de datos:\n${lineas.join("\n")}` : "Todavía no hay cargas registradas.",
      fuente: "plantilla",
      herramientas: [{ nombre: "ultima_carga", resumen: `${lineas.length} conjuntos` }],
      acciones: [{ etiqueta: "Ir a Cargar datos", ruta: "#/cargas" }],
    };
  }

  // 5. ¿Cómo cargo datos?
  if (tiene("cargo", "cargar", "subir", "subo", "plantilla", "formato", "csv", "excel", "xlsx")) {
    return {
      texto:
        "En **Cargar datos** eliges qué conjunto subes (inmuebles, hogares, zonas, eventos o costos) y si el archivo trae **todo el conjunto** o **solo cambios**.\n" +
        "- Sirve un CSV (o XLSX en el servidor) con las columnas de la plantilla; no importan mayúsculas, tildes ni si va separado por coma o punto y coma.\n" +
        "- La limpieza corrige lo que puede (repetidos, coordenadas invertidas, barrios mal escritos) y marca lo que hay que vigilar.\n" +
        "- Queda como una **versión nueva**: la vigente no cambia hasta que la uses.",
      fuente: "plantilla",
      herramientas: [],
      acciones: [{ etiqueta: "Ir a Cargar datos", ruta: "#/cargas" }],
    };
  }

  // 6. ¿Cómo se calcula el riesgo?
  if (tiene("calcula", "formula", "puntaje", "modelo", "como se mide", "nivel de riesgo")) {
    const prm = c.parametros;
    return {
      texto:
        "El puntaje de cada inmueble es:\n$$R = 100 \\cdot A \\cdot \\left( w_f\\,V_f + w_s\\,V_s \\right) \\cdot E$$\n" +
        "- $A$, amenaza del sitio: nivel de la zona ajustado por distancia al cauce, pendiente o vegetación, y emergencias pasadas.\n" +
        "- $V_f$, vulnerabilidad física (material, estado, ocupación, visitas) y $V_s$, social (menores, adultos mayores, discapacidad, SISBÉN, tenencia).\n" +
        "- $E$, exposición.\n" +
        "Cada factor es un promedio ponderado de variables normalizadas en [0, 1]:\n" +
        "$$V = \\frac{\\sum_{i} p_i\\, x_i}{\\sum_{i} p_i}$$\n" +
        "La amenaza, por ejemplo, junta tres cosas:\n" +
        `$$A = ${coma(PA.nivel)}\\,x_{\\text{nivel}} + ${coma(PA.cercania)}\\,x_{\\text{cercanía}} + ${coma(PA.historial)}\\,x_{\\text{historial}}$$\n` +
        `- $x_{\\text{nivel}}$: la zona de amenaza donde queda el inmueble (alta ${decimal(EA.alta)}, media ${decimal(EA.media)}, baja ${decimal(EA.baja)}).\n` +
        "- $x_{\\text{cercanía}}$: según el tipo, qué tan cerca está del cauce, qué tan empinado es el terreno o qué tan cerca está de la vegetación:\n" +
        `$$x_{\\text{inundación}} = 1 - \\frac{d_{\\text{cauce}}}{${ESCALAS.distanciaCauceMax}\\ \\text{m}}$$\n` +
        `$$x_{\\text{deslizamiento}} = \\frac{\\text{pendiente} - ${ESCALAS.pendienteMin}}{${ESCALAS.pendienteMax - ESCALAS.pendienteMin}}$$\n` +
        `$$x_{\\text{incendio}} = 1 - \\frac{d_{\\text{vegetación}}}{${ESCALAS.distanciaVegetacionMax}\\ \\text{m}}$$\n` +
        "- $x_{\\text{historial}}$: las emergencias de la zona desde 2015, frente a la zona que más ha tenido.\n" +
        `Pesos actuales: $w_f$ = ${String(prm.pesos.wf).replace(".", ",")} y $w_s$ = ${String(prm.pesos.ws).replace(".", ",")}.\n` +
        `[[pesos:${prm.pesos.wf},${prm.pesos.ws}]]\n` +
        `Cortes de nivel: medio desde ${prm.cortes.medio}, alto desde ${prm.cortes.alto} y crítico desde ${prm.cortes.critico}.\n` +
        `[[escala:${prm.cortes.medio},${prm.cortes.alto},${prm.cortes.critico}]]\n` +
        `$$\\text{nivel} = \\begin{cases} \\text{crítico} & R \\ge ${prm.cortes.critico} \\\\ \\text{alto} & ${prm.cortes.alto} \\le R < ${prm.cortes.critico} \\\\ \\text{medio} & ${prm.cortes.medio} \\le R < ${prm.cortes.alto} \\\\ \\text{bajo} & R < ${prm.cortes.medio} \\end{cases}$$\n` +
        "Como R multiplica dos factores, un corte $c$ equivale a este valor en amenaza y vulnerabilidad a la vez:\n" +
        "$$\\sqrt{\\frac{c}{100}}$$\n" +
        "Cada ficha del mapa muestra el desglose del puntaje.",
      fuente: "plantilla",
      herramientas: [{ nombre: "parametros_modelo", resumen: "pesos y cortes" }],
      acciones: [{ etiqueta: "Ver los datos del modelo", ruta: "#/territorio?pestana=datos" }],
    };
  }

  // 6. ¿Qué zona tiene más críticos?
  if (tiene("mas riesgo", "mas critic", "peor zona", "zona mas")) {
    const conteo = new Map<string, number>();
    for (const r of c.resultados) {
      const zona = c.inmueblePorId.get(r.id_inmueble)?.id_zona;
      if (r.nivel === "critico" && zona) conteo.set(zona, (conteo.get(zona) ?? 0) + 1);
    }
    const top = [...conteo].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return {
      texto: top.length
        ? `Zonas con más inmuebles en riesgo crítico:\n${top.map(([id, k], i) => `${i + 1}. **${id} · ${nombreZona(c.zonas, id)}**: ${n(k)} críticos.`).join("\n")}`
        : "No hay inmuebles en riesgo crítico con los datos vigentes.",
      fuente: "plantilla",
      herramientas: [{ nombre: "indicadores", resumen: "críticos por zona" }],
      acciones: [{ etiqueta: "Ver la lista priorizada", ruta: "#/territorio" }],
    };
  }

  // 7. Ficha para la familia
  if (tiene("ficha", "familia", "qr", "imprimir")) {
    return {
      texto:
        "Abre un inmueble en el mapa o en la lista y usa **Ficha para la familia**: es una hoja en lenguaje claro con su nivel, por qué, qué hacer y a quién llamar. " +
        "Se imprime o se comparte con un enlace o un QR; la familia la abre sin cuenta y no lleva datos personales.",
      fuente: "plantilla",
      herramientas: [],
      acciones: [{ etiqueta: "Ir al mapa", ruta: "#/territorio" }],
    };
  }

  if (tiene("hola", "buenas", "buenos dias", "que puedes", "ayuda", "quien eres")) {
    return {
      texto: `Hola, soy ${NOMBRE_ASISTENTE}, el asistente de Cauce. Respondo con las cifras del plan y de los datos vigentes, y te ayudo a usar la app. Prueba con una de estas preguntas:`,
      fuente: "plantilla",
      herramientas: [],
      acciones: [],
    };
  }

  return {
    texto:
      // Sin nombrar la pantalla «Cargar datos»: accionesDeTexto pondría su botón, que aquí no viene al caso.
      "Todavía no sé responder eso con los datos de ejemplo. Puedo decirte qué zonas atender primero, cuántos críticos bajan con el plan, cuánto presupuesto usa, cuándo fue la última carga, cómo se suben archivos o cómo se calcula el riesgo.",
    fuente: "plantilla",
    herramientas: [],
    acciones: [],
  };
}

function sinDatos(): RespuestaAsistente {
  return { texto: "Todavía estoy cargando el plan. Intenta de nuevo en un momento.", fuente: "plantilla", herramientas: [], acciones: [] };
}

/** Pregunta al asistente. En real, al servidor (QVAC con herramientas del motor); en mock, aquí mismo. */
// ---------- Estado de la IA (panel "IA local · QVAC") ----------

/** Lo que mide el navegador: cuánto tardó la última respuesta completa (herramientas del motor incluidas). */
export interface MedidaNavegador {
  ms: number;
  fecha: string;
  fuente: "qvac" | "plantilla";
}
let medida: MedidaNavegador | null = null;
export const ultimaMedida = () => medida;

/**
 * Lo que dice la API del modelo (GET /ia/estado, issue #41). Mientras la ruta no exista (404) devuelve null y el panel
 * muestra solo lo medido en el navegador. En mock no hay modelo: responde la plantilla local.
 */
export async function estadoIA(): Promise<EstadoIA | null> {
  if (MODO !== "real") return null;
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(`${PREFIJO_API}/ia/estado`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} al consultar el estado de la IA`);
  return (await r.json()) as EstadoIA;
}

export async function preguntar(pregunta: string, historial: MensajeAsistente[], vista: string, c: ContextoAsistente): Promise<RespuestaAsistente> {
  if (MODO === "real") {
    const token = localStorage.getItem("cauce.token");
    const inicio = performance.now();
    const r = await fetch(`${PREFIJO_API}/ia/preguntar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ pregunta, historial, vista }),
    });
    if (!r.ok) throw new Error(`${r.status} al preguntar`);
    const respuesta = (await r.json()) as RespuestaAsistente;
    medida = { ms: Math.round(performance.now() - inicio), fecha: new Date().toISOString(), fuente: respuesta.fuente };
    return respuesta;
  }
  // Una pausa corta para que se note que "piensa" (la respuesta local es instantánea).
  await new Promise((ok) => setTimeout(ok, 650));
  if (/agenda|pendiente|visitas tengo|ruta de hoy|que visito/.test(sinTildes(pregunta))) return responderAgenda(c);
  return responderLocal(pregunta, c);
}

/** Con los datos de ejemplo: la agenda guardada en el navegador, como la responde la API sin modelo. */
async function responderAgenda(c: ContextoAsistente): Promise<RespuestaAsistente> {
  const propia = c.usuario?.rol === "campo";
  const agenda = (await listarAgenda(propia ? c.usuario!.nombre : undefined)).filter((p) => !p.id_visita);
  const hoy = hoyLocal();
  const deHoy = agenda.filter((p) => p.fecha === hoy).length;
  const dia = (f: string) => (f < hoy ? "atrasada, " : f === hoy ? "hoy, " : f === hoyLocal(1) ? "mañana, " : "");
  const lineas = agenda.slice(0, 15).map((p) => {
    const inm = c.inmueblePorId.get(p.id_inmueble);
    const r = c.resultados.find((x) => x.id_inmueble === p.id_inmueble);
    return `- ${dia(p.fecha)}${new Date(`${p.fecha}T12:00:00`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}: ${p.id_inmueble}${inm ? ` en ${inm.barrio} (${nombreZona(c.zonas, inm.id_zona)})` : ""}${r ? `, riesgo ${r.nivel === "critico" ? "crítico" : r.nivel}` : ""}${propia ? "" : `, ${p.funcionario}`}`;
  });
  return {
    texto: agenda.length
      ? `${propia ? "Tienes" : "Hay"} ${n(agenda.length)} visita${agenda.length === 1 ? "" : "s"} pendiente${agenda.length === 1 ? "" : "s"}${deHoy ? `, ${n(deHoy)} para hoy` : ""}:\n${lineas.join("\n")}`
      : "No hay visitas pendientes en la agenda. En Visitas, «Por visitar» dice a qué vivienda ir primero.",
    fuente: "plantilla",
    herramientas: [{ nombre: "mi_agenda", resumen: `${n(agenda.length)} pendientes` }],
    acciones: [{ etiqueta: "Ver la ruta en el mapa", ruta: "#/territorio" }],
  };
}
