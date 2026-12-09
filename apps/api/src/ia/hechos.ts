// Hechos para redactar: agregados de una zona y lo que se puede contar de un hogar. Funciones puras sobre un cálculo
// ya hecho por el motor; aquí no se calcula riesgo, solo se cuenta y se ordena.

import type { EventoHistorico, NivelRiesgo, PropiedadesZona } from "@cauce/contrato";
import { ETIQUETA_MEDIDA, asignarMedida } from "@cauce/motor";
import type { Calculo } from "../modelo/modelo.tipos.js";
import type { HechosHogar, HechosZona } from "./ia.tipos.js";

/** Nombre claro de cada variable del modelo, para decir qué pesa más en una zona. */
const NOMBRE_VARIABLE: Record<string, string> = {
  nivel_amenaza: "el nivel de amenaza del sitio",
  distancia_cauce_m: "la cercanía al cauce",
  pendiente_terreno_pct: "la pendiente del terreno",
  distancia_vegetacion_m: "la cercanía a la vegetación",
  eventos_zona: "las emergencias previas en la zona",
  material_predominante: "el material de las viviendas",
  estado_estructural: "el estado estructural",
  tipo_ocupacion: "la ocupación informal",
  tiene_alcantarillado: "la falta de alcantarillado",
  eventos_previos: "los eventos previos en los inmuebles",
  tiene_muro_contencion: "la falta de muro de contención",
  construccion_nueva: "las construcciones nuevas sin visita técnica",
  dependientes: "la presencia de menores, adultos mayores o personas con discapacidad",
  grupo_sisben: "la condición socioeconómica (SISBÉN)",
  tenencia: "la tenencia de la vivienda",
  num_personas: "el número de personas por inmueble",
  estrato: "el estrato",
};

/** Variables de la ficha que se cuentan aparte con los datos del propio hogar. */
const VARIABLES_DEL_HOGAR = new Set(["dependientes", "grupo_sisben", "tenencia", "num_personas", "estrato"]);

const enRiesgo = (nivel: NivelRiesgo | undefined) => nivel === "critico" || nivel === "alto";

/** Propiedades de cada zona, una vez (cada zona viene en varios elementos: polígono alta, media y cauce). */
function zonasDe(calculo: Calculo): Map<string, PropiedadesZona> {
  const zonas = new Map<string, PropiedadesZona>();
  for (const { properties } of calculo.zonas.features) if (!zonas.has(properties.id_zona)) zonas.set(properties.id_zona, properties);
  return zonas;
}

export function hechosDeZona(calculo: Calculo, eventos: EventoHistorico[], id_zona: string): HechosZona | null {
  const zonas = zonasDe(calculo);
  const zona = zonas.get(id_zona);
  if (!zona) return null;

  const conteos = new Map<string, Record<NivelRiesgo, number>>([...zonas.keys()].map((id) => [id, { bajo: 0, medio: 0, alto: 0, critico: 0 }]));
  for (const inmueble of calculo.inmuebles) {
    const nivel = calculo.porId.get(inmueble.id_inmueble)?.nivel;
    const conteo = conteos.get(inmueble.id_zona);
    if (nivel && conteo) conteo[nivel]++;
  }
  const orden = [...conteos.entries()].sort(([a, x], [b, y]) => y.critico - x.critico || y.alto - x.alto || a.localeCompare(b));
  const por_nivel = conteos.get(id_zona)!;

  const hechos: HechosZona = {
    id_zona,
    nombre_zona: zona.nombre_zona,
    tipo_amenaza: zona.tipo_amenaza,
    localidad: zona.localidad,
    barrios: zona.barrios,
    inmuebles: por_nivel.bajo + por_nivel.medio + por_nivel.alto + por_nivel.critico,
    por_nivel,
    puesto: orden.findIndex(([id]) => id === id_zona) + 1,
    zonas: zonas.size,
    personas: 0,
    menores_5: 0,
    adultos_mayores: 0,
    personas_discapacidad: 0,
    razones: [],
    medida: null,
    emergencias: 0,
    viviendas_afectadas: 0,
    ultimo_anio: null,
  };

  const aportes = new Map<string, number>();
  const medidas = new Map<string, number>();
  for (const inmueble of calculo.inmuebles) {
    if (inmueble.id_zona !== id_zona) continue;
    const resultado = calculo.porId.get(inmueble.id_inmueble);
    if (!resultado) continue;
    const medida = asignarMedida(inmueble, resultado)?.medida;
    if (medida) medidas.set(medida, (medidas.get(medida) ?? 0) + 1);
    if (!enRiesgo(resultado.nivel)) continue;
    hechos.personas += inmueble.num_personas;
    hechos.menores_5 += inmueble.menores_5;
    hechos.adultos_mayores += inmueble.adultos_mayores;
    hechos.personas_discapacidad += inmueble.personas_discapacidad;
    for (const c of resultado.contribuciones) if (c.factor !== "exposicion") aportes.set(c.variable, (aportes.get(c.variable) ?? 0) + c.aporte);
  }
  hechos.razones = [...aportes.entries()]
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([variable]) => NOMBRE_VARIABLE[variable] ?? variable.replaceAll("_", " "));
  const [frecuente] = [...medidas.entries()].sort(([, a], [, b]) => b - a);
  if (frecuente) hechos.medida = { etiqueta: ETIQUETA_MEDIDA[frecuente[0] as keyof typeof ETIQUETA_MEDIDA], inmuebles: frecuente[1] };

  for (const evento of eventos) {
    if (evento.id_zona !== id_zona) continue;
    hechos.emergencias++;
    hechos.viviendas_afectadas += evento.viviendas_afectadas;
    const anio = evento.fecha.slice(0, 4);
    if (!hechos.ultimo_anio || anio > hechos.ultimo_anio) hechos.ultimo_anio = anio;
  }
  return hechos;
}

export function hechosDeHogar(calculo: Calculo, id_hogar: string): HechosHogar | null {
  const hogar = calculo.hogares.find((h) => h.id_hogar === id_hogar);
  const inmueble = hogar && calculo.inmuebles.find((i) => i.id_inmueble === hogar.id_inmueble);
  const resultado = inmueble && calculo.porId.get(inmueble.id_inmueble);
  if (!hogar || !inmueble || !resultado) return null;
  const zona = zonasDe(calculo).get(inmueble.id_zona);
  const medida = asignarMedida(inmueble, resultado)?.medida;
  return {
    nombre_zona: zona?.nombre_zona ?? inmueble.id_zona,
    tipo_amenaza: inmueble.tipo_amenaza,
    barrio: inmueble.barrio,
    nivel: resultado.nivel,
    puntaje: resultado.puntaje,
    posicion: resultado.posicion,
    inmuebles: calculo.resultados.length,
    razones: resultado.contribuciones
      .filter((c) => c.factor !== "exposicion" && !VARIABLES_DEL_HOGAR.has(c.variable) && c.aporte > 0)
      .sort((a, b) => b.aporte - a.aporte)
      .slice(0, 4)
      .map((c) => c.etiqueta),
    medida: medida ? ETIQUETA_MEDIDA[medida] : null,
    num_personas: hogar.num_personas,
    menores_5: hogar.menores_5,
    adultos_mayores: hogar.adultos_mayores,
    personas_discapacidad: hogar.personas_discapacidad,
    tenencia: hogar.tenencia,
    grupo_sisben: hogar.grupo_sisben,
    canal_contacto_preferido: hogar.canal_contacto_preferido,
    acepta_notificaciones: hogar.acepta_notificaciones,
  };
}
