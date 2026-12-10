// Filtros compartidos por /inmuebles, /resultados, /resultados.csv e /indicadores.

import { applyDecorators } from "@nestjs/common";
import { ApiQuery } from "@nestjs/swagger";
import { NIVELES, type Inmueble, type NivelRiesgo } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { EsquemaFiltros, TIPOS_AMENAZA, type Filtros } from "./modelo.tipos.js";

/** Documenta los filtros en OpenAPI. */
export const ApiFiltros = () =>
  applyDecorators(
    ApiQuery({ name: "localidad", required: false }),
    ApiQuery({ name: "barrio", required: false }),
    ApiQuery({ name: "id_zona", required: false, description: "Por ejemplo, ZI-01" }),
    ApiQuery({ name: "tipo_amenaza", required: false, enum: [...TIPOS_AMENAZA] }),
    ApiQuery({ name: "nivel", required: false, enum: [...NIVELES], description: "Nivel de riesgo calculado" }),
    ApiQuery({ name: "id_carga", required: false, description: "Carga de inmuebles; por defecto, la vigente" }),
  );

const VALORES: Record<string, string> = {
  nivel: `debe ser ${NIVELES.join(", ")}`,
  tipo_amenaza: `debe ser ${TIPOS_AMENAZA.join(", ")}`,
};

/** Valida los filtros de la query. Un filtro vacío (`?nivel=`) cuenta como no enviado. */
export function leerFiltros(query: unknown): Filtros {
  const enviados = Object.fromEntries(Object.entries((query ?? {}) as Record<string, unknown>).filter(([, valor]) => valor !== ""));
  const filtros = EsquemaFiltros.safeParse(enviados);
  if (filtros.success) return filtros.data;
  const campo = String(filtros.error.issues[0]?.path[0] ?? "");
  throw new ErrorApi(400, `El filtro «${campo}» ${VALORES[campo] ?? "debe ser un solo texto"}`);
}

/** Si algún filtro deja fuera inmuebles (`id_carga` solo elige la versión, no filtra). */
export const hayFiltros = ({ id_carga: _version, ...filtros }: Filtros): boolean => Object.values(filtros).some(Boolean);

/** Para comparar localidades y barrios sin importar mayúsculas ni tildes. */
const sinFormato = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Si un inmueble pasa los filtros. `nivel` es su nivel de riesgo; solo hace falta si se filtra por nivel. */
export function pasaFiltros(inmueble: Inmueble, nivel: NivelRiesgo | undefined, filtros: Filtros): boolean {
  if (filtros.localidad && sinFormato(inmueble.localidad) !== sinFormato(filtros.localidad)) return false;
  if (filtros.barrio && sinFormato(inmueble.barrio) !== sinFormato(filtros.barrio)) return false;
  if (filtros.id_zona && inmueble.id_zona.toUpperCase() !== filtros.id_zona.toUpperCase()) return false;
  if (filtros.tipo_amenaza && inmueble.tipo_amenaza !== filtros.tipo_amenaza) return false;
  if (filtros.nivel && nivel !== filtros.nivel) return false;
  return true;
}
