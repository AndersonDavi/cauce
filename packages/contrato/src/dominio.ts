// Entidades del sample ya limpias. Los nombres de campo son los del sample (ver docs/datos.md).
// Un vacío del sample llega como null; si se imputó, la marca queda en `marcas`.

import type { FeatureCollection, Linea, Poligono, Punto } from "./geojson.js";

export type TipoAmenaza = "inundacion" | "deslizamiento" | "incendio_forestal";
export type NivelAmenaza = "alta" | "media" | "baja";
export type Uso = "Residencial" | "Mixto" | "Comercial";
export type TipoOcupacion = "Formal" | "Informal";
export type Material = "Bloque/concreto" | "Bahareque" | "Madera" | "Materiales recuperados" | "Mixto";
export type EstadoEstructural = "Bueno" | "Regular" | "Malo";

/** Qué se le hizo a un inmueble durante la limpieza o qué se detectó en él. */
export type MarcaCalidad =
  | "coordenadas_invertidas_corregidas"
  | "barrio_normalizado"
  | "material_imputado"
  | "estado_imputado"
  | "construccion_nueva"
  | "sin_visita_tecnica"
  /** Algún número o categoría venía ilegible y se imputó (moda o mediana de la zona; el nivel de amenaza, por su polígono). */
  | "valor_corregido";

export interface Inmueble {
  id_inmueble: string;
  codigo_predial: string | null; // null si la ocupación es informal
  direccion_aprox: string;
  barrio: string;
  localidad: string;
  latitud: number;
  longitud: number;
  id_zona: string;
  tipo_amenaza: TipoAmenaza;
  fuente_amenaza: string;
  nivel_amenaza: NivelAmenaza; // del sitio, no es el riesgo
  distancia_cauce_m: number | null; // solo inundación
  distancia_vegetacion_m: number | null; // solo incendio
  pendiente_terreno_pct: number | null;
  uso: Uso;
  estrato: number;
  tipo_ocupacion: TipoOcupacion;
  material_predominante: Material | null;
  num_pisos: number;
  anio_construccion_aprox: number;
  estado_estructural: EstadoEstructural | null;
  area_construida_m2: number;
  tiene_alcantarillado: boolean;
  tiene_muro_contencion: boolean | null; // solo deslizamiento
  eventos_previos: number;
  fecha_ultimo_evento: string | null; // AAAA-MM-DD
  num_hogares: number;
  num_personas: number;
  menores_5: number;
  adultos_mayores: number;
  personas_discapacidad: number;
  avaluo_catastral_cop: number | null; // null si es informal
  fecha_ultima_visita: string | null; // null = nunca visitado
  marcas: MarcaCalidad[];
}

/**
 * Datos de las personas de un inmueble (cuántas son y cuántas son menores de 5, adultos mayores o con discapacidad).
 * Sirven para calcular en el servidor, pero nunca salen de la API ligados a un inmueble: ni a funcionarios, ni en la
 * pestaña Red del navegador. Afuera solo van totales agregados (docs/contrato.md, «Datos de personas»).
 */
export const CAMPOS_PERSONAS = ["num_hogares", "num_personas", "menores_5", "adultos_mayores", "personas_discapacidad"] as const;
export type CampoPersonas = (typeof CAMPOS_PERSONAS)[number];

/** El inmueble tal como lo recibe el navegador: sin ningún dato de las personas que viven en él. */
export type InmuebleMapa = Omit<Inmueble, CampoPersonas>;

/** Quita del inmueble los datos de sus personas antes de mandarlo fuera de la API. */
export function sinPersonas(inmueble: Inmueble | InmuebleMapa): InmuebleMapa {
  const copia: Record<string, unknown> = { ...inmueble };
  for (const campo of CAMPOS_PERSONAS) delete copia[campo];
  return copia as InmuebleMapa;
}

export type GrupoSisben ="A" | "B" | "C" | "D" | "Sin encuesta";
export type Tenencia = "Propia" | "Arriendo" | "Posesión sin título" | "Familiar/cedida";
export type CanalContacto = "WhatsApp" | "Llamada" | "SMS" | "Visita presencial";

/** Dato personal (Ley 1581): solo para roles de funcionario, nunca en endpoints públicos. */
export interface Hogar {
  id_hogar: string;
  id_inmueble: string;
  num_personas: number;
  menores_5: number;
  adultos_mayores: number;
  personas_discapacidad: number;
  jefe_hogar_sexo: "F" | "M";
  jefe_hogar_rango_edad: "18-28" | "29-45" | "46-60" | "60+";
  grupo_sisben: GrupoSisben;
  tenencia: Tenencia;
  canal_contacto_preferido: CanalContacto;
  telefono_enmascarado: string;
  acepta_notificaciones: boolean;
}

export interface PropiedadesZona {
  id_zona: string; // ZI = inundación, ZD = deslizamiento, ZF = incendio
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
  fuente: string;
  localidad: string;
  barrios: string[]; // el sample los trae separados por coma
  umbral_lluvia_mm_h: number | null; // null en incendio
}

/** Cada zona trae un polígono `alta` (interior), uno `media` (exterior) y, en inundación, el cauce. */
export type ElementoZona =
  | ({ elemento: "zona"; nivel_amenaza: "alta" | "media" } & PropiedadesZona)
  | ({ elemento: "cauce"; nivel_amenaza: null } & PropiedadesZona);

export type ZonasGeoJSON = FeatureCollection<Poligono | Linea, ElementoZona>;

/** Inmuebles como puntos para el mapa del funcionario, sin datos de sus personas. */
export type InmueblesGeoJSON = FeatureCollection<Punto, InmuebleMapa>;

export interface EventoHistorico {
  id_evento: string;
  fecha: string;
  tipo_evento: string;
  id_zona: string;
  barrio: string;
  latitud: number;
  longitud: number;
  lluvia_mm_24h: number;
  viviendas_afectadas: number;
  viviendas_destruidas: number;
  personas_afectadas: number;
  personas_heridas: number;
  atendido_por: string;
}

export interface EstacionLluvia {
  id_estacion: string;
  nombre: string;
  latitud: number;
  longitud: number;
  zonas_cubiertas: string[];
}

export interface LecturaLluvia {
  id_estacion: string;
  fecha_hora: string; // AAAA-MM-DD HH:mm, hora local
  lluvia_mm: number;
}

export interface CostoReferencia {
  intervencion: string;
  unidad: string;
  costo_referencia_cop: number;
}
