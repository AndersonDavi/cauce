// Consulta pública: solo agregados por zona, sin inmuebles ni hogares (Ley 1581).

import { useMemo } from "react";
import { NIVELES, type NivelRiesgo } from "@cauce/contrato";
import { COLOR_AMENAZA, COLOR_NIVEL, ETIQUETA_AMENAZA, IconoAmenaza, numero } from "../ui";
import { useCauce } from "../estado/cauce";

export function Publico() {
  const { datos, resultadoPorId } = useCauce();
  const zonas = useMemo(() => {
    if (!datos) return [];
    const resumen = new Map<string, { nombre: string; tipo: keyof typeof COLOR_AMENAZA; localidad: string; niveles: Record<NivelRiesgo, number>; personas: number }>();
    for (const f of datos.zonas.features) {
      const p = f.properties;
      if (!resumen.has(p.id_zona)) resumen.set(p.id_zona, { nombre: p.nombre_zona, tipo: p.tipo_amenaza, localidad: p.localidad, niveles: { bajo: 0, medio: 0, alto: 0, critico: 0 }, personas: 0 });
    }
    for (const inm of datos.inmuebles) {
      const z = resumen.get(inm.id_zona);
      const r = resultadoPorId.get(inm.id_inmueble);
      if (!z || !r) continue;
      z.niveles[r.nivel]++;
      z.personas += inm.num_personas;
    }
    return [...resumen.entries()].sort((a, b) => b[1].niveles.critico - a[1].niveles.critico || b[1].niveles.alto - a[1].niveles.alto);
  }, [datos, resultadoPorId]);

  return (
    <div className="publico ui-aparecer">
      <p className="publico__nota">Vista de consulta pública: el riesgo se muestra agregado por zona. No incluye inmuebles ni datos de las familias.</p>
      <ul className="publico__zonas">
        {zonas.map(([id, z]) => {
          const total = NIVELES.reduce((s, n) => s + z.niveles[n], 0);
          return (
            <li key={id} className="publico__zona">
              <div className="publico__cabecera">
                <span>
                  <IconoAmenaza tipo={z.tipo} tamano={18} /> <strong>{z.nombre}</strong>
                </span>
                <span className="publico__sub">{ETIQUETA_AMENAZA[z.tipo]} · {z.localidad.replace("Localidad ", "")}</span>
              </div>
              <div className="publico__barra" aria-label={`${z.niveles.critico} críticos, ${z.niveles.alto} altos, ${z.niveles.medio} medios, ${z.niveles.bajo} bajos`}>
                {[...NIVELES].reverse().map((n) => (z.niveles[n] ? <span key={n} style={{ flex: z.niveles[n], background: COLOR_NIVEL[n] }} title={`${z.niveles[n]} ${n}`} /> : null))}
              </div>
              <span className="publico__sub">
                {numero(total)} inmuebles · {numero(z.personas)} personas expuestas · {numero(z.niveles.critico)} en riesgo crítico
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
