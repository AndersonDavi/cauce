import type { Hallazgo, Hogar, ZonasGeoJSON } from "@cauce/contrato";

export interface TelefonoSeguro {
  valor: string;
  /** true si el valor venía completo y hubo que enmascararlo. */
  cambio: boolean;
}

export interface HogaresSeguros {
  hogares: Hogar[];
  hallazgos: Hallazgo[];
}

export interface ZonasSeguras {
  zonas: ZonasGeoJSON;
  hallazgos: Hallazgo[];
}
