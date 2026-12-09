// Estado compartido de la app: sesión, datos, parámetros del modelo y del plan, filtros, selección, rol y tema.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PARAMETROS_POR_DEFECTO, type Inmueble, type NivelRiesgo, type ParametrosModelo, type ParametrosPlan, type ResultadoInmueble, type TipoAmenaza } from "@cauce/contrato";
import { calcularIndicadores, EFECTOS_POR_DEFECTO, generarPlan, PARAMETROS_PLAN_POR_DEFECTO, reponderar, type ResultadoPlan } from "@cauce/motor";
import { cargarDatos, MODO, puntuarCargaMock, type DatosApp, type VersionCarga } from "../api/cliente";

export interface Filtros {
  localidad: string;
  barrio: string;
  id_zona: string;
  tipo_amenaza: "" | TipoAmenaza;
  nivel: "" | NivelRiesgo;
}

export const FILTROS_VACIOS: Filtros = { localidad: "", barrio: "", id_zona: "", tipo_amenaza: "", nivel: "" };

export type Rol = "planeacion" | "publico";
export type VistaMapa = "antes" | "despues";

/** Sesión temporal de diseño: el login acepta campos vacíos. La real vendrá de POST /auth/login. */
export interface SesionLocal {
  usuario: string;
  rol: "planeacion" | "campo" | "admin_datos" | "publico";
}
export type Tema = "claro" | "oscuro";

interface EstadoCauce {
  datos: DatosApp | null;
  error: string | null;
  /** Versiones de los datos, la más reciente primero. En mock viven en la sesión del navegador. */
  historial: VersionCarga[];
  agregarVersion: (v: VersionCarga) => void;
  /** Pasa a trabajar con otra versión: el mapa, la lista y el plan se recalculan con ella. */
  usarVersion: (v: VersionCarga) => void;
  /** Solo mock: quita del historial una versión que no está vigente (en real las versiones son el rastro de auditoría). */
  descartarVersion: (id_carga: string) => void;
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
  /** Zonas con algún inmueble que pasa los filtros; null sin filtros (se ven todas). */
  zonasVisibles: Set<string> | null;
  seleccion: string | null;
  seleccionar: (id: string | null) => void;
  rol: Rol;
  setRol: (r: Rol) => void;
  tema: Tema;
  setTema: (t: Tema) => void;
  indicadores: ReturnType<typeof calcularIndicadores> | null;
  sesion: SesionLocal | null;
  iniciarSesion: (s: SesionLocal) => void;
  cerrarSesion: () => void;
  presupuesto: number;
  setPresupuesto: (cop: number) => void;
  /** Plan simulado con los parámetros actuales y el después por inmueble. */
  simulacion: ResultadoPlan | null;
  despuesPorId: Map<string, ResultadoInmueble>;
  /** Costo de atender todo lo que piden las reglas (tope del presupuesto). */
  costoTotal: number;
  vistaMapa: VistaMapa;
  setVistaMapa: (v: VistaMapa) => void;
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
  const [rol, setRol] = useState<Rol>(() => ((JSON.parse(localStorage.getItem("cauce.sesion") ?? "null") as SesionLocal | null)?.rol === "publico" ? "publico" : "planeacion"));
  const [tema, setTemaEstado] = useState<Tema>(temaInicial);
  const [sesion, setSesion] = useState<SesionLocal | null>(() => JSON.parse(localStorage.getItem("cauce.sesion") ?? "null") as SesionLocal | null);
  const [presupuesto, setPresupuesto] = useState(PARAMETROS_PLAN_POR_DEFECTO.presupuesto_cop);
  const [vistaMapa, setVistaMapa] = useState<VistaMapa>("antes");

  const iniciarSesion = useCallback((s: SesionLocal) => {
    localStorage.setItem("cauce.sesion", JSON.stringify(s));
    setSesion(s);
    setRol(s.rol === "publico" ? "publico" : "planeacion");
  }, []);
  const cerrarSesion = useCallback(() => {
    localStorage.removeItem("cauce.sesion");
    setSesion(null);
    setSeleccion(null);
  }, []);

  const [historial, setHistorial] = useState<VersionCarga[]>([]);

  useEffect(() => {
    cargarDatos().then(
      (d) => {
        setDatos(d);
        setHistorial([{ carga: d.carga, inmuebles: MODO === "mock" ? d.inmuebles : null }]);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);

  const agregarVersion = useCallback((v: VersionCarga) => setHistorial((h) => [v, ...h.filter((o) => o.carga.id_carga !== v.carga.id_carga)]), []);
  const descartarVersion = useCallback((id: string) => setHistorial((h) => h.filter((v) => v.carga.id_carga !== id)), []);
  const usarVersion = useCallback((v: VersionCarga) => {
    setSeleccion(null);
    setFiltros(FILTROS_VACIOS);
    if (v.inmuebles) {
      const inmuebles = v.inmuebles;
      setDatos((d) => (d ? { ...d, carga: v.carga, inmuebles, resultadosBase: puntuarCargaMock(inmuebles, d) } : d));
    } else {
      // En real la versión vigente la decide el servidor: se vuelven a pedir los datos.
      cargarDatos().then(setDatos, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }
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
  const zonasVisibles = useMemo(() => {
    if (Object.values(filtros).every((v) => !v)) return null;
    return new Set([...visibles].map((id) => inmueblePorId.get(id)!.id_zona));
  }, [filtros, visibles, inmueblePorId]);
  const indicadores = useMemo(() => (datos ? calcularIndicadores(datos, resultados.filter((r) => visibles.has(r.id_inmueble))) : null), [datos, resultados, visibles]);

  const ids = useMemo(() => ({ id_plan: "simulacion", id_carga: datos?.carga.id_carga ?? "", autor: sesion?.usuario || "planeacion", fecha: new Date().toISOString() }), [datos, sesion]);
  const parametrosPlan = useMemo<ParametrosPlan>(() => ({ presupuesto_cop: presupuesto, modelo: parametros, efectos: EFECTOS_POR_DEFECTO }), [presupuesto, parametros]);
  const simulacion = useMemo(() => (datos ? generarPlan(datos, parametrosPlan, ids, resultados) : null), [datos, parametrosPlan, ids, resultados]);
  const costoTotal = useMemo(
    () => (datos ? generarPlan(datos, { ...parametrosPlan, presupuesto_cop: Number.MAX_SAFE_INTEGER }, ids, resultados).plan.meta.costo_total_cop : 0),
    // El tope no depende del presupuesto elegido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datos, parametros, resultados],
  );
  const despuesPorId = useMemo(() => new Map((simulacion?.despues ?? []).map((r) => [r.id_inmueble, r])), [simulacion]);

  const valor: EstadoCauce = {
    datos,
    error,
    historial,
    agregarVersion,
    usarVersion,
    descartarVersion,
    parametros,
    setParametros,
    resultados,
    resultadoPorId,
    inmueblePorId,
    filtros,
    setFiltros,
    visibles,
    zonasVisibles,
    seleccion,
    seleccionar: setSeleccion,
    rol,
    setRol,
    tema,
    setTema,
    indicadores,
    sesion,
    iniciarSesion,
    cerrarSesion,
    presupuesto,
    setPresupuesto,
    simulacion,
    despuesPorId,
    costoTotal,
    vistaMapa,
    setVistaMapa,
  };
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
