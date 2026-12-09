// Cargar datos: subir el archivo de inmuebles, ver qué se limpió (reporte de calidad) y el historial de versiones.
// Cada carga es una versión; se puede comparar con la vigente y pasar a trabajar con ella.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Carga, Hallazgo, TipoHallazgo } from "@cauce/contrato";
import { Boton, Chip, Cifra, Esqueleto, Pasos, Segmentado, Tarjeta, ZonaArchivo, numero, type Paso } from "../ui";
import { listarCargas, MODO, subirCarga, type ModoCarga, type VersionCarga } from "../api/cliente";
import { diferenciaCargas, plantillaCsv } from "../carga/limpieza";
import { useCauce } from "../estado/cauce";
import urlEjemplo from "../../../../data/sample/inmuebles.csv?url";

const TITULO_HALLAZGO: Record<TipoHallazgo, string> = {
  fila_invalida: "Filas inválidas",
  duplicado: "Filas repetidas",
  coordenadas_invertidas: "Coordenadas invertidas",
  barrio_inconsistente: "Barrio mal escrito",
  valor_corregido: "Datos ilegibles",
  vacio_material: "Sin material",
  vacio_estado: "Sin estado estructural",
  construccion_nueva: "Construcciones nuevas",
  sin_visita_tecnica: "Sin visita técnica",
};

/** Corregido = el dato cambió o se descartó; marcado = se conserva y se señala para vigilar. */
const CORREGIDO = new Set<TipoHallazgo>(["fila_invalida", "duplicado", "coordenadas_invertidas", "barrio_inconsistente", "valor_corregido", "vacio_material", "vacio_estado"]);

const ESTADO: Record<Carga["estado"], { texto: string; color: string }> = {
  lista: { texto: "Lista", color: "var(--senal-ok, #2f9e6b)" },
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

function Reporte({ version, anterior }: { version: VersionCarga; anterior: VersionCarga | null }) {
  const { carga } = version;
  const r = carga.reporte;
  const corregidos = r.hallazgos.filter((h) => CORREGIDO.has(h.tipo)).reduce((s, h) => s + h.cantidad, 0);
  const marcados = r.hallazgos.filter((h) => !CORREGIDO.has(h.tipo)).reduce((s, h) => s + h.cantidad, 0);
  const dif = useMemo(
    () => (anterior?.inmuebles && version.inmuebles ? diferenciaCargas(anterior.carga.id_carga, anterior.inmuebles, carga.id_carga, version.inmuebles) : null),
    [anterior, version, carga.id_carga],
  );
  return (
    <div className="carga__reporte ui-aparecer" key={carga.id_carga}>
      <div className="carga__reporte-cabecera">
        <div>
          <h2>{carga.id_carga}</h2>
          <span className="carga__sub">
            {r.archivo} · {fecha(carga.fecha)} · {carga.usuario}
          </span>
        </div>
        <Chip color={ESTADO[carga.estado].color}>{ESTADO[carga.estado].texto}</Chip>
      </div>
      <div className="carga__cifras">
        <Cifra valor={numero(r.filas_leidas)} etiqueta="filas leídas" />
        <Cifra valor={numero(r.filas_validas)} etiqueta="inmuebles válidos" />
        <Cifra valor={numero(corregidos)} etiqueta="datos corregidos" color="var(--senal-aviso)" />
        <Cifra valor={numero(marcados)} etiqueta="marcas para vigilar" />
      </div>
      {dif && (
        <p className="carga__diferencia">
          Frente a {dif.desde}: {cuantos(dif.inmuebles_nuevos.length, "nuevo", "nuevos")}, {cuantos(dif.inmuebles_retirados.length, "retirado", "retirados")},{" "}
          {cuantos(dif.inmuebles_cambiados.length, "con datos distintos", "con datos distintos")} y{" "}
          {cuantos(dif.construcciones_nuevas.length, "construcción nueva", "construcciones nuevas")}.
        </p>
      )}
      {dif && anterior?.inmuebles && dif.inmuebles_retirados.length > anterior.inmuebles.length * 0.2 && (
        <p className="carga__aviso" role="alert">
          Este archivo deja fuera {numero(dif.inmuebles_retirados.length)} de {numero(anterior.inmuebles.length)} inmuebles. Si solo traía cambios, súbelo de
          nuevo como «Solo cambios» para no retirarlos.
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
      <p className="carga__nota">Nada se borra en silencio: cada inmueble corregido o marcado lo dice al final de su ficha en el mapa.</p>
    </div>
  );
}

/**
 * Lo que hizo la limpieza, paso a paso: leer, cada categoría de hallazgo con su conteo y guardar la versión.
 * La limpieza tarda milisegundos; los pasos se muestran uno tras otro para que se entienda qué pasó.
 */
function ProcesoCarga({ version, onFin }: { version: VersionCarga; onFin: () => void }) {
  const r = version.carga.reporte;
  const todos: Omit<Paso, "hecho">[] = useMemo(
    () => [
      { id: "leer", titulo: `Leyendo ${r.archivo}`, detalle: "filas leídas", cifra: r.filas_leidas },
      ...r.hallazgos.map((h) => ({
        id: h.tipo,
        titulo: TITULO_HALLAZGO[h.tipo],
        detalle: `${CORREGIDO.has(h.tipo) ? "Corregido" : "Marcado"} · ${h.accion}`,
        cifra: h.cantidad,
      })),
      { id: "guardar", titulo: `Guardando ${version.carga.id_carga}`, detalle: "inmuebles válidos", cifra: r.filas_validas },
    ],
    [r, version.carga.id_carga],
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
      <h2>Limpiando la carga</h2>
      <Pasos pasos={pasos} etiqueta="Pasos de la limpieza" />
    </div>
  );
}

export function Cargas() {
  const c = useCauce();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [subiendo, setSubiendo] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const [proceso, setProceso] = useState<VersionCarga | null>(null);
  const [modo, setModo] = useState<ModoCarga>("completo");

  // En real el historial lo da el servidor.
  useEffect(() => {
    if (MODO !== "real") return;
    listarCargas().then(
      (cargas) => [...cargas].reverse().forEach((carga) => c.agregarVersion({ carga, inmuebles: null })),
      () => undefined,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const vigente = c.datos?.carga.id_carga;
  const version = c.historial.find((v) => v.carga.id_carga === (elegida ?? vigente)) ?? c.historial[0] ?? null;
  const indice = version ? c.historial.indexOf(version) : -1;
  const anterior = indice >= 0 ? (c.historial[indice + 1] ?? null) : null;

  const enviar = async (a: File | null) => {
    if (!a) {
      setError("Elige el archivo de inmuebles.");
      document.getElementById("archivo-carga")?.focus();
      return;
    }
    if (!c.datos) return;
    setError(undefined);
    setSubiendo(true);
    try {
      const numeroCarga = Math.max(0, ...c.historial.map((v) => Number(v.carga.id_carga.replace(/\D/g, "")) || 0)) + 1;
      setProceso(await subirCarga(a, modo, c.datos.inmuebles, c.datos.zonas, c.sesion?.usuario || "usuario.prueba", numeroCarga));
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
      }
      return null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const descargarPlantilla = () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF" + plantillaCsv()], { type: "text/csv;charset=utf-8" }));
    const enlace = Object.assign(document.createElement("a"), { href: url, download: "plantilla-inmuebles.csv" });
    enlace.click();
    URL.revokeObjectURL(url);
  };

  const usarEjemplo = async () => {
    const r = await fetch(urlEjemplo);
    const f = new File([await r.blob()], "inmuebles.csv", { type: "text/csv" });
    setArchivo(f);
    void enviar(f);
  };

  return (
    <div className="carga">
      <section className="carga__columna">
        <Tarjeta className="carga__formulario">
          <h2>Nueva carga</h2>
          <p className="carga__sub">
            Un CSV con las columnas de la plantilla (las de <code>inmuebles.csv</code> del reto). No importan mayúsculas, tildes ni si viene separado por coma
            o punto y coma. Se limpia, se deja un reporte y queda como una versión nueva; la vigente no cambia hasta que decidas usarla.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enviar(archivo);
            }}
          >
            <div className="ui-campo">
              <span className="ui-campo__etiqueta">Qué trae el archivo</span>
              <Segmentado
                etiqueta="Qué trae el archivo"
                lleno
                valor={modo}
                onCambio={setModo}
                opciones={[
                  { valor: "completo", etiqueta: "Inventario completo" },
                  { valor: "cambios", etiqueta: "Solo cambios" },
                ]}
              />
              <span className="carga__sub">
                {modo === "completo"
                  ? "Todos los inmuebles: el que no venga en el archivo se considera retirado."
                  : "Solo inmuebles nuevos o corregidos: se mezclan con la versión vigente y no se retira ninguno."}
              </span>
            </div>
            <ZonaArchivo
              id="archivo-carga"
              etiqueta="Archivo de inmuebles"
              obligatorio
              aceptar={MODO === "real" ? ".csv,.xlsx" : ".csv"}
              ayuda={MODO === "real" ? "CSV o XLSX" : "CSV (con los datos de ejemplo)"}
              archivo={archivo}
              onArchivo={(f) => {
                setArchivo(f);
                setError(undefined);
              }}
              onRechazo={(f) => {
                setArchivo(null);
                setError(`«${f.name}» no es ${MODO === "real" ? "un CSV ni un XLSX" : "un CSV"}. Sube el archivo de inmuebles.`);
                document.getElementById("archivo-carga")?.focus();
              }}
              error={error}
            />
            <div className="carga__acciones">
              <Boton variante="primario" type="submit" disabled={subiendo || !!proceso}>
                {subiendo ? "Limpiando…" : "Subir y limpiar"}
              </Boton>
              {MODO === "mock" && (
                <Boton variante="fantasma" disabled={subiendo || !!proceso} onClick={() => void usarEjemplo()}>
                  Probar con el archivo del reto
                </Boton>
              )}
              <Boton variante="fantasma" onClick={descargarPlantilla}>
                Descargar plantilla
              </Boton>
            </div>
          </form>
        </Tarjeta>

        <Tarjeta className="carga__historial">
          <h2>Historial</h2>
          <p className="carga__sub">
            Cada archivo queda como una versión nueva: nada se reemplaza ni se pierde. El mapa, la lista y el plan usan la versión vigente; para volver atrás,
            elige una anterior y úsala.
            {MODO === "mock"
              ? " Con los datos de ejemplo el historial vive en esta sesión y se puede descartar lo que no esté vigente."
              : " En el servidor las versiones no se borran: son el rastro de quién subió qué y cuándo."}
          </p>
          {c.historial.length === 0 ? (
            <>
              <Esqueleto alto={52} />
              <Esqueleto alto={52} />
            </>
          ) : (
            <ul>
              {c.historial.map((v) => (
                <li key={v.carga.id_carga}>
                  <button className="carga__version" aria-current={v === version} onClick={() => setElegida(v.carga.id_carga)}>
                    <span>
                      <strong>{v.carga.id_carga}</strong>
                      {v.carga.id_carga === vigente && <span className="carga__vigente">vigente</span>}
                      <span className="carga__sub">
                        {fecha(v.carga.fecha)} · {numero(v.carga.inmuebles)} inmuebles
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
            <Reporte version={version} anterior={anterior} />
            {version.carga.id_carga !== vigente && (
              <div className="carga__usar">
                <span>El mapa, la lista y el plan siguen con {vigente}.</span>
                <span className="carga__botones">
                  {MODO === "mock" && (
                    <Boton
                      variante="fantasma"
                      onClick={() => {
                        c.descartarVersion(version.carga.id_carga);
                        setElegida(null);
                      }}
                    >
                      Descartar
                    </Boton>
                  )}
                  {version.carga.estado === "lista" && (
                    <Boton variante="primario" onClick={() => c.usarVersion(version)}>
                      Usar {version.carga.id_carga}
                    </Boton>
                  )}
                </span>
              </div>
            )}
          </>
        ) : (
          <Esqueleto alto={300} />
        )}
      </Tarjeta>
    </div>
  );
}
