// Escala de los cuatro niveles de riesgo con el actual resaltado: se entiende de un vistazo, aun sin leer.

import type { CSSProperties } from "react";
import type { NivelRiesgo } from "@cauce/contrato";
import { COLOR_NIVEL } from "./colores";
import "./escala-nivel.css";

const NIVELES: { nivel: NivelRiesgo; etiqueta: string }[] = [
  { nivel: "bajo", etiqueta: "Bajo" },
  { nivel: "medio", etiqueta: "Medio" },
  { nivel: "alto", etiqueta: "Alto" },
  { nivel: "critico", etiqueta: "Crítico" },
];

export function EscalaNivel({ nivel }: { nivel: NivelRiesgo }) {
  const actual = NIVELES.find((n) => n.nivel === nivel)?.etiqueta ?? nivel;
  return (
    <div className="ui-niveles" role="img" aria-label={`Nivel de riesgo: ${actual}, en una escala de bajo, medio, alto y crítico`}>
      {NIVELES.map((n) => (
        <div key={n.nivel} className={n.nivel === nivel ? "ui-niveles__tramo ui-niveles__tramo--actual" : "ui-niveles__tramo"} style={{ "--color-tramo": COLOR_NIVEL[n.nivel] } as CSSProperties}>
          <span className="ui-niveles__barra" />
          <span className="ui-niveles__etiqueta">{n.etiqueta}</span>
        </div>
      ))}
    </div>
  );
}
