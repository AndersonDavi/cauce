// Alertas de lluvia del modo mock: se "reproduce" la lluvia de ejemplo y, por cada zona cuya estación pasó el umbral,
// queda la lectura más alta del mes. En real las detecta el servidor (GET /alertas); aquí es solo para el demo.
// Módulo puro: sin React ni red.

import type { AlertaLluvia, EstacionLluvia, LecturaLluvia, ZonasGeoJSON } from "@cauce/contrato";

/** Para no llenar la bandeja del demo: las zonas que más pasaron su umbral. */
export const MAX_ALERTAS_MOCK = 6;

/** "2026-09-20 13:00" → "2026-09-20T13:00:00" (hora local, como viene la lectura). */
export const isoDeLectura = (fecha_hora: string) => `${fecha_hora.replace(" ", "T")}:00`;

/** Una alerta por zona: la lectura más alta de las estaciones que la cubren, si pasa el umbral de la zona. */
export function alertasDeLluvia(zonas: ZonasGeoJSON, estaciones: EstacionLluvia[], lluvia: LecturaLluvia[], max = MAX_ALERTAS_MOCK): AlertaLluvia[] {
  const umbrales = new Map<string, number>();
  for (const f of zonas.features) {
    const p = f.properties;
    if (p.elemento === "zona" && p.umbral_lluvia_mm_h != null) umbrales.set(p.id_zona, p.umbral_lluvia_mm_h);
  }
  const porEstacion = new Map<string, LecturaLluvia[]>();
  for (const l of lluvia) porEstacion.set(l.id_estacion, [...(porEstacion.get(l.id_estacion) ?? []), l]);

  const alertas: AlertaLluvia[] = [];
  for (const [id_zona, umbral] of umbrales) {
    let mejor: LecturaLluvia | null = null;
    for (const e of estaciones) {
      if (!e.zonas_cubiertas.includes(id_zona)) continue;
      for (const l of porEstacion.get(e.id_estacion) ?? []) {
        // Mayor lectura; a igualdad, la más temprana (así el resultado no depende del orden del archivo).
        if (l.lluvia_mm > umbral && (!mejor || l.lluvia_mm > mejor.lluvia_mm || (l.lluvia_mm === mejor.lluvia_mm && l.fecha_hora < mejor.fecha_hora))) mejor = l;
      }
    }
    if (mejor)
      alertas.push({
        id_alerta: `ALR-${id_zona}-${mejor.fecha_hora.replace(/\D/g, "")}`,
        id_zona,
        id_estacion: mejor.id_estacion,
        fecha_hora: mejor.fecha_hora,
        lluvia_mm_h: mejor.lluvia_mm,
        umbral_mm_h: umbral,
      });
  }
  // Primero las que más pasaron su umbral; el id desempata para que el orden sea siempre el mismo.
  alertas.sort((a, b) => b.lluvia_mm_h / b.umbral_mm_h - a.lluvia_mm_h / a.umbral_mm_h || a.id_alerta.localeCompare(b.id_alerta));
  return alertas.slice(0, max);
}
