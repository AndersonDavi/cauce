// Consulta pública: solo agregados por zona, sin inmuebles ni hogares (Ley 1581).

import { useMemo } from "react";
import { NIVELES } from "@cauce/contrato";
import { Chip, COLOR_NIVEL, ETIQUETA_AMENAZA, IconoAmenaza, numero } from "../ui";
import { useCauce } from "../estado/cauce";
import { resumenPublico } from "../api/publico";

export function Publico() {
  const { datos, publico, resultadoPorId } = useCauce();
  // Con la API llega ya agregado (GET /publico/zonas); con los datos de ejemplo se agrega aquí con la misma forma.
  const zonas = useMemo(() => {
    const resumen = publico?.resumen ?? (datos ? resumenPublico(datos.zonas, datos.inmuebles, (id) => resultadoPorId.get(id)?.nivel) : []);
    return [...resumen].sort((a, b) => b.inmuebles_por_nivel.critico - a.inmuebles_por_nivel.critico || b.inmuebles_por_nivel.alto - a.inmuebles_por_nivel.alto);
  }, [datos, publico, resultadoPorId]);

  return (
    <div className="publico ui-aparecer">
      <p className="publico__nota">Vista de consulta pública: el riesgo se muestra agregado por zona. No incluye inmuebles ni datos de las familias.</p>
      <ul className="publico__zonas">
        {zonas.map((z) => {
          const niveles = z.inmuebles_por_nivel;
          const total = NIVELES.reduce((s, n) => s + niveles[n], 0);
          return (
            <li key={z.id_zona} className="publico__zona">
              <div className="publico__cabecera">
                <span>
                  <IconoAmenaza tipo={z.tipo_amenaza} tamano={18} /> <strong>{z.nombre_zona}</strong>
                  {z.alerta_activa && (
                    <>
                      {" "}
                      <Chip color="var(--senal-alerta)">Alerta por lluvia</Chip>
                    </>
                  )}
                </span>
                <span className="publico__sub">
                  {ETIQUETA_AMENAZA[z.tipo_amenaza]} · {z.localidad.replace("Localidad ", "")}
                </span>
              </div>
              <div className="publico__barra" aria-label={`${niveles.critico} críticos, ${niveles.alto} altos, ${niveles.medio} medios, ${niveles.bajo} bajos`}>
                {[...NIVELES].reverse().map((n) => (niveles[n] ? <span key={n} style={{ flex: niveles[n], background: COLOR_NIVEL[n] }} title={`${niveles[n]} ${n}`} /> : null))}
              </div>
              <span className="publico__sub">
                {numero(total)} inmuebles · {numero(z.personas_expuestas)} personas expuestas · {numero(niveles.critico)} en riesgo crítico
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
