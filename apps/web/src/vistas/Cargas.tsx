// Cargar datos: para cada conjunto (inmuebles, hogares, zonas, eventos, costos) subir el archivo, ver qué se limpió
// (reporte de calidad) y llevar el historial de versiones. Cada carga es una versión; se compara con la anterior y se
// puede pasar a trabajar con ella.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Carga, ConjuntoDatos, Hallazgo, TipoHallazgo } from "@cauce/contrato";
import { Aviso, Boton, Chip, Cifra, descargarArchivo, Esqueleto, IconoCosto, IconoEvento, IconoHogar, IconoInmueble, IconoZona, Pasos, Segmentado, Tarjeta, ZonaArchivo, numero, type Paso } from "../ui";
import { hogaresVigentesMock, inmueblesVigentesMock, listarCargas, MODO, registrosDe, subirCarga, type DatosConjunto, type ModoCarga, type VersionCarga } from "../api/cliente";
import { diferenciaCargas, plantillaCsv } from "../carga/limpieza";
import {
  CLAVE,
  COLUMNAS_COSTOS,
  COLUMNAS_EVENTOS,
  COLUMNAS_HOGARES,
  diferenciaPor,
  EJEMPLO_COSTO,
  EJEMPLO_EVENTO,
  EJEMPLO_HOGAR,
  plantillaDe,
  plantillaZonas,
  retiraDemasiado,
} from "../carga/conjuntos";
import { useCauce } from "../estado/cauce";
import urlInmuebles from "../../../../data/sample/inmuebles.csv?url";
import urlHogares from "../../../../data/sample/hogares.csv?url";
import urlZonas from "../../../../data/sample/zonas_amenaza.geojson?url";
import urlEventos from "../../../../data/sample/eventos_historicos.csv?url";
import urlCostos from "../../../../data/sample/costos_referencia.csv?url";

interface Conjunto {
  etiqueta: string;
  /** Qué es un registro, en singular y plural. */
  uno: string;
  varios: string;
  archivo: string;
  aceptar: { mock: string; real: string };
  descripcion: string;
  completo: string;
  cambios: string;
  ejemplo: string;
  plantilla: () => { texto: string; nombre: string; tipo: string };
  aviso?: string;
}

const csv = (texto: string, nombre: string) => ({ texto: "﻿" + texto, nombre, tipo: "text/csv;charset=utf-8" });

const CONJUNTOS: Record<ConjuntoDatos, Conjunto> = {
  inmuebles: {
    etiqueta: "Inmuebles",
    uno: "inmueble",
    varios: "inmuebles",
    archivo: "inmuebles.csv",
    aceptar: { mock: ".csv", real: ".csv,.xlsx" },
    descripcion: "Cada predio en zona de amenaza: ubicación, material, estado, ocupación y personas.",
    completo: "Todos los inmuebles: el que no venga en el archivo se considera retirado.",
    cambios: "Solo inmuebles nuevos o corregidos: se mezclan con la versión vigente y no se retira ninguno.",
    ejemplo: urlInmuebles,
    plantilla: () => csv(plantillaCsv(), "plantilla-inmuebles.csv"),
  },
  hogares: {
    etiqueta: "Hogares",
    uno: "hogar",
    varios: "hogares",
    archivo: "hogares.csv",
    aceptar: { mock: ".csv", real: ".csv,.xlsx" },
    descripcion: "Quién vive en cada inmueble: SISBÉN, tenencia, dependientes, canal de contacto y consentimiento.",
    completo: "Todos los hogares: el que no venga en el archivo se considera retirado.",
    cambios: "Solo hogares nuevos o corregidos: se mezclan con la versión vigente.",
    ejemplo: urlHogares,
    plantilla: () => csv(plantillaDe(COLUMNAS_HOGARES, EJEMPLO_HOGAR), "plantilla-hogares.csv"),
    aviso: "Datos personales (Ley 1581): solo los ven planeación y el administrador de datos. Los teléfonos completos se guardan enmascarados y sin consentimiento claro no se notifica.",
  },
  zonas: {
    etiqueta: "Zonas",
    uno: "elemento",
    varios: "elementos",
    archivo: "zonas_amenaza.geojson",
    aceptar: { mock: ".geojson,.json", real: ".geojson,.json" },
    descripcion: "Polígonos de amenaza alta y media por zona y los cauces, en GeoJSON (WGS84), como los del POT o un estudio de riesgo.",
    completo: "Todas las zonas: la que no venga se retira. Sus inmuebles quedarían sin zona.",
    cambios: "Solo zonas nuevas o redibujadas: se mezclan con las vigentes.",
    ejemplo: urlZonas,
    plantilla: () => ({ texto: plantillaZonas(), nombre: "plantilla-zonas.geojson", tipo: "application/geo+json" }),
  },
  eventos: {
    etiqueta: "Eventos",
    uno: "evento",
    varios: "eventos",
    archivo: "eventos_historicos.csv",
    aceptar: { mock: ".csv", real: ".csv,.xlsx" },
    descripcion: "Emergencias atendidas por zona: fecha, lluvia del día y afectación. Suben la amenaza de las zonas con historial.",
    completo: "Todo el historial: el evento que no venga se retira.",
    cambios: "Solo eventos nuevos o corregidos: se suman al historial vigente.",
    ejemplo: urlEventos,
    plantilla: () => csv(plantillaDe(COLUMNAS_EVENTOS, EJEMPLO_EVENTO), "plantilla-eventos.csv"),
  },
  costos: {
    etiqueta: "Costos",
    uno: "costo",
    varios: "costos",
    archivo: "costos_referencia.csv",
    aceptar: { mock: ".csv", real: ".csv,.xlsx" },
    descripcion: "Costo de referencia de cada intervención (reubicación, mejoramiento, muro, canalización…). El plan se presupuesta con la versión vigente.",
    completo: "Toda la tabla: la intervención que no venga vuelve al valor por defecto del plan.",
    cambios: "Solo los costos que cambian: el resto queda como está.",
    ejemplo: urlCostos,
    plantilla: () => csv(plantillaDe(COLUMNAS_COSTOS, EJEMPLO_COSTO), "plantilla-costos.csv"),
  },
};
const ORDEN: ConjuntoDatos[] = ["inmuebles", "hogares", "zonas", "eventos", "costos"];
const ICONO: Record<ConjuntoDatos, () => ReactNode> = { inmuebles: IconoInmueble, hogares: IconoHogar, zonas: IconoZona, eventos: IconoEvento, costos: IconoCosto };

const TITULO_HALLAZGO: Record<TipoHallazgo, string> = {
  fila_invalida: "Filas inválidas",
  duplicado: "Filas repetidas",
  coordenadas_invertidas: "Coordenadas invertidas",
  barrio_inconsistente: "Barrio mal escrito",
  valor_corregido: "Datos ilegibles",
  dato_sensible: "Datos personales enmascarados",
  vacio_material: "Sin material",
  vacio_estado: "Sin estado estructural",
  construccion_nueva: "Construcciones nuevas",
  sin_visita_tecnica: "Sin visita técnica",
  columna_ausente: "Columnas que no vinieron",
  columna_repetida: "Columnas repetidas",
  retiro_excesivo: "Registros que se retirarían",
};

/** Corregido = el dato cambió o se descartó; marcado = se conserva y se señala para vigilar. */
const CORREGIDO = new Set<TipoHallazgo>([
  "fila_invalida",
  "duplicado",
  "coordenadas_invertidas",
  "barrio_inconsistente",
  "valor_corregido",
  "dato_sensible",
  "vacio_material",
  "vacio_estado",
]);

const ESTADO: Record<Carga["estado"], { texto: string; color: string }> = {
  lista: { texto: "Lista", color: "var(--senal-ok)" },
  procesando: { texto: "Procesando", color: "var(--apagado)" },
  con_errores: { texto: "Con errores", color: "var(--senal-alerta)" },
};

/** "1 nuevo", "3 nuevos": número con su palabra en singular o plural. */
const cuantos = (n: number, uno: string, varios: string) => (
  <>
    <strong>{numero(n)}</strong> {n === 1 ? uno : varios}
  </>
);

const fecha = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

function FilaHallazgo({ h }: { h: Hallazgo }) {
  const [abierto, setAbierto] = useState(false);
  const muestra = abierto ? h.ids : h.ids.slice(0, 6);
  return (
    <li className="carga__hallazgo">
      <span className="carga__hallazgo-cantidad">{numero(h.cantidad)}</span>
      <div className="carga__hallazgo-cuerpo">
        <div className="carga__hallazgo-cabecera">
          <span>
            <strong>{TITULO_HALLAZGO[h.tipo]}</strong>
            <span className="carga__hallazgo-accion">{h.accion}</span>
          </span>
          <Chip color={CORREGIDO.has(h.tipo) ? "var(--senal-aviso)" : "var(--apagado)"}>{CORREGIDO.has(h.tipo) ? "Corregido" : "Marcado"}</Chip>
        </div>
        {h.ids.length > 0 && (
          <div className="carga__ids">
            {muestra.map((id) => (
              <code key={id}>{id}</code>
            ))}
            {h.ids.length > 6 && (
              <button className="carga__mas" onClick={() => setAbierto(!abierto)}>
                {abierto ? "Ver menos" : `y ${numero(h.ids.length - 6)} más`}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** Nuevos, retirados y cambiados entre dos versiones del mismo conjunto (null si no hay datos para comparar). */
function comparar(anterior: VersionCarga, version: VersionCarga) {
  if (anterior.datos === null || version.datos === null || anterior.conjunto !== version.conjunto) return null;
  const lista = <T,>(v: VersionCarga) => (v.conjunto === "zonas" ? v.datos!.features : v.datos!) as T[];
  const clave = CLAVE[version.conjunto] as (x: unknown) => string;
  return { ...diferenciaPor(lista(anterior), lista(version), clave), antes: registrosDe(anterior) };
}

function Reporte({ version, anterior }: { version: VersionCarga; anterior: VersionCarga | null }) {
  const { carga } = version;
  const r = carga.reporte;
  const conf = CONJUNTOS[version.conjunto];
  const corregidos = r.hallazgos.filter((h) => CORREGIDO.has(h.tipo)).reduce((s, h) => s + h.cantidad, 0);
  // Los registros que una carga bloqueada retiraría no son marcas de esta versión: no se cuentan.
  const marcados = r.hallazgos.filter((h) => !CORREGIDO.has(h.tipo) && h.tipo !== "retiro_excesivo").reduce((s, h) => s + h.cantidad, 0);
  const dif = useMemo(() => (anterior ? comparar(anterior, version) : null), [anterior, version]);
  const nuevasConstrucciones = useMemo(
    () =>
      anterior?.conjunto === "inmuebles" && version.conjunto === "inmuebles" && anterior.datos && version.datos
        ? diferenciaCargas(anterior.carga.id_carga, anterior.datos, carga.id_carga, version.datos).construcciones_nuevas.length
        : null,
    [anterior, version, carga.id_carga],
  );
  return (
    <div className="carga__reporte ui-aparecer" key={`${version.conjunto}-${carga.id_carga}`}>
      <div className="carga__reporte-cabecera">
        <div>
          <h2>
            {carga.id_carga} · {conf.etiqueta.toLowerCase()}
          </h2>
          <span className="carga__sub">
            {r.archivo} · {fecha(carga.fecha)} · {carga.usuario}
          </span>
        </div>
        <Chip color={ESTADO[carga.estado].color}>{ESTADO[carga.estado].texto}</Chip>
      </div>
      <div className="carga__cifras">
        <Cifra valor={numero(r.filas_leidas)} etiqueta={version.conjunto === "zonas" ? "elementos leídos" : "filas leídas"} />
        <Cifra valor={numero(r.filas_validas)} etiqueta={`${conf.varios} válidos`} />
        <Cifra valor={numero(corregidos)} etiqueta="datos corregidos" color="var(--senal-aviso)" />
        <Cifra valor={numero(marcados)} etiqueta="marcas para vigilar" />
      </div>
      {dif && anterior && (
        <p className="carga__diferencia">
          Frente a {anterior.carga.id_carga}: {cuantos(dif.nuevos, "nuevo", "nuevos")}, {cuantos(dif.retirados, "retirado", "retirados")},{" "}
          {cuantos(dif.cambiados, "con datos distintos", "con datos distintos")}
          {nuevasConstrucciones !== null && <> y {cuantos(nuevasConstrucciones, "construcción nueva", "construcciones nuevas")}</>}.
        </p>
      )}
      {dif && retiraDemasiado(dif.retirados, dif.antes) && (
        <p className="carga__aviso" role="alert">
          Este archivo deja fuera {numero(dif.retirados)} de {numero(dif.antes)} {conf.varios}. Si solo traía cambios, súbelo de nuevo como «Solo cambios» para
          no retirarlos.
        </p>
      )}
      <h3 className="carga__titulo">Qué se hizo con los datos</h3>
      {r.hallazgos.length ? (
        <ul className="carga__hallazgos">
          {r.hallazgos.map((h) => (
            <FilaHallazgo key={h.tipo} h={h} />
          ))}
        </ul>
      ) : (
        <p className="carga__sub">El archivo no tuvo nada que corregir ni marcar.</p>
      )}
      {version.conjunto === "inmuebles" && (
        <p className="carga__nota">Nada se borra en silencio: cada inmueble corregido o marcado lo dice al final de su ficha en el mapa.</p>
      )}
    </div>
  );
}

/**
 * Lo que hizo la limpieza, paso a paso: leer, cada categoría de hallazgo con su conteo y guardar la versión.
 * La limpieza tarda milisegundos; los pasos se muestran uno tras otro para que se entienda qué pasó.
 */
function ProcesoCarga({ version, onFin }: { version: VersionCarga; onFin: () => void }) {
  const r = version.carga.reporte;
  const conf = CONJUNTOS[version.conjunto];
  const todos: Omit<Paso, "hecho">[] = useMemo(
    () => [
      { id: "leer", titulo: `Leyendo ${r.archivo}`, detalle: version.conjunto === "zonas" ? "elementos leídos" : "filas leídas", cifra: r.filas_leidas },
      ...r.hallazgos.map((h) => ({
        id: h.tipo,
        titulo: TITULO_HALLAZGO[h.tipo],
        detalle: `${CORREGIDO.has(h.tipo) ? "Corregido" : "Marcado"} · ${h.accion}`,
        cifra: h.cantidad,
      })),
      { id: "guardar", titulo: `Guardando ${version.carga.id_carga}`, detalle: `${conf.varios} válidos`, cifra: r.filas_validas },
    ],
    [r, version.carga.id_carga, version.conjunto, conf.varios],
  );
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [hechos, setHechos] = useState(quieto ? todos.length : 0);
  useEffect(() => {
    if (hechos >= todos.length) {
      const t = setTimeout(onFin, quieto ? 0 : 700);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setHechos((n) => n + 1), 420);
    return () => clearTimeout(t);
  }, [hechos, todos.length, onFin, quieto]);
  // Se ven los pasos terminados y el que está en curso.
  const pasos = todos.slice(0, Math.min(todos.length, hechos + 1)).map((paso, i) => ({ ...paso, hecho: i < hechos }));
  return (
    <div className="carga__reporte">
      <h2>Limpiando {conf.etiqueta.toLowerCase()}</h2>
      <Pasos pasos={pasos} etiqueta="Pasos de la limpieza" />
    </div>
  );
}

export function Cargas() {
  const c = useCauce();
  const [conjunto, setConjunto] = useState<ConjuntoDatos>("inmuebles");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [subiendo, setSubiendo] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  // Error al usar una versión anterior (con la API, mientras no exista POST /cargas/:id/usar).
  const [errorUsar, setErrorUsar] = useState<string | undefined>();
  const [proceso, setProceso] = useState<VersionCarga | null>(null);
  const [modo, setModo] = useState<ModoCarga>("completo");
  const conf = CONJUNTOS[conjunto];
  const aceptar = MODO === "real" ? conf.aceptar.real : conf.aceptar.mock;

  // En real el historial lo da el servidor.
  useEffect(() => {
    if (MODO !== "real") return;
    listarCargas().then(
      (cargas) => [...cargas].reverse().forEach((carga) => c.agregarVersion({ conjunto: carga.conjunto ?? "inmuebles", carga, datos: null } as VersionCarga)),
      () => undefined,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cambiarConjunto = (x: ConjuntoDatos) => {
    setConjunto(x);
    setElegida(null);
    setArchivo(null);
    setError(undefined);
  };

  const historial = c.historial.filter((v) => v.conjunto === conjunto);
  const vigente = c.vigentes[conjunto];
  const version = historial.find((v) => v.carga.id_carga === (elegida ?? vigente)) ?? historial[0] ?? null;
  const indice = version ? historial.indexOf(version) : -1;
  const anterior = indice >= 0 ? (historial[indice + 1] ?? null) : null;

  const enviar = async (a: File | null) => {
    if (!a) {
      setError(`Elige el archivo de ${conf.varios}.`);
      document.getElementById("archivo-carga")?.focus();
      return;
    }
    if (!c.datos) return;
    setError(undefined);
    setSubiendo(true);
    try {
      const numeroCarga = Math.max(0, ...c.historial.map((v) => Number(v.carga.id_carga.replace(/\D/g, "")) || 0)) + 1;
      const vigentes: DatosConjunto = {
        // Mock: el navegador hace de servidor y limpia contra los inmuebles completos que guarda aparte.
        inmuebles: inmueblesVigentesMock(),
        hogares: hogaresVigentesMock(),
        zonas: c.datos.zonas,
        eventos: c.datos.eventos,
        costos: c.datos.costos,
      };
      setProceso(await subirCarga(conjunto, a, modo, vigentes, c.sesion?.usuario || "usuario.prueba", numeroCarga));
      setArchivo(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      document.getElementById("archivo-carga")?.focus();
    } finally {
      setSubiendo(false);
    }
  };

  const terminarProceso = useCallback(() => {
    setProceso((p) => {
      if (p) {
        c.agregarVersion(p);
        setElegida(p.carga.id_carga);
        // Con la API, una carga lista ya está en uso: la vigente pasa a ser esta.
        if (MODO === "real" && p.carga.estado === "lista") c.tomarSubida(p);
      }
      return null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const descargarPlantilla = () => {
    const { texto, nombre, tipo } = conf.plantilla();
    descargarArchivo(texto, nombre, tipo);
  };

  const usarEjemplo = async () => {
    const r = await fetch(conf.ejemplo);
    const f = new File([await r.blob()], conf.archivo, { type: conjunto === "zonas" ? "application/geo+json" : "text/csv" });
    setArchivo(f);
    void enviar(f);
  };

  // Columnas que espera la plantilla (la primera fila del CSV); las zonas son GeoJSON y no tienen columnas.
  const columnas = useMemo(
    () =>
      conjunto === "zonas"
        ? []
        : conf
            .plantilla()
            .texto.replace(/^﻿/, "")
            .split(/\r?\n/)[0]!
            .split(/[,;]/),
    [conjunto, conf],
  );
  const vigenteDe = (x: ConjuntoDatos) => c.historial.find((v) => v.conjunto === x && v.carga.id_carga === c.vigentes[x]) ?? null;
  const actual = vigenteDe(conjunto);
  const registrosVigentes = actual ? (actual.carga.registros ?? registrosDe(actual)) : null;

  return (
    <div className="carga">
      {/* Los cinco conjuntos, cada uno con su versión vigente: se ve de un vistazo qué hay cargado. */}
      <div className="carga__conjuntos" role="tablist" aria-label="Qué datos cargas" data-guia="carga-conjuntos">
        {ORDEN.map((x) => {
          const v = vigenteDe(x);
          return (
            <button key={x} type="button" role="tab" aria-selected={x === conjunto} className="carga__conjunto" onClick={() => cambiarConjunto(x)}>
              <span className="carga__conjunto-cab">
                <span className="carga__conjunto-icono" aria-hidden>
                  {ICONO[x]()}
                </span>
                <strong>{CONJUNTOS[x].etiqueta}</strong>
              </span>
              <span>{v ? `${numero(v.carga.registros ?? registrosDe(v))} ${CONJUNTOS[x].varios}` : "Sin datos"}</span>
              <span className="carga__conjunto-version">{v ? `${v.carga.id_carga} · vigente` : "—"}</span>
            </button>
          );
        })}
      </div>
      <section className="carga__columna">
        <Tarjeta className="carga__formulario">
          <h2>Nueva carga de {conf.varios}</h2>
          <p className="carga__sub">{conf.descripcion}</p>
          {conf.aviso && (
            <p className="carga__aviso" role="note">
              {conf.aviso}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enviar(archivo);
            }}
          >
            <div className="carga__paso" data-guia="carga-plantilla">
              <h3>
                <span aria-hidden>1</span> Prepara el archivo
              </h3>
              <p className="carga__sub">
                {conjunto === "zonas"
                  ? "GeoJSON en WGS84 con los polígonos de amenaza alta y media y los cauces. Las propiedades se reconocen sin importar mayúsculas ni tildes."
                  : "Usa la plantilla: no importan mayúsculas, tildes ni si va separada por coma o punto y coma."}
              </p>
              {columnas.length > 0 && (
                <details className="carga__columnas">
                  <summary>Ver las {columnas.length} columnas que espera</summary>
                  <div>
                    {columnas.map((col) => (
                      <code key={col}>{col}</code>
                    ))}
                  </div>
                </details>
              )}
              <div className="carga__acciones">
                <Boton variante="secundario" tamano="s" onClick={descargarPlantilla}>
                  Descargar plantilla
                </Boton>
                {MODO === "mock" && (
                  <Boton variante="fantasma" tamano="s" disabled={subiendo || !!proceso} onClick={() => void usarEjemplo()}>
                    Probar con el archivo del reto
                  </Boton>
                )}
              </div>
            </div>

            <div className="carga__paso" data-guia="carga-modo">
              <h3>
                <span aria-hidden>2</span> Qué trae el archivo
              </h3>
              <Segmentado
                etiqueta="Qué trae el archivo"
                lleno
                valor={modo}
                onCambio={setModo}
                opciones={[
                  { valor: "completo", etiqueta: "Todo el conjunto" },
                  { valor: "cambios", etiqueta: "Solo cambios" },
                ]}
              />
              <p className="carga__sub">
                {modo === "completo" ? conf.completo : conf.cambios}
                {modo === "completo" && registrosVigentes !== null && registrosVigentes > 10 && (
                  <>
                    {" "}
                    Hoy hay {numero(registrosVigentes)}: si subes {numero(registrosVigentes - 10)}, los 10 que falten quedan retirados.
                  </>
                )}
              </p>
            </div>

            <div className="carga__paso" data-guia="carga-subir">
              <h3>
                <span aria-hidden>3</span> Súbelo
              </h3>
              <ZonaArchivo
                id="archivo-carga"
                etiqueta={`Archivo de ${conf.varios}`}
                obligatorio
                aceptar={aceptar}
                ayuda={`${aceptar.replaceAll(".", "").toUpperCase().replace(",", " o ")} · queda como versión nueva; la vigente no cambia hasta que la uses`}
                archivo={archivo}
                onArchivo={(f) => {
                  setArchivo(f);
                  setError(undefined);
                }}
                onRechazo={(f) => {
                  setArchivo(null);
                  setError(`«${f.name}» no es ${aceptar.replaceAll(".", "").toUpperCase().replace(",", " ni ")}. Sube el archivo de ${conf.varios}.`);
                  document.getElementById("archivo-carga")?.focus();
                }}
                error={error}
              />
              <div className="carga__acciones">
                <Boton variante="primario" type="submit" disabled={subiendo || !!proceso}>
                  {subiendo ? "Limpiando…" : "Subir y limpiar"}
                </Boton>
              </div>
            </div>
          </form>
        </Tarjeta>

        <Tarjeta className="carga__historial">
          <h2>Versiones de {conf.varios}</h2>
          <p className="carga__sub">Nada se reemplaza ni se pierde: el mapa, la lista y el plan usan la vigente. Para volver atrás, elige una anterior y úsala.</p>
          {historial.length === 0 ? (
            <>
              <Esqueleto alto={52} />
              <Esqueleto alto={52} />
            </>
          ) : (
            <ul>
              {historial.map((v) => (
                <li key={v.carga.id_carga}>
                  <button className="carga__version" aria-current={v === version} onClick={() => setElegida(v.carga.id_carga)}>
                    <span>
                      <strong>{v.carga.id_carga}</strong>
                      {v.carga.id_carga === vigente && <span className="carga__vigente">vigente</span>}
                      <span className="carga__sub">
                        {fecha(v.carga.fecha)} · {numero(v.carga.registros ?? registrosDe(v))} {conf.varios}
                      </span>
                    </span>
                    <Chip color={ESTADO[v.carga.estado].color}>{ESTADO[v.carga.estado].texto}</Chip>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </section>

      <div className="carga__lado" data-guia="carga-reporte">
        <Tarjeta className="carga__detalle">
          {proceso ? (
            <ProcesoCarga version={proceso} onFin={terminarProceso} />
          ) : subiendo ? (
            <div aria-busy className="carga__reporte">
              <Esqueleto alto={28} ancho="40%" />
              <Esqueleto alto={70} />
              <Esqueleto alto={48} />
              <Esqueleto alto={48} />
              <Esqueleto alto={48} />
            </div>
          ) : version ? (
            <>
              {/* Lo que hay que decidir va primero: usar esta versión o descartarla. */}
              {version.carga.id_carga !== vigente && (
                <div className="carga__usar">
                  <span>
                    <strong>{version.carga.id_carga} todavía no se usa.</strong> {conjunto === "costos" ? "El plan sigue" : "El mapa, la lista y el plan siguen"} con {vigente}.
                  </span>
                  <span className="carga__botones">
                    {MODO === "mock" && (
                      <Boton
                        variante="fantasma"
                        onClick={() => {
                          c.descartarVersion(version);
                          setElegida(null);
                        }}
                      >
                        Descartar
                      </Boton>
                    )}
                    {version.carga.estado === "lista" && (
                      <Boton
                        variante="primario"
                        onClick={() => {
                          setErrorUsar(undefined);
                          c.usarVersion(version).catch((e: unknown) => setErrorUsar(e instanceof Error ? e.message : String(e)));
                        }}
                      >
                        Usar {version.carga.id_carga}
                      </Boton>
                    )}
                  </span>
                </div>
              )}
              {errorUsar && version.carga.id_carga !== vigente && <Aviso tipo="error">{errorUsar}</Aviso>}
              <Reporte version={version} anterior={anterior} />
            </>
          ) : (
            <Esqueleto alto={300} />
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
