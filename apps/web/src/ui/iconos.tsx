// Íconos de trazo (24×24, 1.75 px), heredan el color del texto.

import type { ReactNode, SVGProps } from "react";

function Icono({ children, ...p }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
      {children}
    </svg>
  );
}

export const IconoMapa = () => (
  <Icono>
    <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
    <path d="M9 4v14M15 6v14" />
  </Icono>
);

/** Íconos de los conjuntos de datos (Cargar datos). */
export const IconoInmueble = () => (
  <Icono>
    <path d="M4 11 12 4l8 7" />
    <path d="M6 9.5V20h12V9.5M10 20v-5h4v5" />
  </Icono>
);
export const IconoHogar = () => (
  <Icono>
    <circle cx="9" cy="8" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.5M17.5 14a5 5 0 0 1 3 5" />
  </Icono>
);
export const IconoZona = () => (
  <Icono>
    <path d="m5 7 6-3 8 3 1 9-7 4-8-3Z" />
    <path d="M9 10.5c1.5-1 4-1 5 .5s.5 3.5-1.5 4" strokeDasharray="2 2" />
  </Icono>
);
export const IconoEvento = () => (
  <Icono>
    <path d="M12 3 2.5 20h19Z" />
    <path d="M12 10v4M12 17h.01" />
  </Icono>
);
export const IconoCosto = () => (
  <Icono>
    <ellipse cx="12" cy="7" rx="7" ry="3" />
    <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
  </Icono>
);

export const IconoGuia = () => (
  <Icono width="18" height="18">
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17h.01" />
  </Icono>
);

export const IconoRelieve = () => (
  <Icono width="16" height="16">
    <path d="m3 19 6-10 4 6 3-4 5 8Z" />
    <path d="m7.5 11.5 1.5 1 1.5-1" />
  </Icono>
);

export const IconoPublico = () => (
  <Icono>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z" />
  </Icono>
);

export const IconoCargar = () => (
  <Icono>
    <path d="M12 15V4M7 9l5-5 5 5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </Icono>
);

export const IconoAvisos = () => (
  <Icono>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" />
    <path d="M10 21h4" />
  </Icono>
);

/** Editar: un lápiz. */
export const IconoEditar = () => (
  <Icono>
    <path d="M14.5 5.5l4 4" />
    <path d="M4 20l1-4.5L15.8 4.7a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L8.5 19 4 20z" />
  </Icono>
);

/** Gestores: dos personas. */
export const IconoGestores = () => (
  <Icono>
    <circle cx="9" cy="8" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5" />
  </Icono>
);

/** Ruta: dos paradas unidas por un camino punteado. */
export const IconoRuta = () => (
  <Icono>
    <circle cx="6" cy="18" r="2.2" />
    <path d="M18 9.5c0 2.6-3 5.5-3 5.5s-3-2.9-3-5.5a3 3 0 0 1 6 0Z" />
    <circle cx="15" cy="9.5" r="0.8" />
    <path d="M8.2 18H14a2.5 2.5 0 0 0 0-5h-1" strokeDasharray="2 2.2" />
  </Icono>
);

/** Visitas de campo: tablero con una marca de revisado. */
export const IconoVisitas = () => (
  <Icono>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4V3h6v1" />
    <path d="m9 13 2 2 4-4" />
  </Icono>
);

export const IconoSistema = () => (
  <Icono>
    <rect x="4" y="4" width="7" height="7" rx="2" />
    <rect x="13" y="4" width="7" height="7" rx="3.5" />
    <rect x="4" y="13" width="7" height="7" rx="3.5" />
    <rect x="13" y="13" width="7" height="7" rx="2" />
  </Icono>
);

export const IconoSol = () => (
  <Icono>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Icono>
);

export const IconoLuna = () => (
  <Icono>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
  </Icono>
);

export const IconoPanel = () => (
  <Icono width="18" height="18">
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M9 4v16" />
  </Icono>
);

export const IconoFiltro = () => (
  <Icono width="18" height="18">
    <path d="M3 5h18l-7 8.5V19l-4 2v-7.5Z" />
  </Icono>
);

export const IconoMas = () => (
  <Icono>
    <circle cx="5" cy="12" r="1.4" fill="currentColor" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    <circle cx="19" cy="12" r="1.4" fill="currentColor" />
  </Icono>
);

/**
 * Íconos de población (indicadores de personas en riesgo). Trazos de Lucide (ISC, © Lucide Contributors): users, baby
 * y accessibility; y de Tabler Icons (MIT, © Paweł Kuna): old.
 */
export const IconoPersonas = () => (
  <Icono width="18" height="18">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </Icono>
);

export const IconoMenores = () => (
  <Icono width="18" height="18">
    <path d="M9 12h.01" />
    <path d="M15 12h.01" />
    <path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5" />
    <path d="M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1" />
  </Icono>
);

export const IconoMayores = () => (
  <Icono width="18" height="18">
    <path d="M11 21l-1-4-2-3V8" />
    <path d="M5 14l-1-3 4-3 3 2 3 .5" />
    <circle cx="8" cy="4" r="1" />
    <path d="M7 17l-2 4" />
    <path d="M16 21v-8.5a1.5 1.5 0 0 1 3 0v.5" />
  </Icono>
);

export const IconoDiscapacidad = () => (
  <Icono width="18" height="18">
    <circle cx="16" cy="4" r="1" />
    <path d="m18 19 1-7-6 1" />
    <path d="m5 8 3-3 5.5 3-2.36 3.5" />
    <path d="M4.24 14.5a5 5 0 0 0 6.88 6" />
    <path d="M13.76 17.5a5 5 0 0 0-6.88-6" />
  </Icono>
);

export const IconoSalir = () => (
  <Icono>
    <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" />
  </Icono>
);

/** Marca provisional: una onda de agua. */
export function Marca({ tamano = 28, animada = false }: { tamano?: number; animada?: boolean }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 32 32" aria-hidden className={animada ? "ui-marca ui-marca--animada" : "ui-marca"}>
      <rect width="32" height="32" rx="8" fill="var(--tinta)" />
      <path className="ui-marca__onda" d="M6 20c4 0 4-6 8-6s4 6 8 6 4-4 4-4" fill="none" stroke="var(--sobre-tinta)" strokeWidth="3" strokeLinecap="round" pathLength={1} />
    </svg>
  );
}
