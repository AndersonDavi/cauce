// Estado compartido de la app: datos, parámetros del modelo, filtros, selección, rol y tema.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PARAMETROS_POR_DEFECTO, type Inmueble, type NivelRiesgo, type ParametrosModelo, type ResultadoInmueble, type TipoAmenaza } from "@cauce/contrato";
import { calcularIndicadores, reponderar } from "@cauce/motor";
import { cargarDatos, type DatosApp } from "../api/cliente";

export interface Filtros {
  localidad: string;
  barrio: string;
  id_zona: string;
  tipo_amenaza: "" | TipoAmenaza;
  nivel: "" | NivelRiesgo;
}

export const FILTROS_VACIOS: Filtros = { localidad: "", barrio: "", id_zona: "", tipo_amenaza: "", nivel: "" };

export type Rol = "planeacion" | "publico";
export type Tema = "claro" | "oscuro";

interface EstadoCauce {
  datos: DatosApp | null;
  error: string | null;
  parametros: ParametrosModelo;
  setParametros: (p: ParametrosModelo) => void;
  /** Resultados con los parámetros actuales, en orden de prioridad. */
  resultados: ResultadoInmueble[];
  resultadoPorId: Map<string, ResultadoInmueble>;
  inmueblePorId: Map<string, Inmueble>;
  filtros: Filtros;
  setFiltros: (f: Filtros) => void;
  /** Ids que pasan los filtros. */
  visibles: Set<string>;
  seleccion: string | null;
  seleccionar: (id: string | null) => void;
  rol: Rol;
  setRol: (r: Rol) => void;
  tema: Tema;
  setTema: (t: Tema) => void;
  indicadores: ReturnType<typeof calcularIndicadores> | null;
}

const Contexto = createContext<EstadoCauce | null>(null);

export function useCauce(): EstadoCauce {
  const c = useContext(Contexto);
  if (!c) throw new Error("useCauce fuera de CauceProvider");
  return c;
}

export function pasaFiltros(inm: Inmueble, nivel: NivelRiesgo | undefined, f: Filtros): boolean {
  return (
    (!f.localidad || inm.localidad === f.localidad) &&
    (!f.barrio || inm.barrio === f.barrio) &&
    (!f.id_zona || inm.id_zona === f.id_zona) &&
    (!f.tipo_amenaza || inm.tipo_amenaza === f.tipo_amenaza) &&
    (!f.nivel || nivel === f.nivel)
  );
}

const temaInicial = (): Tema => (localStorage.getItem("cauce.tema") as Tema | null) ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro");

export function CauceProvider({ children }: { children: ReactNode }) {
  const [datos, setDatos] = useState<DatosApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parametros, setParametros] = useState<ParametrosModelo>(PARAMETROS_POR_DEFECTO);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [rol, setRol] = useState<Rol>("planeacion");
  const [tema, setTemaEstado] = useState<Tema>(temaInicial);

  useEffect(() => {
    cargarDatos().then(setDatos, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
  }, [tema]);

  const setTema = useCallback((t: Tema) => {
    localStorage.setItem("cauce.tema", t);
    setTemaEstado(t);
  }, []);

  const inmueblePorId = useMemo(() => new Map((datos?.inmuebles ?? []).map((i) => [i.id_inmueble, i])), [datos]);
  const resultados = useMemo(() => (datos ? reponderar(datos.resultadosBase, datos.inmuebles, parametros) : []), [datos, parametros]);
  const resultadoPorId = useMemo(() => new Map(resultados.map((r) => [r.id_inmueble, r])), [resultados]);
  const visibles = useMemo(
    () => new Set(resultados.filter((r) => pasaFiltros(inmueblePorId.get(r.id_inmueble)!, r.nivel, filtros)).map((r) => r.id_inmueble)),
    [resultados, inmueblePorId, filtros],
  );
  const indicadores = useMemo(() => (datos ? calcularIndicadores(datos, resultados.filter((r) => visibles.has(r.id_inmueble))) : null), [datos, resultados, visibles]);

  const valor: EstadoCauce = {
    datos,
    error,
    parametros,
    setParametros,
    resultados,
    resultadoPorId,
    inmueblePorId,
    filtros,
    setFiltros,
    visibles,
    seleccion,
    seleccionar: setSeleccion,
    rol,
    setRol,
    tema,
    setTema,
    indicadores,
  };
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
