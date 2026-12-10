// Contenido de la ficha para la familia: funciones puras, sin red ni React. En modo mock el navegador arma la ficha con
// esto; en real la arma el servidor con las mismas reglas. La ficha es pública: solo lleva la vivienda y su riesgo,
// nunca datos del hogar (nombres, teléfonos, composición, SISBÉN), por Ley 1581.

import type { EventoHistorico, FichaFamilia, InmuebleMapa, Medida, NivelRiesgo, PlanZona, ResultadoInmueble, TipoAmenaza } from "@cauce/contrato";

// ---------- Código público ----------

/** Hash de 53 bits (cyrb53): barato, estable y con pocas colisiones. */
function cyrb53(texto: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * Código de 8 caracteres en base 36 que sale del id del inmueble: el mismo id da siempre el mismo código, así un enlace
 * abierto más tarde en el mismo navegador sigue resolviendo. Solo se usa con los datos de ejemplo; el servidor real
 * debe generar códigos al azar, porque este se puede deducir del id.
 */
export const codigoDeInmueble = (id_inmueble: string): string => (cyrb53(id_inmueble) % 36 ** 8).toString(36).padStart(8, "0");

/** Los códigos se leen sin importar mayúsculas ni espacios (se escriben a mano o se copian con ellos). */
export const normalizarCodigo = (codigo: string): string => codigo.trim().toLowerCase();

// ---------- Nivel en palabras sencillas ----------

export const FRASE_NIVEL: Record<NivelRiesgo, { titulo: string; detalle: string }> = {
  critico: { titulo: "Riesgo crítico", detalle: "Tu vivienda está entre las de mayor riesgo." },
  alto: { titulo: "Riesgo alto", detalle: "Tu vivienda necesita atención pronto." },
  medio: { titulo: "Riesgo medio", detalle: "Conviene que tu familia esté preparada." },
  bajo: { titulo: "Riesgo bajo", detalle: "Aun así, estar preparados ayuda." },
};

// ---------- Qué hacer ----------

type QueHacer = FichaFamilia["que_hacer"];

/** Recomendaciones generales por tipo de amenaza, en lenguaje claro. No dependen de los datos del hogar. */
export const QUE_HACER: Record<TipoAmenaza, QueHacer> = {
  inundacion: {
    antes: [
      "Arma una mochila de emergencia con documentos, medicinas, linterna, radio y agua.",
      "Acuerda con tu familia a dónde ir y cómo reencontrarse.",
      "Aprende la ruta hacia las zonas altas de tu barrio.",
      "Guarda los documentos importantes en bolsas selladas y en un lugar alto.",
      "No botes basura al caño ni a los desagües: tapan el paso del agua.",
    ],
    durante: [
      "Si llueve fuerte o el agua empieza a subir, sal hacia un lugar alto sin esperar.",
      "No cruces corrientes de agua a pie ni en moto o carro, aunque parezcan bajas.",
      "Desconecta la luz y no toques cables ni aparatos eléctricos mojados.",
      "Ayuda primero a niños, adultos mayores y personas con movilidad reducida.",
      "Si estás en peligro, llama a la línea de emergencias 123.",
    ],
    despues: [
      "Regresa solo cuando las autoridades digan que es seguro.",
      "Hierve o usa agua embotellada hasta saber que la del acueducto es potable.",
      "Revisa paredes, techo y conexiones eléctricas antes de entrar.",
      "Limpia y desinfecta lo que se mojó para evitar enfermedades.",
      "Toma fotos de los daños y repórtalos a la Alcaldía.",
    ],
  },
  deslizamiento: {
    antes: [
      "Mira si hay grietas nuevas en el piso, las paredes o el terreno, o postes y árboles inclinados.",
      "No botes escombros ni aguas por la ladera; deja que la lluvia corra por canales.",
      "No cortes ni cargues más peso sobre la ladera.",
      "Arma una mochila de emergencia y acuerda con tu familia una ruta de salida.",
      "Conoce un camino de salida que no pase por debajo de la ladera.",
    ],
    durante: [
      "Si oyes ruidos del terreno, ves caer tierra o piedras o se abren grietas, sal de inmediato.",
      "Aléjate hacia un lado de la ladera, a terreno firme; no corras cuesta abajo en su línea.",
      "No te quedes por recoger cosas.",
      "Avisa a tus vecinos y llama al 123.",
    ],
    despues: [
      "Mantente lejos de la zona: pueden venir más movimientos.",
      "Regresa solo si las autoridades lo autorizan.",
      "Revisa que no haya fugas de gas o agua ni cables caídos.",
      "Si hay personas atrapadas, no entres: llama a Defensa Civil 144 o a Bomberos 119.",
    ],
  },
  incendio_forestal: {
    antes: [
      "Mantén el frente y los lados de tu casa libres de maleza seca, hojas y basura.",
      "No quemes basura ni hagas fogatas cerca de la vegetación; no tires colillas.",
      "Guarda el gas y la gasolina lejos de la vegetación seca.",
      "Arma una mochila de emergencia con documentos y tapabocas.",
      "Acuerda con tu familia una ruta de salida.",
    ],
    durante: [
      "Si hay humo o fuego cerca, llama de inmediato a Bomberos 119.",
      "Sal con tu familia en dirección contraria al fuego y al viento.",
      "Cúbrete la nariz y la boca con un paño húmedo.",
      "Cierra el gas, las puertas y las ventanas al salir.",
      "No intentes apagar un incendio grande por tu cuenta.",
    ],
    despues: [
      "Regresa solo cuando Bomberos lo permita.",
      "Cuidado con brasas escondidas: no las remuevas, avisa a Bomberos.",
      "Ventila antes de entrar y revisa la estructura y las conexiones de gas y luz.",
      "Si tuviste dificultad para respirar o quemaduras, busca atención médica.",
    ],
  },
};

/** Únicas líneas nacionales públicas de emergencia. No se inventan teléfonos locales. */
export const CONTACTOS: FichaFamilia["contactos"] = [
  { nombre: "Línea de emergencias", telefono: "123" },
  { nombre: "Bomberos", telefono: "119" },
  { nombre: "Defensa Civil", telefono: "144" },
];

export const MENSAJE_SIN_PUNTO_ENCUENTRO = "Pregunta en tu Junta de Acción Comunal por el punto de encuentro de tu barrio.";

// ---------- Medida del plan ----------

const OBRA: Record<TipoAmenaza, string> = {
  inundacion: "obras para encauzar el agua en el tramo cercano",
  deslizamiento: "un muro de contención y drenaje en la ladera",
  incendio_forestal: "una franja cortafuego entre la vegetación y las viviendas",
};

/** La medida del plan dicha para una familia. */
export function textoMedida(medida: Medida, tipo: TipoAmenaza): string {
  switch (medida) {
    case "reubicar":
      return "Reubicar a las familias de este sector a un lugar más seguro.";
    case "mitigar_obra":
      return `Hacer ${OBRA[tipo]}.`;
    case "mitigar_mejoramiento":
      return "Mejorar la estructura de las viviendas del sector.";
    case "vigilar":
      return "Hacer una visita técnica y seguimiento a la vivienda.";
    case "comunicar":
      return "Mantener informadas a las familias con avisos y recomendaciones.";
  }
}

/** Medida que el plan vigente ejecuta para un inmueble: solo cuenta lo que cabe en el presupuesto. */
export function medidaDelPlan(zonas: Pick<PlanZona, "inmuebles" | "medida" | "dentro_presupuesto">[], id_inmueble: string): Medida | null {
  return zonas.find((z) => z.dentro_presupuesto && z.inmuebles.includes(id_inmueble))?.medida ?? null;
}

// ---------- Por qué ----------

type EntradaPorque = Pick<
  InmuebleMapa,
  | "tipo_amenaza"
  | "nivel_amenaza"
  | "distancia_cauce_m"
  | "distancia_vegetacion_m"
  | "pendiente_terreno_pct"
  | "material_predominante"
  | "estado_estructural"
  | "tiene_alcantarillado"
  | "tiene_muro_contencion"
  | "eventos_previos"
  | "marcas"
>;

type Aporte = Pick<ResultadoInmueble["contribuciones"][number], "variable" | "aporte" | "imputado" | "factor">;

const MATERIAL: Record<string, string> = {
  "Bloque/concreto": "bloque o concreto",
  Bahareque: "bahareque",
  Madera: "madera",
  "Materiales recuperados": "material recuperado",
  Mixto: "materiales mixtos",
};

const AMENAZA_DE: Record<TipoAmenaza, string> = {
  inundacion: "inundación",
  deslizamiento: "deslizamiento",
  incendio_forestal: "incendio de cobertura vegetal",
};

const MAXIMO_RAZONES = 5;

/**
 * Razones del nivel, en frases cortas. Salen de las variables de amenaza y de vulnerabilidad física que más suman al
 * puntaje y solo de datos que existen: lo que se imputó no se afirma. La vulnerabilidad social no entra, porque sale
 * de los hogares. Si ninguna suma, la lista queda vacía.
 */
export function frasesPorque(inm: EntradaPorque, contribuciones: Aporte[], eventosZona: number): string[] {
  const aporte = new Map<string, number>();
  for (const c of contribuciones) {
    if ((c.factor === "amenaza" || c.factor === "fisica") && !c.imputado && c.aporte > 0) aporte.set(c.variable, (aporte.get(c.variable) ?? 0) + c.aporte);
  }

  const razones: { peso: number; frase: string }[] = [];
  const agregar = (variables: string[], frase: string | null) => {
    const peso = variables.reduce((s, v) => s + (aporte.get(v) ?? 0), 0);
    if (peso > 0 && frase) razones.push({ peso, frase });
  };

  agregar(["nivel_amenaza"], `El sitio tiene amenaza ${inm.nivel_amenaza} de ${AMENAZA_DE[inm.tipo_amenaza]}`);
  if (inm.distancia_cauce_m !== null) agregar(["distancia_cauce_m"], `La vivienda está a ${Math.round(inm.distancia_cauce_m)} m del cauce`);
  if (inm.distancia_vegetacion_m !== null) agregar(["distancia_vegetacion_m"], `Hay vegetación a ${Math.round(inm.distancia_vegetacion_m)} m de la vivienda`);
  if (inm.pendiente_terreno_pct !== null) agregar(["pendiente_terreno_pct"], `El terreno tiene una pendiente de ${Math.round(inm.pendiente_terreno_pct)} %`);
  if (eventosZona > 0) agregar(["eventos_zona"], `En la zona hubo ${eventosZona} ${eventosZona === 1 ? "emergencia" : "emergencias"} desde 2015`);

  // Material y estado van en una sola frase: "Paredes de material recuperado y estado malo".
  const material = inm.material_predominante && !inm.marcas.includes("material_imputado") ? MATERIAL[inm.material_predominante] : null;
  const estado = inm.estado_estructural && !inm.marcas.includes("estado_imputado") ? inm.estado_estructural.toLowerCase() : null;
  const estructura = [material && `paredes de ${material}`, estado && `estado ${estado}`].filter(Boolean).join(" y ");
  agregar(["material_predominante", "estado_estructural"], estructura ? estructura.charAt(0).toUpperCase() + estructura.slice(1) : null);

  agregar(["tiene_alcantarillado"], inm.tiene_alcantarillado ? null : "La vivienda no tiene alcantarillado");
  agregar(["tiene_muro_contencion"], inm.tiene_muro_contencion === false ? "No hay muro de contención" : null);
  agregar(["eventos_previos"], inm.eventos_previos > 0 ? `Esta vivienda ya tuvo ${inm.eventos_previos} ${inm.eventos_previos === 1 ? "emergencia" : "emergencias"}` : null);

  return razones
    .sort((a, b) => b.peso - a.peso)
    .slice(0, MAXIMO_RAZONES)
    .map((r) => r.frase);
}

// ---------- Texto de presentación (plantilla) ----------

/** Párrafo breve y amable. La IA local lo redactará más adelante; mientras tanto, esta plantilla con las mismas cifras. */
export function textoPlantilla(inm: Pick<InmuebleMapa, "direccion_aprox" | "barrio" | "tipo_amenaza">, nivel: NivelRiesgo): string {
  return (
    `Esta ficha reúne lo que conviene saber sobre la vivienda en ${inm.direccion_aprox}, barrio ${inm.barrio}. ` +
    `Está en una zona con amenaza de ${AMENAZA_DE[inm.tipo_amenaza]} y su nivel de riesgo es ${FRASE_NIVEL[nivel].titulo.replace("Riesgo ", "")}. ` +
    "Léanla en familia, acuerden a dónde ir y guarden los teléfonos de emergencia."
  );
}

// ---------- Ficha completa ----------

export interface EntradaFicha {
  inmueble: InmuebleMapa;
  resultado: ResultadoInmueble;
  /** Emergencias registradas en la zona del inmueble. */
  eventosZona: number;
  medida: Medida | null;
  actualizado: string;
}

/**
 * Arma la ficha. Del inmueble solo toma dirección, barrio, localidad y tipo de amenaza; del hogar, nada (ni número de
 * personas, ni edades, ni SISBÉN).
 */
export function construirFicha(codigo: string, { inmueble, resultado, eventosZona, medida, actualizado }: EntradaFicha): FichaFamilia {
  return {
    codigo,
    id_inmueble: inmueble.id_inmueble,
    direccion_aprox: inmueble.direccion_aprox,
    barrio: inmueble.barrio,
    localidad: inmueble.localidad,
    tipo_amenaza: inmueble.tipo_amenaza,
    nivel: resultado.nivel,
    puntaje: resultado.puntaje,
    porque: frasesPorque(inmueble, resultado.contribuciones, eventosZona),
    medida,
    que_hacer: QUE_HACER[inmueble.tipo_amenaza],
    contactos: CONTACTOS,
    punto_encuentro: null,
    texto: { texto: textoPlantilla(inmueble, resultado.nivel), fuente: "plantilla" },
    actualizado,
  };
}

/** Emergencias por zona, igual que las cuenta el motor para el historial. */
export function eventosPorZona(eventos: Pick<EventoHistorico, "id_zona">[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of eventos) m.set(e.id_zona, (m.get(e.id_zona) ?? 0) + 1);
  return m;
}
