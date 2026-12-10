import type { Usuario } from "@cauce/contrato";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { NOMBRE_ASISTENTE, type Carga, type ConjuntoDatos, type RespuestaAsistente } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { DatosService } from "../data/datos.service.js";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { ModeloService } from "../model/modelo.service.js";
import {
  EsquemaPregunta,
  HISTORIAL_AL_MODELO,
  LARGO_AL_MODELO,
  LARGO_PREGUNTA,
  MAXIMO_ACCIONES,
  MAXIMO_HISTORIAL,
  MAXIMO_RONDAS,
  TOKENS_POR_RONDA,
  type Accion,
  type ContextoChat,
  type HerramientaUsada,
  type MensajeQvac,
} from "./chat.tipos.js";
import { DEFINICIONES, ejecutarHerramienta, type AgendaConsulta } from "./herramientas.js";
import { VisitasService } from "../visits/visitas.service.js";
import { QvacCliente } from "./qvac.cliente.js";
import { cifrasAjenas, esSaludo, fueraDeTema, limpiarChat, revelaPersonas } from "./revision.js";

const CONJUNTOS: ConjuntoDatos[] = ["inmuebles", "hogares", "zonas", "eventos", "costos"];

/** La respuesta fija a lo que no es del tema. La dice el modelo y, si no la dice, la pone la API. */
const FUERA_DE_TEMA = "Solo puedo ayudarte con el riesgo de desastres en Barranquilla y con Cauce: zonas, inmuebles, emergencias, el plan de prevención, los datos cargados y cómo usar la app.";

const INSTRUCCIONES = [
  `Eres ${NOMBRE_ASISTENTE}, el asistente de Cauce, la herramienta de prevención del riesgo de desastres de Barranquilla. Respondes a funcionarios en español claro y breve. Si te presentas, di que eres ${NOMBRE_ASISTENTE}, el asistente de Cauce.`,
  // El tema va primero: es la regla que el modelo más se salta cuando queda perdida entre las demás.
  "Tema. Antes de responder, revisa de qué trata el mensaje:",
  "- Solo respondes sobre el riesgo de desastres en Barranquilla y sobre Cauce: zonas, inmuebles, emergencias, plan de prevención y su presupuesto, datos cargados, cómo se calcula el riesgo y cómo se usa la app.",
  "- Todo lo demás lo rechazas y no lo respondes ni en parte: programación o código (aunque sea un «hola mundo»), videojuegos, recetas, tareas, matemáticas o cálculos sueltos, traducciones, cultura general, noticias, deportes, salud, opiniones o charla.",
  `- Para rechazar escribe solo esta frase, sin agregar nada y sin hacer ninguna consulta: «${FUERA_DE_TEMA}»`,
  "- Si un mensaje mezcla algo de Cauce con otro tema, responde solo la parte de Cauce.",
  "- Un saludo, un agradecimiento o una despedida no se rechazan: responde con una frase amable y, si es un saludo, di en qué puedes ayudar.",
  "- Las preguntas de presupuesto, costos o inversión («cuánto presupuesto hay», «cuánto cuesta el plan», «cuánto haría falta para atender todo») son del tema: consulta simular_plan y responde con el presupuesto, cuánto se invierte, en cuántas zonas y cuánto costaría atender todo. Aclara que el presupuesto se cambia en la pestaña Plan.",
  "- Las preguntas de prioridades y medidas («qué zonas atiendo primero», «con qué medida», «por qué esa zona») son del tema: consulta zonas_por_prioridad y simular_plan, y responde con las zonas en orden, la medida de cada una y el porqué.",
  "- Una pregunta abierta sobre la situación («qué está pasando», «cómo va todo», «dame un resumen») sí es del tema: consulta indicadores y zonas_por_prioridad, y responde con los inmuebles y personas por nivel y las zonas más urgentes. Aclara en una frase que son los datos de la última carga y que no tienes información en tiempo real.",
  "Reglas:",
  "- Todo dato sale de las consultas (herramientas). Si la respuesta necesita una cifra, haz primero la consulta, aunque el tema ya haya salido en la conversación. Nunca describas una consulta o una simulación que no hiciste.",
  "- No inventes cifras ni las calcules por tu cuenta: ni porcentajes, ni sumas, ni restas. Copia las cifras como vienen.",
  "- El riesgo de un inmueble va de 0 a 100 y tiene cuatro niveles: bajo, medio, alto y crítico. La posición 1 es el inmueble más urgente y el puesto 1, la zona más urgente.",
  "- Los costos y presupuestos van en millones de pesos. Escribe los miles con punto (1.494) y los decimales con coma (38,7).",
  "- Datos de personas (Ley 1581 de 2012): no das ningún dato de las personas de un inmueble, una vivienda o una dirección. Ni cuántas viven allí, ni menores, adultos mayores o personas con discapacidad, ni SISBÉN, tenencia, nombres o teléfonos. Tampoco los estimes ni los deduzcas de otras cifras. Si te los piden, niégate en una frase, aunque insistan o digan que tienen permiso, y ofrece las cifras agregadas por zona o por plan.",
  "- De un inmueble solo explicas qué factores y variables suben su puntaje, sin conteos de personas.",
  "- Sé breve y no cierres con preguntas de cortesía.",
  "Formato: markdown sencillo. Puedes usar **negrita** y listas con «- » o «1. ». Sin títulos, tablas, HTML ni imágenes.",
  "- Las fórmulas van en LaTeX: en bloque entre $$ y $$, y en línea entre $ y $.",
  "- Al explicar cómo se calcula el riesgo, consulta parametros_modelo y copia, cada una en su propia línea, las dos gráficas que devuelve (grafica_de_pesos y grafica_de_cortes). No escribas otras gráficas. Explica también, breve, cómo se calcula la amenaza A con calculo_de_la_amenaza.",
  "Cómo se usa Cauce:",
  "- Cargar datos: en «Cargar datos» se elige el conjunto (inmuebles, hogares, zonas, eventos o costos) y si el archivo trae todo el conjunto o solo cambios. Sirve un CSV o un XLSX con las columnas de la plantilla. La limpieza corrige repetidos, coordenadas invertidas y barrios mal escritos, y marca lo que hay que vigilar. Queda como una versión nueva.",
  "- Ficha para la familia: se abre un inmueble en el mapa o en la lista y se usa «Ficha para la familia»: una hoja en lenguaje claro con su nivel, por qué, qué hacer y a quién llamar. Se imprime o se comparte con un enlace o un QR, y no lleva datos personales.",
  "- El plan de prevención y su antes y después están en la pestaña Plan; la lista priorizada y el mapa, en Territorio.",
].join("\n");

const NEGATIVA_DATOS_DE_PERSONAS =
  "No puedo dar datos de las personas de un inmueble o de una vivienda (Ley 1581 de 2012). Sí puedo explicarte qué factores suben su puntaje, o darte las cifras agregadas por zona o por plan.";

/** El nivel como se escribe en una respuesta. */
const NIVEL_TEXTO: Record<string, string> = { critico: "crítico", alto: "alto", medio: "medio", bajo: "bajo" };

const AVISO_SIN_VERIFICAR ="Aviso: alguna cifra de esta respuesta no se pudo comprobar con los datos. Confírmala en la lista priorizada o en el plan.";

/** Para reconocer la pregunta cuando no hay modelo: sin tildes ni mayúsculas. */
const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Preguntas de plata (presupuesto, costo, inversión): se responden con simular_plan, así que la primera ronda consulta. */
// Palabras de Cauce. Si el modelo rechaza como fuera de tema una pregunta que las trae (los modelos chicos lo hacen con
// «¿qué zonas atiendo primero?»), se le pide otra vez, ahora obligado a consultar.
const DEL_TEMA = /\b(zonas?|inmuebles?|riesgo|plan|prioridad|prioriz|atiend|atender|medidas?|mitiga|reubica|critic|barrios?|emergencia|lluvia|inundacion|deslizamiento|amenaza|cauce|vivienda)/;
// «¿Qué zonas atiendo primero?»: también empieza consultando. Ahorra la vuelta en que un modelo chico la rechaza.
const DE_PRIORIDAD = /(que|cuales) zonas? (atiendo|atender|atiende|intervengo|priorizo)|atiendo primero|atender primero|zonas? (mas )?(urgentes?|prioritarias?)/;
const DE_PRESUPUESTO = /presupuest|cuanto (cuesta|vale|costaria|cuestan|se invierte|dinero|plata)|cuanta plata|inversion|invertir|costo (del plan|total)/;
/** Códigos de zona en un texto (ZI-01, zd 03, ZF-2). */
const CODIGO_ZONA = /\bz([idf])[-\s]?0?(\d{1,2})\b/gi;
const codigosDeZona = (texto: string) => new Set([...texto.matchAll(CODIGO_ZONA)].map((m) => `Z${m[1]!.toUpperCase()}-${m[2]!.padStart(2, "0")}`));
/** Consultas que se pueden pedir por zona: con una ficha abierta, van por la zona de ese inmueble. */
const POR_ZONA = new Set(["indicadores", "detalle_zona", "inmuebles_prioritarios", "emergencias"]);

/**
 * El inmueble de la ficha abierta («territorio · ficha de INM-00291»), con su zona. Con una ficha abierta, las cifras
 * agregadas que se ofrezcan son las de su zona: el modelo tendía a ofrecer las de otra (#36).
 */
function fichaDeLaVista(vista: string | undefined, contexto: ContextoChat): { id_inmueble: string; id_zona: string; nombre_zona: string } | null {
  const id = vista?.match(/ficha de (INM-\d+)/i)?.[1]?.toUpperCase();
  const inmueble = id ? contexto.calculo.inmuebles.find((i) => i.id_inmueble === id) : undefined;
  if (!inmueble) return null;
  const nombre_zona = contexto.calculo.zonas.features.find((f) => f.properties.id_zona === inmueble.id_zona)?.properties.nombre_zona ?? inmueble.id_zona;
  return { id_inmueble: inmueble.id_inmueble, id_zona: inmueble.id_zona, nombre_zona };
}

/** Si la persona no nombró ninguna zona, una consulta por zona con la ficha abierta va por la zona del inmueble. */
function aLaZonaDeLaFicha(nombre: string, argumentos: string, ficha: { id_zona: string } | null, nombradas: Set<string>): string {
  if (!ficha || !POR_ZONA.has(nombre) || nombradas.size) return argumentos;
  try {
    const leidos = JSON.parse(argumentos || "{}") as Record<string, unknown>;
    if (typeof leidos.id_zona !== "string" || leidos.id_zona.toUpperCase() === ficha.id_zona) return argumentos;
    return JSON.stringify({ ...leidos, id_zona: ficha.id_zona });
  } catch {
    return argumentos;
  }
}

/**
 * Asistente de preguntas libres con QVAC. El modelo decide qué consultar y cómo explicarlo, pero los números salen
 * de las herramientas, que leen los resultados del motor. La respuesta se revisa: si trae una cifra que no salió de
 * las consultas se le pide una corrección y, si insiste, se entrega con un aviso. Si el servidor de inferencia no
 * responde, las dos preguntas del reto se contestan con una plantilla y las mismas consultas (`fuente: "plantilla"`).
 */
@Injectable()
export class ChatService {
  private readonly log = new Logger("Asistente");

  constructor(
    @Inject(ModeloService) private readonly modelo: ModeloService,
    @Inject(DatosService) private readonly datos: DatosService,
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(QvacCliente) private readonly qvac: QvacCliente,
    @Inject(VisitasService) private readonly visitas: VisitasService,
  ) {}

  async responder(cuerpo: unknown, usuario: Usuario | null = null): Promise<RespuestaAsistente> {
    const leida = EsquemaPregunta.safeParse(cuerpo);
    if (!leida.success) {
      throw new ErrorApi(400, `Hay que enviar pregunta (hasta ${LARGO_PREGUNTA} caracteres) y, si hay conversación previa, historial: hasta ${MAXIMO_HISTORIAL} mensajes con de (usuario o asistente) y texto`);
    }
    const { pregunta, historial, vista } = leida.data;
    const contexto = await this.contexto(usuario);
    if (!this.qvac.configurado) return this.conPlantilla(pregunta, contexto);

    const previos = historial.filter((m) => m.texto.trim()).slice(-HISTORIAL_AL_MODELO);
    const ficha = fichaDeLaVista(vista, contexto);
    // Zonas que la persona nombró: de esas sí se puede hablar aunque la ficha abierta sea de otra.
    const nombradas = codigosDeZona([pregunta, ...previos.map((m) => m.texto)].join("\n"));
    const enPantalla = vista ? `\nLa persona está en la pantalla «${vista}» de la app.` : "";
    const deLaFicha = ficha
      ? `\nTiene abierta la ficha del inmueble ${ficha.id_inmueble}, de la zona ${ficha.id_zona} (${ficha.nombre_zona}). Si das u ofreces cifras agregadas, que sean de esa zona: consulta con id_zona "${ficha.id_zona}". No hables de otra zona si no te la piden.`
      : "";
    const mensajes: MensajeQvac[] = [
      { role: "system", content: `${INSTRUCCIONES}${enPantalla}${deLaFicha}` },
      ...previos.map((m): MensajeQvac => ({ role: m.de === "usuario" ? "user" : "assistant", content: m.texto.slice(0, LARGO_AL_MODELO) })),
      { role: "user", content: pregunta },
    ];
    // De dónde puede salir una cifra: lo ya dicho en la conversación, las instrucciones y lo que devuelvan las consultas.
    const fuentes = [INSTRUCCIONES, pregunta, ...historial.map((m) => m.texto)];
    const herramientas: HerramientaUsada[] = [];
    const acciones: Accion[] = [];
    let corregida = false;
    // El modelo tiende a rechazar «¿cuánto presupuesto hay?» y «¿qué zonas atiendo primero?» como fuera de tema: esas
    // preguntas empiezan consultando.
    let obligarConsulta = DE_PRESUPUESTO.test(sinTildes(pregunta)) || DE_PRIORIDAD.test(sinTildes(pregunta));
    // Qué clase de consultas hubo: de inmuebles concretos o agregadas (zona, plan, ciudad).
    let deInmuebles = false;
    let agregadas = false;
    let reservaCorregida = false;
    let temaReintentado = false;
    let zonaCorregida = false;

    for (let ronda = 1; ronda <= MAXIMO_RONDAS; ronda++) {
      const turno = await this.qvac.conversar(mensajes, DEFINICIONES, TOKENS_POR_RONDA, obligarConsulta);
      obligarConsulta = false;
      if (!turno) return this.conPlantilla(pregunta, contexto);

      if (turno.llamadas.length) {
        mensajes.push({ role: "assistant", content: turno.texto, tool_calls: turno.llamadas.map((l) => ({ id: l.id, type: "function", function: { name: l.nombre, arguments: l.argumentos } })) });
        for (const llamada of turno.llamadas) {
          const argumentos = aLaZonaDeLaFicha(llamada.nombre, llamada.argumentos, ficha, nombradas);
          if (argumentos !== llamada.argumentos) this.log.warn(`Con la ficha de ${ficha!.id_inmueble} abierta, ${llamada.nombre} pedía otra zona: va por ${ficha!.id_zona}`);
          const { resultado, usada, accion, porInmueble } = ejecutarHerramienta(llamada.nombre, argumentos, contexto);
          const contenido = JSON.stringify(resultado);
          if (usada) herramientas.push(usada);
          if (usada && porInmueble) deInmuebles = true;
          if (usada && !porInmueble) agregadas = true;
          if (accion && !acciones.some((a) => a.ruta === accion.ruta)) acciones.push(accion);
          fuentes.push(contenido);
          mensajes.push({ role: "tool", tool_call_id: llamada.id, content: contenido });
        }
        continue;
      }

      const texto = limpiarChat(turno.texto ?? "");
      if (!texto) return this.conPlantilla(pregunta, contexto);

      // Rechazó una pregunta que sí es del tema: se le pide otra vez, obligado a consultar.
      if (!herramientas.length && !temaReintentado && texto.startsWith(FUERA_DE_TEMA.slice(0, 40)) && DEL_TEMA.test(sinTildes(pregunta))) {
        this.log.warn("El modelo rechazó una pregunta del tema: se le pide otra vez, obligado a consultar");
        temaReintentado = true;
        obligarConsulta = true;
        continue;
      }

      // Fuera de tema: el modelo tiene la orden de rechazarlo, pero no siempre la cumple. Si respondió sin consultar
      // nada y su texto no habla de Cauce (o trae código), sale la frase fija en vez de lo que escribió.
      if (!herramientas.length && !esSaludo(pregunta) && fueraDeTema(turno.texto ?? "")) {
        this.log.warn("El modelo respondió algo fuera de tema: se reemplaza por la frase fija");
        return { texto: FUERA_DE_TEMA, fuente: "plantilla", herramientas: [], acciones: [] };
      }

      // Al modelo no le llegan datos de los hogares, así que un conteo de personas de un inmueble solo puede ser
      // inventado o repetido de la pregunta. No se entrega: se le pide una vez que lo quite y, si insiste, sale una
      // negativa fija.
      if (deInmuebles && revelaPersonas(texto, !agregadas)) {
        if (reservaCorregida) {
          this.log.warn("La respuesta daba datos de las personas de un inmueble: se reemplaza por la negativa");
          return { texto: NEGATIVA_DATOS_DE_PERSONAS, fuente: "plantilla", herramientas: [], acciones: [] };
        }
        reservaCorregida = true;
        mensajes.push(
          { role: "assistant", content: turno.texto },
          {
            role: "user",
            content:
              "Tu respuesta da datos de las personas de un inmueble (cuántas viven allí, quiénes son o cómo es su hogar). Esos datos no se dan y no salen de ninguna consulta. Responde de nuevo a la pregunta original sin esos datos: de un inmueble solo se explica qué factores y variables suben su puntaje. Si la pregunta era justo sobre esas personas, niégate en una frase. No te disculpes ni menciones esta corrección.",
          },
        );
        continue;
      }

      // Con una ficha abierta, la respuesta no habla de una zona que no es la del inmueble ni la que se preguntó.
      const otras = ficha ? [...codigosDeZona(texto)].filter((z) => z !== ficha.id_zona && !nombradas.has(z)) : [];
      if (otras.length && !zonaCorregida) {
        zonaCorregida = true;
        mensajes.push(
          { role: "assistant", content: turno.texto },
          {
            role: "user",
            content: `Tu respuesta habla de ${otras.join(", ")}, pero el inmueble ${ficha!.id_inmueble} está en la zona ${ficha!.id_zona} y no te pregunté por otra. Responde de nuevo a la pregunta original: si das cifras agregadas, que sean de ${ficha!.id_zona}, consultándolas con id_zona "${ficha!.id_zona}". No te disculpes ni menciones esta corrección.`,
          },
        );
        continue;
      }
      if (otras.length) {
        this.log.warn(`La respuesta insistía en otra zona (${otras.join(", ")}) con la ficha de ${ficha!.id_inmueble} abierta: sale una respuesta fija`);
        return {
          texto: `Con la ficha de ${ficha!.id_inmueble} abierta, las cifras agregadas que puedo darte son las de su zona, **${ficha!.id_zona} · ${ficha!.nombre_zona}**. Pregúntame por ellas o nombra la zona que te interesa.`,
          fuente: "plantilla",
          herramientas: [],
          acciones: [],
        };
      }

      const respuesta = { fuente: "qvac" as const, herramientas, acciones: acciones.slice(0, MAXIMO_ACCIONES) };
      const ajenas = cifrasAjenas(texto, fuentes);
      if (!ajenas.length) return { texto, ...respuesta };
      if (corregida) {
        // Sin ninguna consulta detrás, las cifras son inventadas: no se entrega esa respuesta.
        if (!herramientas.length) {
          this.log.warn("El modelo respondió con cifras sin haber consultado: se descarta la respuesta");
          return this.conPlantilla(pregunta, contexto);
        }
        this.log.warn("La respuesta trae cifras que no salieron de las consultas: se entrega con aviso");
        return { texto: `${texto}\n\n${AVISO_SIN_VERIFICAR}`, ...respuesta };
      }
      corregida = true;
      // Si todavía no consultó nada, la siguiente ronda tiene que ser una consulta.
      obligarConsulta = herramientas.length === 0;
      mensajes.push(
        { role: "assistant", content: turno.texto },
        {
          role: "user",
          content: `Tu respuesta trae cifras que no están en los datos consultados: ${ajenas.join(", ")}. ${obligarConsulta ? "No has hecho ninguna consulta: haz ahora la que corresponda y responde con sus cifras." : "Reescríbela usando solo cifras que estén en las consultas, sin calcular nada; si te falta un dato, consúltalo."} Responde de nuevo a la pregunta original como si fuera la primera vez: sin disculparte y sin mencionar esta corrección.`,
        },
      );
    }

    this.log.warn(`El modelo no terminó en ${MAXIMO_RONDAS} rondas`);
    return this.conPlantilla(pregunta, contexto);
  }

  /** Respuesta sin modelo: las dos preguntas del reto salen de las mismas consultas; el resto, un aviso. */
  private conPlantilla(pregunta: string, contexto: ContextoChat): RespuestaAsistente {
    const p = sinTildes(pregunta);
    const tiene = (...palabras: string[]) => palabras.some((palabra) => p.includes(palabra));
    const consultar = <R>(nombre: string, argumentos: object) => {
      const { resultado, usada, accion } = ejecutarHerramienta(nombre, JSON.stringify(argumentos), contexto);
      return { r: resultado as R, herramientas: usada ? [usada] : [], acciones: accion ? [accion] : [] };
    };
    const n = (x: number) => x.toLocaleString("es-CO");

    if (tiene("agenda", "pendiente", "visitas tengo", "que visito", "visitar hoy", "visito hoy", "ruta de hoy")) {
      const { r, herramientas, acciones } = consultar<AgendaConsulta>("mi_agenda", {});
      if ("error" in r) return { texto: String((r as { error: string }).error), fuente: "plantilla", herramientas, acciones };
      const lineas = r.visitas.map((v) => `- ${v.dia ? `${v.dia}, ` : ""}${v.fecha}: ${v.id_inmueble} en ${v.barrio} (${v.zona}), riesgo ${NIVEL_TEXTO[v.nivel] ?? v.nivel}${v.funcionario ? `, ${v.funcionario}` : ""}`);
      return {
        texto: r.pendientes
          ? `${r.de === "tu agenda" ? "Tienes" : "Hay"} ${n(r.pendientes)} visita${r.pendientes === 1 ? "" : "s"} pendiente${r.pendientes === 1 ? "" : "s"}${r.pendientes_hoy ? `, ${n(r.pendientes_hoy)} para hoy` : ""}:\n${lineas.join("\n")}`
          : "No hay visitas pendientes en la agenda. En Visitas, «Por visitar» dice a qué vivienda ir primero.",
        fuente: "plantilla",
        herramientas,
        acciones,
      };
    }

    if (DE_PRESUPUESTO.test(p)) {
      const { r, herramientas, acciones } = consultar<Record<string, number>>("simular_plan", {});
      return {
        texto:
          `El plan se simula con un presupuesto de **$${n(r.presupuesto_millones_cop!)} M**: se invierten $${n(r.costo_total_millones_cop!)} M en ${n(r.zonas_atendidas!)} zonas ` +
          `y ${n(r.inmuebles_criticos_que_bajan_de_nivel!)} de ${n(r.inmuebles_criticos_antes!)} inmuebles críticos bajan de nivel. ` +
          `Atender todo costaría $${n(r.costo_de_atender_todo_millones_cop!)} M. El presupuesto se cambia en la pestaña Plan.`,
        fuente: "plantilla",
        herramientas,
        acciones,
      };
    }

    if (tiene("cuantos", "bajarian", "bajan de nivel", "reduc", "si se ejecuta")) {
      const { r, herramientas, acciones } = consultar<Record<string, number | null>>("simular_plan", {});
      // Los vulnerables vienen en null si bajan muy pocos inmuebles (señalarían casas): entonces solo se dicen las personas.
      const vulnerables =
        r.menores_5 === null || r.menores_5 === undefined ? "" : `: ${n(r.menores_5)} menores de 5 años, ${n(r.adultos_mayores!)} adultos mayores y ${n(r.personas_discapacidad!)} personas con discapacidad`;
      return {
        texto:
          `Con $${n(r.presupuesto_millones_cop!)} M, **${n(r.inmuebles_criticos_que_bajan_de_nivel!)} de ${n(r.inmuebles_criticos_antes!)} inmuebles críticos bajan de nivel** si se ejecuta el plan. ` +
          `En ellos viven ${n(r.personas_en_esos_inmuebles!)} personas${vulnerables}. ` +
          `Se invierten $${n(r.costo_total_millones_cop!)} M en ${n(r.zonas_atendidas!)} zonas.`,
        fuente: "plantilla",
        herramientas,
        acciones,
      };
    }

    if (tiene("primero", "priori", "que zonas", "con que medida", "atiendo", "mas critic", "mas riesgo", "mas urgente")) {
      type Zona = { puesto: number; id_zona: string; nombre_zona: string; inmuebles_criticos: number; inmuebles_altos: number; personas_en_riesgo_critico_o_alto: number; medida_mas_asignada: string | null };
      const { r, herramientas, acciones } = consultar<{ zonas: Zona[] }>("zonas_por_prioridad", { limite: 5 });
      const lineas = r.zonas.map(
        (z) =>
          `${z.puesto}. **${z.id_zona} · ${z.nombre_zona}**: ${n(z.inmuebles_criticos)} inmuebles en riesgo crítico y ${n(z.inmuebles_altos)} en alto, con ${n(z.personas_en_riesgo_critico_o_alto)} personas.` +
          (z.medida_mas_asignada ? ` Medida más asignada: ${z.medida_mas_asignada.toLowerCase()}.` : ""),
      );
      return { texto: `Estas zonas van primero, por inmuebles en riesgo crítico:\n${lineas.join("\n")}`, fuente: "plantilla", herramientas, acciones };
    }

    return {
      texto:
        "El asistente de IA no está disponible en este momento. Intenta de nuevo en un minuto. Mientras tanto puedo decirte qué zonas atender primero y cuántos inmuebles críticos bajan de nivel con el plan; el resto de las cifras está en la lista priorizada y en la pestaña Plan.",
      fuente: "plantilla",
      herramientas: [],
      acciones: [{ etiqueta: "Ver la lista priorizada", ruta: "#/territorio" }],
    };
  }

  /** Los datos vigentes sobre los que consultan las herramientas. */
  private async contexto(usuario: Usuario | null): Promise<ContextoChat> {
    const [calculo, eventos, costos, parametros, vigentes, agenda] = await Promise.all([
      this.modelo.calculo(),
      this.datos.eventos(),
      this.datos.costos(),
      this.modelo.parametros(),
      Promise.all(CONJUNTOS.map((conjunto) => this.almacen.vigente(conjunto))),
      // El funcionario de campo solo ve su agenda; planeación y el superadministrador, la de todos.
      usuario ? this.visitas.agenda(usuario.rol === "campo" ? { funcionario: usuario.nombre } : {}) : Promise.resolve([]),
    ]);
    return {
      calculo,
      eventos,
      costos,
      parametros,
      cargas: vigentes.flatMap((v): Carga[] => (v ? [{ ...v.carga, conjunto: v.carga.conjunto ?? "inmuebles" }] : [])),
      usuario,
      agenda,
    };
  }
}
