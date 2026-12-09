// Dónde viven los datos. Los servicios solo conocen esta interfaz; detrás puede haber memoria o Postgres.

import type { Carga, ConjuntoDatos, CostoReferencia, EntradaAuditoria, EventoHistorico, Hogar, Inmueble, ParametrosModelo, Plan, ZonasGeoJSON } from "@cauce/contrato";

/** Lo que trae cada conjunto de datos. */
export interface DatosConjunto {
  inmuebles: Inmueble[];
  hogares: Hogar[];
  zonas: ZonasGeoJSON;
  eventos: EventoHistorico[];
  costos: CostoReferencia[];
}

/** Datos ya limpios de un conjunto. */
export type DatosVersion = { [C in ConjuntoDatos]: { conjunto: C; datos: DatosConjunto[C] } }[ConjuntoDatos];

/** Una carga con los datos de su versión. `datos` es null si la carga quedó con errores y no se puede usar. */
export type Version = { [C in ConjuntoDatos]: { conjunto: C; carga: Carga; datos: DatosConjunto[C] | null } }[ConjuntoDatos];

export const ALMACEN = Symbol("ALMACEN");

export interface Almacen {
  /** Las versiones no se modifican ni se borran: son el rastro de auditoría. */
  guardarVersion(version: Version): Promise<void>;
  /** Historial completo, de la más antigua a la más reciente. */
  cargas(): Promise<Carga[]>;
  version(id_carga: string): Promise<Version | null>;
  /** Versión vigente de un conjunto: la última carga lista. */
  vigente<C extends ConjuntoDatos>(conjunto: C): Promise<{ carga: Carga; datos: DatosConjunto[C] } | null>;
  totalCargas(): Promise<number>;
  /** Pesos y cortes del modelo que guardó planeación; null si nadie los ha cambiado (se usan los de por defecto). */
  parametros(): Promise<ParametrosModelo | null>;
  guardarParametros(parametros: ParametrosModelo): Promise<void>;

  /** Guarda un plan nuevo. Falla si ya existe uno con el mismo id. */
  guardarPlan(plan: Plan): Promise<void>;
  /** Reemplaza un plan que ya existe (por ejemplo, al aprobarlo). */
  actualizarPlan(plan: Plan): Promise<void>;
  /** Planes guardados, del más antiguo al más reciente. */
  planes(): Promise<Plan[]>;
  plan(id_plan: string): Promise<Plan | null>;

  /** Las entradas de auditoría no se modifican ni se borran. */
  registrarAuditoria(entrada: EntradaAuditoria): Promise<void>;
  /** Auditoría de la más reciente a la más antigua. */
  auditoria(): Promise<EntradaAuditoria[]>;
}
