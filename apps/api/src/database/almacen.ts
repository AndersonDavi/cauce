// Dónde viven los datos. Los servicios solo conocen esta interfaz; detrás puede haber memoria o Postgres.

import type { VisitaProgramada, Carga, ConjuntoDatos, CostoReferencia, EntradaAuditoria, EventoHistorico, Hogar, Inmueble, Notificacion, ParametrosModelo, Plan, Visita, ZonasGeoJSON } from "@cauce/contrato";

/** Lo que se guarda de una visita programada: si ya se cumplió se calcula al leer, con las visitas. */
export type ProgramadaGuardada = Omit<VisitaProgramada, "id_visita">;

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

/**
 * Una notificación guardada. Las descartadas no se borran: quedan con quién y cuándo, para el historial, pero ya no
 * salen en la bandeja.
 */
export interface RegistroNotificacion {
  notificacion: Notificacion;
  descarte: { por: string; fecha: string } | null;
}

/** El código público de la ficha de una vivienda. La ficha se arma al leerla, con los datos vigentes. */
export interface RegistroFicha {
  codigo: string;
  id_inmueble: string;
  creada_por: string;
  fecha: string;
}

export const ALMACEN = Symbol("ALMACEN");

export interface Almacen {
  /**
   * Las versiones no se modifican ni se borran: son el rastro de auditoría. Una versión lista (con datos) queda como la
   * vigente de su conjunto.
   */
  guardarVersion(version: Version): Promise<void>;
  /** Historial completo, de la más antigua a la más reciente. */
  cargas(): Promise<Carga[]>;
  version(id_carga: string): Promise<Version | null>;
  /** Versión vigente de un conjunto: la última lista que se subió o la que se eligió con `usarVersion`. */
  vigente<C extends ConjuntoDatos>(conjunto: C): Promise<{ carga: Carga; datos: DatosConjunto[C] } | null>;
  /** id de la versión vigente de cada conjunto que tenga una. */
  idsVigentes(): Promise<Partial<Record<ConjuntoDatos, string>>>;
  /** Deja una versión lista como la vigente de su conjunto. Quien llama ya comprobó que existe y que está lista. */
  usarVersion(conjunto: ConjuntoDatos, id_carga: string): Promise<void>;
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

  /** Guarda notificaciones nuevas, todas o ninguna. Falla si alguna ya existe. */
  guardarNotificaciones(registros: RegistroNotificacion[]): Promise<void>;
  /** Reemplaza una notificación que ya existe (al aprobarla o descartarla). */
  actualizarNotificacion(registro: RegistroNotificacion): Promise<void>;
  /** Todas, incluidas las descartadas, en el orden en que se crearon. */
  notificaciones(): Promise<RegistroNotificacion[]>;

  /** Guarda el código de una vivienda. Falla si el código o la vivienda ya tienen uno. */
  guardarFicha(ficha: RegistroFicha): Promise<void>;
  fichaPorCodigo(codigo: string): Promise<RegistroFicha | null>;
  fichaPorInmueble(id_inmueble: string): Promise<RegistroFicha | null>;

  /** Las visitas no se modifican ni se borran. */
  guardarVisita(visita: Visita): Promise<void>;
  /** En el orden en que se registraron. */
  visitas(): Promise<Visita[]>;

  /** Agenda de visitas. Una programada no se edita: se quita y se programa otra. */
  guardarProgramada(p: ProgramadaGuardada): Promise<void>;
  programadas(): Promise<ProgramadaGuardada[]>;
  quitarProgramada(id_programada: string): Promise<void>;
}
