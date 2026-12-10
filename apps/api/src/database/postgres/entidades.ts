// Entidades de TypeORM. Se declaran con EntitySchema y no con clases decoradas: el código corre con tsx, que no emite
// los metadatos de tipos que piden los decoradores, y así tampoco se redefinen como clases los tipos del contrato.
// Si se cambia algo aquí, va con una migración nueva en migrations/ (el test del almacén avisa si no coinciden).

import { EntitySchema } from "typeorm";
import type { FilaAuditoria, FilaCarga, FilaFicha, FilaInmuebleGeo, FilaNotificacion, FilaParametros, FilaPlan, FilaProgramada, FilaVigente, FilaVisita, FilaZonaGeo } from "./postgres.tipos.js";

export const CargaEntidad = new EntitySchema<FilaCarga>({
  name: "carga",
  tableName: "cargas",
  columns: {
    orden: { type: "bigint", primary: true, generated: "increment" },
    id_carga: { type: "text", unique: true },
    conjunto: { type: "text" },
    estado: { type: "text" },
    fecha: { type: "timestamptz" },
    usuario: { type: "text" },
    carga: { type: "jsonb" },
    datos: { type: "jsonb", nullable: true },
  },
  indices: [{ name: "cargas_conjunto_estado_idx", columns: ["conjunto", "estado", "orden"] }],
});

/** Qué versión está en uso en cada conjunto (POST /cargas/:id/usar). Sin fila, ese conjunto aún no tiene versión lista. */
export const VigenteEntidad = new EntitySchema<FilaVigente>({
  name: "vigente",
  tableName: "vigentes",
  columns: {
    conjunto: { type: "text", primary: true },
    id_carga: { type: "text" },
    desde: { type: "timestamptz" },
  },
  relations: {
    carga: { type: "many-to-one", target: "carga", joinColumn: { name: "id_carga", referencedColumnName: "id_carga" }, nullable: false, onDelete: "NO ACTION" },
  },
});

export const ParametrosEntidad = new EntitySchema<FilaParametros>({
  name: "parametros_modelo",
  tableName: "parametros_modelo",
  columns: {
    // Una sola fila: la clave siempre es true.
    id: { type: "boolean", primary: true, default: true },
    parametros: { type: "jsonb" },
    actualizado: { type: "timestamptz", updateDate: true },
  },
});

export const InmuebleGeoEntidad = new EntitySchema<FilaInmuebleGeo>({
  name: "inmueble_geo",
  tableName: "inmuebles_geo",
  columns: {
    id: { type: "bigint", primary: true, generated: "increment" },
    id_carga: { type: "text" },
    id_inmueble: { type: "text" },
    id_zona: { type: "text" },
    geom: { type: "geometry", spatialFeatureType: "Point", srid: 4326 },
  },
  relations: {
    carga: { type: "many-to-one", target: "carga", joinColumn: { name: "id_carga", referencedColumnName: "id_carga" }, nullable: false, onDelete: "NO ACTION" },
  },
  indices: [
    { name: "inmuebles_geo_geom_idx", columns: ["geom"], spatial: true },
    { name: "inmuebles_geo_carga_idx", columns: ["id_carga"] },
  ],
});

export const ZonaGeoEntidad = new EntitySchema<FilaZonaGeo>({
  name: "zona_geo",
  tableName: "zonas_geo",
  columns: {
    id: { type: "bigint", primary: true, generated: "increment" },
    id_carga: { type: "text" },
    id_zona: { type: "text" },
    elemento: { type: "text" },
    nivel_amenaza: { type: "text", nullable: true },
    geom: { type: "geometry", spatialFeatureType: "Geometry", srid: 4326 },
  },
  relations: {
    carga: { type: "many-to-one", target: "carga", joinColumn: { name: "id_carga", referencedColumnName: "id_carga" }, nullable: false, onDelete: "NO ACTION" },
  },
  indices: [
    { name: "zonas_geo_geom_idx", columns: ["geom"], spatial: true },
    { name: "zonas_geo_carga_idx", columns: ["id_carga"] },
  ],
});

export const PlanEntidad = new EntitySchema<FilaPlan>({
  name: "plan",
  tableName: "planes",
  columns: {
    orden: { type: "bigint", primary: true, generated: "increment" },
    id_plan: { type: "text", unique: true },
    id_carga: { type: "text" },
    estado: { type: "text" },
    fecha: { type: "timestamptz" },
    autor: { type: "text" },
    aprobado_por: { type: "text", nullable: true },
    plan: { type: "jsonb" },
  },
});

export const AuditoriaEntidad = new EntitySchema<FilaAuditoria>({
  name: "auditoria",
  tableName: "auditoria",
  columns: {
    id: { type: "bigint", primary: true, generated: "increment" },
    fecha: { type: "timestamptz" },
    usuario: { type: "text" },
    accion: { type: "text" },
    detalle: { type: "text" },
  },
  indices: [{ name: "auditoria_fecha_idx", columns: ["fecha"] }],
});

export const NotificacionEntidad = new EntitySchema<FilaNotificacion>({
  name: "notificacion",
  tableName: "notificaciones",
  columns: {
    orden: { type: "bigint", primary: true, generated: "increment" },
    id_notificacion: { type: "text", unique: true },
    id_zona: { type: "text", nullable: true },
    id_alerta: { type: "text", nullable: true },
    estado: { type: "text" },
    descartada: { type: "boolean", default: false },
    notificacion: { type: "jsonb" },
    descarte: { type: "jsonb", nullable: true },
  },
  indices: [{ name: "notificaciones_alerta_idx", columns: ["id_alerta"] }],
});

export const FichaEntidad = new EntitySchema<FilaFicha>({
  name: "ficha",
  tableName: "fichas",
  columns: {
    codigo: { type: "text", primary: true },
    id_inmueble: { type: "text", unique: true },
    creada_por: { type: "text" },
    fecha: { type: "timestamptz" },
  },
});

export const VisitaEntidad = new EntitySchema<FilaVisita>({
  name: "visita",
  tableName: "visitas",
  columns: {
    orden: { type: "bigint", primary: true, generated: "increment" },
    id_visita: { type: "text", unique: true },
    id_inmueble: { type: "text" },
    funcionario: { type: "text" },
    fecha: { type: "timestamptz" },
    estado_estructural: { type: "text", nullable: true },
    observaciones: { type: "text" },
  },
  indices: [{ name: "visitas_inmueble_idx", columns: ["id_inmueble"] }],
});

export const ProgramadaEntidad = new EntitySchema<FilaProgramada>({
  name: "programada",
  tableName: "visitas_programadas",
  columns: {
    id_programada: { type: "text", primary: true },
    id_inmueble: { type: "text" },
    funcionario: { type: "text" },
    fecha: { type: "text" },
    programada_por: { type: "text" },
    creada: { type: "timestamptz" },
  },
});

export const ENTIDADES = [CargaEntidad, VigenteEntidad, ParametrosEntidad, InmuebleGeoEntidad, ZonaGeoEntidad, PlanEntidad, AuditoriaEntidad, NotificacionEntidad, FichaEntidad, VisitaEntidad, ProgramadaEntidad];
