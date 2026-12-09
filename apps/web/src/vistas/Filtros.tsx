import { useMemo } from "react";
import { NIVELES } from "@cauce/contrato";
import { Boton, ETIQUETA_AMENAZA, ETIQUETA_NIVEL, Selector } from "../ui";
import { FILTROS_VACIOS, useCauce, type Filtros as TipoFiltros } from "../estado/cauce";

const unicos = (v: string[]) => [...new Set(v)].sort((a, b) => a.localeCompare(b, "es"));

export function Filtros() {
  const { datos, filtros, setFiltros } = useCauce();
  const inmuebles = datos?.inmuebles ?? [];

  // Los barrios y zonas disponibles dependen de la localidad elegida.
  const opciones = useMemo(() => {
    const enLocalidad = inmuebles.filter((i) => !filtros.localidad || i.localidad === filtros.localidad);
    const nombreZona = new Map((datos?.zonas.features ?? []).map((f) => [f.properties.id_zona, f.properties.nombre_zona]));
    return {
      localidades: unicos(inmuebles.map((i) => i.localidad)).map((v) => ({ valor: v, etiqueta: v.replace("Localidad ", "") })),
      barrios: unicos(enLocalidad.map((i) => i.barrio)).map((v) => ({ valor: v, etiqueta: v })),
      zonas: unicos(enLocalidad.map((i) => i.id_zona)).map((v) => ({ valor: v, etiqueta: `${v} · ${nombreZona.get(v) ?? ""}` })),
    };
  }, [inmuebles, datos, filtros.localidad]);

  const cambiar = (parcial: Partial<TipoFiltros>) => setFiltros({ ...filtros, ...parcial });
  const activos = Object.values(filtros).some(Boolean);

  return (
    <div className="filtros">
      <Selector etiqueta="Localidad" valor={filtros.localidad} opciones={opciones.localidades} onCambio={(v) => cambiar({ localidad: v, barrio: "", id_zona: "" })} />
      <Selector etiqueta="Barrio" valor={filtros.barrio} opciones={opciones.barrios} onCambio={(v) => cambiar({ barrio: v })} todas="Todos" />
      <Selector etiqueta="Zona" valor={filtros.id_zona} opciones={opciones.zonas} onCambio={(v) => cambiar({ id_zona: v })} />
      <Selector
        etiqueta="Amenaza"
        valor={filtros.tipo_amenaza}
        opciones={Object.entries(ETIQUETA_AMENAZA).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
        onCambio={(v) => cambiar({ tipo_amenaza: v as TipoFiltros["tipo_amenaza"] })}
      />
      <Selector
        etiqueta="Nivel de riesgo"
        valor={filtros.nivel}
        opciones={[...NIVELES].reverse().map((n) => ({ valor: n, etiqueta: ETIQUETA_NIVEL[n] }))}
        onCambio={(v) => cambiar({ nivel: v as TipoFiltros["nivel"] })}
        todas="Todos"
      />
      <div className="filtros__acciones">
        <Boton variante="fantasma" tamano="s" disabled={!activos} onClick={() => setFiltros(FILTROS_VACIOS)}>
          Limpiar filtros
        </Boton>
      </div>
    </div>
  );
}
