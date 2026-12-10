// Colores y etiquetas del dominio, en un solo lugar: el mapa (que no lee CSS) y los componentes los usan.
// Deben coincidir con tokens.css.

import type { NivelRiesgo, TipoAmenaza } from "@cauce/contrato";

export const COLOR_NIVEL: Record<NivelRiesgo, string> = {
  bajo: "#f2c94c",
  medio: "#f2994a",
  alto: "#e5533d",
  critico: "#a3123a",
};

export const ETIQUETA_NIVEL: Record<NivelRiesgo, string> = {
  bajo: "Bajo",
  medio: "Medio",
  alto: "Alto",
  critico: "Crítico",
};

export const COLOR_AMENAZA: Record<TipoAmenaza, string> = {
  inundacion: "#2f6fde",
  deslizamiento: "#9a6a2f",
  incendio_forestal: "#d9480f",
};

export const ETIQUETA_AMENAZA: Record<TipoAmenaza, string> = {
  inundacion: "Inundación",
  deslizamiento: "Deslizamiento",
  incendio_forestal: "Incendio de cobertura vegetal",
};

export const COLOR_FACTOR = {
  amenaza: "#2f6fde",
  fisica: "#9a6a2f",
  social: "#7c62b0",
  exposicion: "#59544f",
} as const;

export const ETIQUETA_FACTOR = {
  amenaza: "Amenaza",
  fisica: "Vulnerabilidad física",
  social: "Vulnerabilidad social",
  exposicion: "Exposición",
} as const;

export const COLOR_MEDIDA = {
  reubicar: "#7c62b0",
  mitigar_obra: "#2f6fde",
  mitigar_mejoramiento: "#9a6a2f",
  vigilar: "#59544f",
  comunicar: "#2e9e5b",
} as const;

/** Estado de una cuenta de gestor: activa (ya eligió su clave) o invitada (tiene el enlace y aún no entra). */
export const COLOR_ESTADO_CUENTA = { activo: "#2e9e5b", invitado: "#f2994a", desactivada: "#71717a" } as const;
