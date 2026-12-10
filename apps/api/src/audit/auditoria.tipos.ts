import type { EntradaAuditoria } from "@cauce/contrato";

/** Qué se deja registrado: cargas, cambios de pesos, planes guardados y aprobados, notificaciones, visitas y cuentas. */
export type AccionAuditoria = EntradaAuditoria["accion"];

/** Quién hizo la acción: el nombre del usuario de la sesión, o "sistema" para lo que hace la API sola. */
export const SISTEMA = "sistema";
