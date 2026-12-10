// Estado compartido de la app: sesión, datos, parámetros del modelo y del plan, filtros, selección, rol y tema.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PARAMETROS_POR_DEFECTO, type ConjuntoDatos, type Inmueble, type NivelRiesgo, type ParametrosModelo, type ParametrosPlan, type ResultadoInmueble, type TipoAmenaza, type Usuario } from "@cauce/contrato";
import { calcularIndicadores, EFECTOS_POR_DEFECTO, generarPlan, PARAMETROS_PLAN_POR_DEFECTO, reponderar, type ResultadoPlan } from "@cauce/motor";
import { cargarPerfil } from "../api/perfil";
import { cargarPublico, type DatosPublicos } from "../api/publico";
import { activarCarga, cargarDatos, hogaresVigentesMock, MODO, puntuarMock, usarHogaresMock, vigilarSesion, type DatosApp, type VersionCarga } from "../api/cliente";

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
  rol: "planeacion" | "campo" | "admin_datos" | "superadmin" | "publico";
}
export type Tema = "claro" | "oscuro";

interface EstadoCauce {
  datos: DatosApp | null;
  /** Consulta pública con la API: agregados por zona y polígonos (sin inmuebles ni hogares). */
  publico: DatosPublicos | null;
  error: string | null;
  /** Versiones de los datos, la más reciente primero. En mock viven en la sesión del navegador. */
  historial: VersionCarga[];
  /** Versión vigente de cada conjunto (id de carga). */
  vigentes: Record<ConjuntoDatos, string>;
  agregarVersion: (v: VersionCarga) => void;
  /** Pasa a trabajar con otra versión: el mapa, la lista y el plan se recalculan con ella. */
  usarVersion: (v: VersionCarga) => Promise<void>;
  /** Con la API, una carga lista queda en uso apenas se sube: se toma como vigente y se recargan los datos. */
  tomarSubida: (v: VersionCarga) => void;
  /** Solo mock: quita del historial una versión que no está vigente (en real las versiones son el rastro de auditoría). */
  descartarVersion: (v: VersionCarga) => void;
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
  /** Intervención del plan que está abierta: el mapa se acerca a sus inmuebles, atenúa el resto y marca su zona. */
  intervencion: Intervencion | null;
  setIntervencion: (i: Intervencion | null) => void;
  rol: Rol;
  setRol: (r: Rol) => void;
  tema: Tema;
  setTema: (t: Tema) => void;
  indicadores: ReturnType<typeof calcularIndicadores> | null;
  sesion: SesionLocal | null;
  /** Perfil de quien inició sesión (nombre, correo, foto); null en la consulta pública o mientras carga. */
  perfil: Usuario | null;
  setPerfil: (u: Usuario) => void;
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

/** Una intervención del plan en el mapa: su zona y sus inmuebles. */
export interface Intervencion {
  id_zona: string;
  inmuebles: Set<string>;
}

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
  const [intervencion, setIntervencion] = useState<Intervencion | null>(null);
  const [rol, setRol] = useState<Rol>(() => ((JSON.parse(localStorage.getItem("cauce.sesion") ?? "null") as SesionLocal | null)?.rol === "publico" ? "publico" : "planeacion"));
  const [tema, setTemaEstado] = useState<Tema>(temaInicial);
  const [sesion, setSesion] = useState<SesionLocal | null>(() => JSON.parse(localStorage.getItem("cauce.sesion") ?? "null") as SesionLocal | null);
  const [presupuesto, setPresupuesto] = useState(PARAMETROS_PLAN_POR_DEFECTO.presupuesto_cop);
  const [vistaMapa, setVistaMapa] = useState<VistaMapa>("antes");

  const [perfil, setPerfil] = useState<Usuario | null>(null);
  useEffect(() => {
    if (!sesion || sesion.rol === "publico") return setPerfil(null);
    cargarPerfil(sesion.usuario, sesion.rol).then(setPerfil, () => setPerfil(null));
  }, [sesion]);

  const iniciarSesion = useCallback((s: SesionLocal) => {
    localStorage.setItem("cauce.sesion", JSON.stringify(s));
    setSesion(s);
    setRol(s.rol === "publico" ? "publico" : "planeacion");
  }, []);
  const cerrarSesion = useCallback(() => {
    localStorage.removeItem("cauce.sesion");
    localStorage.removeItem("cauce.token");
    setSesion(null);
    setSeleccion(null);
  }, []);
  // Con la API: si la sesión vence (o la API se reinicia), de vuelta al ingreso con un aviso.
  useEffect(
    () =>
      vigilarSesion(() => {
        sessionStorage.setItem("cauce.sesion-vencida", "1");
        cerrarSesion();
      }),
    [cerrarSesion],
  );

  // Consulta pública con la API: los datos de funcionario piden sesión, así que se cargan las rutas públicas (#48).
  const [publico, setPublico] = useState<DatosPublicos | null>(null);
  useEffect(() => {
    if (MODO !== "real" || sesion?.rol !== "publico") return setPublico(null);
    setError(null);
    cargarPublico().then(setPublico, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [sesion]);

  const [historial, setHistorial] = useState<VersionCarga[]>([]);
  const [vigentes, setVigentes] = useState<Record<ConjuntoDatos, string>>({ inmuebles: "", hogares: "", zonas: "", eventos: "", costos: "" });

  // Con la API los datos piden sesión: se cargan (o se vuelven a cargar) cuando alguien ingresa. Con los de ejemplo, una vez.
  const llaveDatos = MODO === "real" ? (sesion?.usuario ?? null) : "mock";
  useEffect(() => {
    if (llaveDatos === null || (MODO === "real" && sesion?.rol === "publico")) return;
    setError(null);
    // Si la API no responde (se está reiniciando o no hay red), se reintenta sola: cuando vuelve, o carga los datos o
    // responde 401 a un token que ya no conoce y la guardia de sesión lleva al ingreso. Sin esto la pantalla se quedaba
    // esperando para siempre.
    let vivo = true;
    let intento = 0;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const intentar = (): Promise<void> => cargarDatos().then(
      (d) => {
        if (!vivo) return;
        setError(null);
        setDatos(d);
        // Con la API se parte de los pesos guardados (#38): así la lista, el plan y la API dan las mismas cifras.
        if (d.parametros) setParametros(d.parametros);
        // La carga inicial es la primera versión de cada conjunto.
        const id = d.carga.id_carga;
        const mock = MODO === "mock";
        // El reporte de la carga inicial es el de inmuebles; los demás conjuntos llevan el suyo: su archivo y sus
        // registros (los archivos del reto no traen nada que corregir en esos conjuntos).
        const ARCHIVO: Record<ConjuntoDatos, string> = {
          inmuebles: d.carga.reporte.archivo,
          hogares: "hogares.csv",
          zonas: "zonas_amenaza.geojson",
          eventos: "eventos_historicos.csv",
          costos: "costos_referencia.csv",
        };
        const version = <C extends ConjuntoDatos>(conjunto: C, datosConjunto: unknown, registros: number) =>
          ({
            conjunto,
            carga: {
              ...d.carga,
              conjunto,
              registros,
              reporte:
                conjunto === "inmuebles"
                  ? d.carga.reporte
                  : { archivo: ARCHIVO[conjunto], filas_leidas: registros, filas_validas: registros, hallazgos: [] },
            },
            datos: mock ? datosConjunto : null,
          }) as VersionCarga;
        // Con la API, cada conjunto tiene sus propias cargas: el historial y la vigente salen de ahí (la vigente es la
        // última lista de su conjunto).
        if (d.cargas) {
          const listas = d.cargas.filter((c) => c.estado === "lista");
          setHistorial([...listas].reverse().map((c) => ({ conjunto: c.conjunto, carga: c, datos: null }) as VersionCarga));
          const vigente = (conjunto: ConjuntoDatos) => listas.filter((c) => c.conjunto === conjunto).at(-1)?.id_carga ?? "";
          setVigentes({ inmuebles: vigente("inmuebles"), hogares: vigente("hogares"), zonas: vigente("zonas"), eventos: vigente("eventos"), costos: vigente("costos") });
          return;
        }
        const hogares = hogaresVigentesMock();
        setHistorial([
          version("inmuebles", d.inmuebles, d.inmuebles.length),
          version("hogares", hogares, hogares.length),
          version("zonas", d.zonas, d.zonas.features.length),
          version("eventos", d.eventos, d.eventos.length),
          version("costos", d.costos, d.costos.length),
        ]);
        setVigentes({ inmuebles: id, hogares: id, zonas: id, eventos: id, costos: id });
      },
      (e: unknown) => {
        if (!vivo) return;
        const texto = e instanceof Error ? e.message : String(e);
        // Sin respuesta de la API (red caída) o un 5xx del proxy o del servidor: se reintenta. Otro error se muestra.
        const sinServidor = MODO === "real" && (e instanceof TypeError || /^5\d\d /.test(texto));
        if (!sinServidor) return setError(texto);
        setError("no hay conexión con el servidor. Se vuelve a intentar sola en unos segundos.");
        espera = setTimeout(() => void intentar(), Math.min(10_000, 2_000 * ++intento));
      },
    );
    void intentar();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llaveDatos]);

  const mismaVersion = (a: VersionCarga, b: VersionCarga) => a.conjunto === b.conjunto && a.carga.id_carga === b.carga.id_carga;
  const agregarVersion = useCallback((v: VersionCarga) => setHistorial((h) => [v, ...h.filter((o) => !mismaVersion(o, v))]), []);
  const descartarVersion = useCallback((v: VersionCarga) => setHistorial((h) => h.filter((o) => !mismaVersion(o, v))), []);
  // Con la API la versión vigente la decide el servidor: se marca y se vuelven a pedir los datos.
  const tomarSubida = useCallback((v: VersionCarga) => {
    setSeleccion(null);
    setFiltros(FILTROS_VACIOS);
    setVigentes((x) => ({ ...x, [v.conjunto]: v.carga.id_carga }));
    cargarDatos().then(setDatos, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  const usarVersion = useCallback(async (v: VersionCarga) => {
    if (v.datos === null) {
      // Primero la API; si no puede, la versión vigente no cambia (ni la etiqueta ni los datos).
      await activarCarga(v.carga.id_carga);
      tomarSubida(v);
      return;
    }
    setSeleccion(null);
    setFiltros(FILTROS_VACIOS);
    setVigentes((x) => ({ ...x, [v.conjunto]: v.carga.id_carga }));
    // Mock: el navegador hace de servidor y vuelve a puntuar con los datos de la versión.
    setDatos((d) => {
      if (!d) return d;
      switch (v.conjunto) {
        case "inmuebles": {
          const n = { ...d, carga: v.carga, inmuebles: v.datos! };
          return { ...n, resultadosBase: puntuarMock(n) };
        }
        case "hogares":
          usarHogaresMock(v.datos!);
          return { ...d, resultadosBase: puntuarMock(d) };
        case "zonas": {
          const n = { ...d, zonas: v.datos! };
          return { ...n, resultadosBase: puntuarMock(n) };
        }
        case "eventos": {
          const n = { ...d, eventos: v.datos! };
          return { ...n, resultadosBase: puntuarMock(n) };
        }
        case "costos":
          // El plan toma los costos de aquí (costosDesde en el motor).
          return { ...d, costos: v.datos! };
      }
    });
  }, [tomarSubida]);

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
    publico,
    error,
    historial,
    vigentes,
    agregarVersion,
    tomarSubida,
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
    intervencion,
    setIntervencion,
    rol,
    setRol,
    tema,
    setTema,
    indicadores,
    sesion,
    perfil,
    setPerfil,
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
