// Calidad de datos: qué se encontró en la carga y qué se hizo con cada hallazgo.

import { Cifra, numero, Tarjeta } from "../ui";
import { useCauce } from "../estado/cauce";
import { MODO } from "../api/cliente";

const TITULO: Record<string, string> = {
  duplicado: "Filas duplicadas",
  coordenadas_invertidas: "Latitud y longitud invertidas",
  barrio_inconsistente: "Barrio con nombre inconsistente",
  vacio_material: "Material sin dato",
  vacio_estado: "Estado estructural sin dato",
  construccion_nueva: "Construcciones nuevas (2026)",
  sin_visita_tecnica: "Sin visita técnica",
  fila_invalida: "Filas inválidas",
};

export function Datos() {
  const { datos } = useCauce();
  if (!datos) return null;
  const { carga } = datos;
  const fecha = new Date(carga.fecha).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="datos ui-aparecer">
      <Tarjeta>
        <div className="datos__resumen">
          <Cifra compacta valor={numero(carga.reporte.filas_leidas)} etiqueta="filas leídas" />
          <Cifra compacta valor={numero(carga.reporte.filas_validas)} etiqueta="inmuebles válidos" />
          <Cifra compacta valor={numero(carga.hogares)} etiqueta="hogares" />
        </div>
        <p className="datos__meta">
          {carga.id_carga} · {carga.reporte.archivo} · {fecha} · {MODO === "mock" ? "datos de ejemplo" : carga.usuario}
        </p>
      </Tarjeta>
      <ul className="datos__hallazgos">
        {carga.reporte.hallazgos.map((h) => (
          <li key={h.tipo} className="datos__hallazgo">
            <div className="datos__hallazgo-cabecera">
              <strong>{TITULO[h.tipo] ?? h.tipo}</strong>
              <span className="datos__cantidad">{numero(h.cantidad)}</span>
            </div>
            <span className="datos__accion">{h.accion}</span>
            {h.cantidad <= 6 && <span className="datos__ids">{h.ids.join(", ")}</span>}
          </li>
        ))}
      </ul>
      <p className="datos__nota">Datos sintéticos del reto: no representan ningún mapa oficial de amenaza.</p>
    </div>
  );
}
