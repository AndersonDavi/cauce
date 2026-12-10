// Forma de las filas de cada tabla. Los datos del dominio van tal cual los define @cauce/contrato, en columnas JSONB:
// aquí no se repiten sus campos.

import type { Geometry, Point } from "typeorm";
import type { Carga, ConjuntoDatos, EntradaAuditoria, EstadoCarga, EstadoPlan, Notificacion, ParametrosModelo, Plan } from "@cauce/contrato";
import type { RegistroNotificacion } from "../almacen.js";

/** Una carga y los datos de su versión. Las filas no se modifican ni se borran: son el rastro de auditoría. */
export interface FilaCarga {
  /** Orden de llegada. Postgres entrega los bigint como texto. */
  orden: string;
  id_carga: string;
  conjunto: ConjuntoDatos;
  estado: EstadoCarga;
  fecha: Date;
  usuario: string;
  carga: Carga;
  /** null si la carga quedó con errores. */
  datos: object | null;
}

/** Pesos y cortes del modelo: una sola fila. */
export interface FilaParametros {
  id: boolean;
  parametros: ParametrosModelo;
  actualizado: Date;
}

/** Un punto por inmueble de cada versión de inmuebles, para consultas espaciales y QGIS. */
export interface FilaInmuebleGeo {
  id: string;
  id_carga: string;
  id_inmueble: string;
  id_zona: string;
  geom: Point;
  carga?: FilaCarga;
}

/** Una geometría por elemento de zona (polígonos alta y media y cauce) de cada versión de zonas. */
export interface FilaZonaGeo {
  id: string;
  id_carga: string;
  id_zona: string;
  elemento: string;
  nivel_amenaza: string | null;
  geom: Geometry;
  carga?: FilaCarga;
}

/** Lo que se escribe al guardar una geometría: el id lo pone la base y la relación no se carga. */
export type NuevoInmuebleGeo = Omit<FilaInmuebleGeo, "id" | "carga">;
export type NuevaZonaGeo = Omit<FilaZonaGeo, "id" | "carga">;

/** Un plan guardado. El plan completo va en JSONB; estado, autor y aprobación van además en columnas para filtrar. */
export interface FilaPlan {
  /** Orden de llegada. Postgres entrega los bigint como texto. */
  orden: string;
  id_plan: string;
  id_carga: string;
  estado: EstadoPlan;
  fecha: Date;
  autor: string;
  aprobado_por: string | null;
  plan: Plan;
}

/** Una entrada de auditoría. Las filas no se modifican ni se borran. */
export interface FilaAuditoria {
  id: string;
  fecha: Date;
  usuario: string;
  accion: EntradaAuditoria["accion"];
  detalle: string;
}

/** Una notificación. La notificación completa va en JSONB; zona, alerta y estado van además en columnas para filtrar. */
export interface FilaNotificacion {
  /** Orden de llegada. Postgres entrega los bigint como texto. */
  orden: string;
  id_notificacion: string;
  id_zona: string | null;
  id_alerta: string | null;
  estado: Notificacion["estado"];
  descartada: boolean;
  notificacion: Notificacion;
  descarte: RegistroNotificacion["descarte"];
}

/** El código público de la ficha de una vivienda: uno por vivienda. */
export interface FilaFicha {
  codigo: string;
  id_inmueble: string;
  creada_por: string;
  fecha: Date;
}

/** Una visita de campo. Las filas no se modifican ni se borran. */
export interface FilaVisita {
  /** Orden de llegada. Postgres entrega los bigint como texto. */
  orden: string;
  id_visita: string;
  id_inmueble: string;
  funcionario: string;
  fecha: Date;
  estado_estructural: "Bueno" | "Regular" | "Malo" | null;
  observaciones: string;
}

/** Versión en uso de un conjunto: una fila por conjunto. */
export interface FilaVigente {
  conjunto: ConjuntoDatos;
  id_carga: string;
  /** Desde cuándo está en uso. */
  desde: Date;
  carga?: FilaCarga;
}

export interface FilaProgramada {
  id_programada: string;
  id_inmueble: string;
  funcionario: string;
  /** AAAA-MM-DD. */
  fecha: string;
  programada_por: string;
  creada: Date;
}
