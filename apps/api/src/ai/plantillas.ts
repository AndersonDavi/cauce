// De los hechos al encargo: los datos que recibe el modelo, la instrucción y la plantilla que sale si no hay QVAC.
// Los dos textos se arman con los mismos hechos, así que dicen lo mismo con o sin modelo.

import type { CanalNotificacion, NivelRiesgo, TipoAmenaza } from "@cauce/contrato";
import { LARGO_MENSAJE, LARGO_POR_CANAL, LARGO_ZONA, type Encargo, type HechosZona } from "./ia.tipos.js";

const AMENAZA: Record<TipoAmenaza, string> = { inundacion: "inundación", deslizamiento: "deslizamiento", incendio_forestal: "incendio forestal" };
const NIVEL: Record<NivelRiesgo, string> = { bajo: "bajo", medio: "medio", alto: "alto", critico: "crítico" };
const CANAL: Record<CanalNotificacion, string> = { sms: "SMS", whatsapp: "WhatsApp", telegram: "Telegram", correo: "correo", llamada: "llamada telefónica" };

/** Qué hacer ante cada amenaza. Es texto del equipo: el modelo lo puede reescribir, no cambiar. */
const RECOMENDACION: Record<TipoAmenaza, string> = {
  inundacion: "Suba documentos y objetos de valor y tenga lista una ruta de salida.",
  deslizamiento: "Si ve grietas o escucha ruidos en el terreno, salga y avise.",
  incendio_forestal: "Mantenga despejado de maleza el entorno y no haga quemas.",
};

const LINEA_EMERGENCIAS = "123";

/** Números como se escriben en Colombia: 1.220 y 38,5. */
const num = (n: number) => n.toLocaleString("es-CO");
const plural = (n: number, uno: string, varios: string) => `${num(n)} ${n === 1 ? uno : varios}`;
const lista = (partes: string[]) => (partes.length <= 1 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`);

/** El primer texto que cabe; si ninguno cabe, el último recortado. */
function elQueQuepa(opciones: string[], maximo: number): string {
  return opciones.find((o) => o.length <= maximo) ?? opciones.at(-1)!.slice(0, maximo - 1).trimEnd() + "…";
}

export function encargoDeZona(h: HechosZona): Encargo {
  const dependientes = `${plural(h.menores_5, "menor de 5 años", "menores de 5 años")}, ${plural(h.adultos_mayores, "adulto mayor", "adultos mayores")} y ${plural(h.personas_discapacidad, "persona con discapacidad", "personas con discapacidad")}`;
  const emergencias = h.emergencias
    ? `${plural(h.emergencias, "emergencia registrada", "emergencias registradas")} en la zona, con ${plural(h.viviendas_afectadas, "vivienda afectada", "viviendas afectadas")}; la más reciente, en ${h.ultimo_anio}`
    : "Sin emergencias registradas en la zona";

  const lineas = [
    `Zona: ${h.nombre_zona} (${h.id_zona}), amenaza de ${AMENAZA[h.tipo_amenaza]}, localidad ${h.localidad}`,
    ...(h.barrios.length ? [`Barrios: ${h.barrios.slice(0, 4).join(", ")}`] : []),
    `Inmuebles evaluados en la zona: ${num(h.inmuebles)}`,
    `Inmuebles por nivel de riesgo: ${num(h.por_nivel.critico)} en crítico, ${num(h.por_nivel.alto)} en alto, ${num(h.por_nivel.medio)} en medio y ${num(h.por_nivel.bajo)} en bajo`,
    `Puesto de la zona por inmuebles en riesgo crítico: ${num(h.puesto)} de ${num(h.zonas)} zonas`,
    `Personas en inmuebles de riesgo crítico o alto: ${num(h.personas)} (${dependientes})`,
    ...(h.razones.length ? [`Lo que más pesa en el riesgo de esos inmuebles: ${lista(h.razones)}`] : []),
    ...(h.medida ? [`Medida que el modelo asigna a más inmuebles: ${h.medida.etiqueta} (${plural(h.medida.inmuebles, "inmueble", "inmuebles")})`] : []),
    emergencias,
  ];

  const plantilla = [
    `${h.nombre_zona} (${h.id_zona}) es una zona de ${AMENAZA[h.tipo_amenaza]} en ${h.localidad} con ${plural(h.por_nivel.critico, "inmueble", "inmuebles")} en riesgo crítico y ${num(h.por_nivel.alto)} en riesgo alto, de ${num(h.inmuebles)} evaluados: ocupa el puesto ${num(h.puesto)} de ${num(h.zonas)} zonas por inmuebles críticos.`,
    `En los inmuebles de riesgo crítico o alto viven ${plural(h.personas, "persona", "personas")}, entre ellas ${dependientes}.`,
    ...(h.razones.length ? [`Lo que más pesa en ese riesgo es ${lista(h.razones)}.`] : []),
    ...(h.medida ? [`La medida que el modelo asigna a más inmuebles es ${h.medida.etiqueta.toLowerCase()} (${plural(h.medida.inmuebles, "inmueble", "inmuebles")}).`] : []),
    `${emergencias}.`,
  ].join(" ");

  return {
    audiencia: "el equipo de planeación que decide qué zonas atender primero",
    instruccion: "Explica en un párrafo de 3 a 5 frases por qué esta zona ocupa ese puesto de prioridad y qué medida propone el modelo.",
    lineas,
    frases: 5,
    maximo: LARGO_ZONA,
    plantilla,
  };
}

/** Mensaje preventivo para toda una zona o, si viene `nivel`, para un hogar. Nunca lleva datos del hogar. */
export function encargoDeMensaje(zona: { nombre_zona: string; tipo_amenaza: TipoAmenaza }, canal: CanalNotificacion | undefined, nivel?: NivelRiesgo): Encargo {
  const maximo = canal ? LARGO_POR_CANAL[canal] : LARGO_MENSAJE;
  const amenaza = AMENAZA[zona.tipo_amenaza];
  const recomendacion = RECOMENDACION[zona.tipo_amenaza];
  const riesgo = nivel ? ` Según la evaluación, el riesgo de su vivienda es ${NIVEL[nivel]}.` : "";
  const cierre = `Emergencias: ${LINEA_EMERGENCIAS}.`;

  const lineas = [
    "Remitente: Gestión del Riesgo",
    `Destinatario: ${nivel ? "un hogar" : "los hogares"} de la zona ${zona.nombre_zona}`,
    `Amenaza de la zona: ${amenaza}`,
    ...(nivel ? [`Nivel de riesgo de la vivienda según el modelo: ${NIVEL[nivel]}`] : []),
    `Recomendación: ${recomendacion}`,
    `Línea de emergencias: ${LINEA_EMERGENCIAS}`,
    ...(canal ? [`Canal: ${CANAL[canal]}`] : []),
  ];

  const plantilla = elQueQuepa(
    [
      `Gestión del Riesgo: su vivienda está en zona de ${amenaza} (${zona.nombre_zona}).${riesgo} ${recomendacion} ${cierre}`,
      `Gestión del Riesgo: su vivienda está en zona de ${amenaza} (${zona.nombre_zona}). ${recomendacion} ${cierre}`,
      `Gestión del Riesgo: su vivienda está en zona de ${amenaza}. ${recomendacion} ${cierre}`,
    ],
    maximo,
  );

  return {
    audiencia: "vecinos de la zona, que lo leen en el celular",
    instruccion: `Escribe un mensaje preventivo${canal ? ` para enviar por ${CANAL[canal]}` : ""}, respetuoso y sin alarmar: di de quién viene, por qué se escribe, la recomendación y la línea de emergencias. ${canal === "llamada" ? "Es el guion de una llamada: frases cortas para leer en voz alta." : canal === "sms" ? "Tiene que caber en un SMS: máximo 20 palabras en total, sin saludo ni despedida; resume la recomendación." : "Un solo párrafo, sin saludo largo."}`,
    lineas,
    frases: canal === "sms" ? 2 : 4,
    maximo,
    plantilla,
  };
}
