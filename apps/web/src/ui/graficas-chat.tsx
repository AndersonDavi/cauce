// Mini gráficas para las respuestas del chat (HTML y CSS, sin librerías; heredan tipografía y tema).
// - EscalaCortes: la escala de 0 a 100 partida por los cortes de nivel (por defecto 20 / 35 / 50).
// - BarraPesos: cómo se reparte un total entre varias partes (por defecto wf / ws).

import { COLOR_NIVEL, COLOR_FACTOR, ETIQUETA_NIVEL } from "./colores";
import "./graficas-chat.css";

export function EscalaCortes({ medio = 20, alto = 35, critico = 50, valor, titulo = "Niveles de riesgo (puntaje 0 a 100)" }: { medio?: number; alto?: number; critico?: number; valor?: number; titulo?: string }) {
  const tramos = [
    { nivel: "bajo" as const, desde: 0, hasta: medio },
    { nivel: "medio" as const, desde: medio, hasta: alto },
    { nivel: "alto" as const, desde: alto, hasta: critico },
    { nivel: "critico" as const, desde: critico, hasta: 100 },
  ];
  return (
    <figure className="ui-grafica" aria-label={`${titulo}: medio desde ${medio}, alto desde ${alto}, crítico desde ${critico}`}>
      <figcaption>{titulo}</figcaption>
      <div className="ui-escala">
        {tramos.map((t) => (
          <div key={t.nivel} className="ui-escala__tramo" style={{ flexGrow: t.hasta - t.desde, background: COLOR_NIVEL[t.nivel] }} title={`${ETIQUETA_NIVEL[t.nivel]}: ${t.desde} a ${t.hasta}`} />
        ))}
        {valor !== undefined && <span className="ui-escala__marca" style={{ left: `${Math.min(100, Math.max(0, valor))}%` }} aria-label={`Puntaje ${valor}`} />}
      </div>
      <div className="ui-escala__cortes" aria-hidden>
        <span style={{ left: "0%" }}>0</span>
        {[medio, alto, critico].map((c) => (
          <span key={c} style={{ left: `${c}%` }}>
            {c}
          </span>
        ))}
        <span style={{ left: "100%" }}>100</span>
      </div>
      <div className="ui-escala__nombres">
        {tramos.map((t) => (
          <span key={t.nivel} style={{ flexGrow: t.hasta - t.desde }}>
            {ETIQUETA_NIVEL[t.nivel]}
          </span>
        ))}
      </div>
    </figure>
  );
}

export function BarraPesos({ partes, titulo = "Pesos de la vulnerabilidad" }: { partes?: { etiqueta: string; valor: number; color?: string }[]; titulo?: string }) {
  const lista = partes ?? [
    { etiqueta: "wf · física", valor: 0.5, color: COLOR_FACTOR.fisica },
    { etiqueta: "ws · social", valor: 0.5, color: COLOR_FACTOR.social },
  ];
  const total = lista.reduce((a, p) => a + p.valor, 0) || 1;
  return (
    <figure className="ui-grafica" aria-label={`${titulo}: ${lista.map((p) => `${p.etiqueta} ${Math.round((p.valor / total) * 100)} %`).join(", ")}`}>
      <figcaption>{titulo}</figcaption>
      <div className="ui-pesos">
        {lista.map((p) => (
          <div key={p.etiqueta} className="ui-pesos__parte" style={{ flexGrow: p.valor, background: p.color ?? COLOR_FACTOR.exposicion }}>
            {Math.round((p.valor / total) * 100)} %
          </div>
        ))}
      </div>
      <div className="ui-pesos__nombres">
        {lista.map((p) => (
          <span key={p.etiqueta} style={{ flexGrow: p.valor }}>
            {p.etiqueta}
          </span>
        ))}
      </div>
    </figure>
  );
}
