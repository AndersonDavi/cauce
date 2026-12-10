// Visitas de campo, pensada para el celular (bonus del reto: "registro de visitas de campo desde el celular").
// El funcionario de campo ve qué inmuebles visitar primero (por riesgo, con los nunca visitados y las construcciones
// nuevas marcados), llega con "Cómo llegar" y registra lo que vio. Planeación consulta las visitas registradas.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Inmueble, ResultadoInmueble, Visita } from "@cauce/contrato";
import { Aviso, AreaTexto, Boton, BotonEnlace, Chip, ChipNivel, Cifra, COLOR_NIVEL, EstadoVacio, Esqueleto, IconoVisitas, Segmentado, Selector, Tarjeta, fechaLarga, numero } from "../ui";
import { useCauce } from "../estado/cauce";
import { comoLlegar, enviarPendientes, listarVisitas, MAXIMO_OBSERVACIONES, registrarVisita, visitasPendientes, type VisitaPendiente } from "../api/visitas";
import "./visitas.css";

type Pestana = "por_visitar" | "registradas";
type Estado = "Bueno" | "Regular" | "Malo" | "sin_revisar";

const PAGINA = 20;

const ESTADOS = [
  { valor: "Bueno", etiqueta: "Bueno" },
  { valor: "Regular", etiqueta: "Regular" },
  { valor: "Malo", etiqueta: "Malo" },
  { valor: "sin_revisar", etiqueta: "No se pudo revisar" },
];

/** Por qué visitar este inmueble, en el orden en que importa en terreno. */
function motivos(inm: Inmueble): string[] {
  const m: string[] = [];
  if (inm.marcas.includes("construccion_nueva")) m.push("Construcción nueva");
  if (inm.marcas.includes("sin_visita_tecnica") || !inm.fecha_ultima_visita) m.push("Nunca visitado");
  return m;
}

export function Visitas() {
  const c = useCauce();
  const esCampo = c.sesion?.rol === "campo";
  const funcionario = c.perfil?.nombre ?? (c.sesion?.usuario || "Funcionario de campo");
  const [pestana, setPestana] = useState<Pestana>(esCampo ? "por_visitar" : "registradas");
  const [visitas, setVisitas] = useState<Visita[] | null>(null);
  const [pendientes, setPendientes] = useState<VisitaPendiente[]>(() => visitasPendientes());
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "info" | "error"; texto: string } | null>(null);
  const [visitando, setVisitando] = useState<string | null>(null);
  const [zona, setZona] = useState("");
  const [soloNunca, setSoloNunca] = useState(false);
  const [mostrar, setMostrar] = useState(PAGINA);

  const cargar = useCallback(async () => {
    try {
      // El funcionario de campo ve las suyas; planeación, todas.
      setVisitas(await listarVisitas(esCampo ? funcionario : undefined));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setVisitas([]);
    }
  }, [esCampo, funcionario]);

  // Al abrir la pantalla y cuando vuelve la señal: primero se envía lo que quedó en el celular.
  const sincronizar = useCallback(async () => {
    if (visitasPendientes().length && navigator.onLine) {
      const r = await enviarPendientes();
      setPendientes(visitasPendientes());
      if (r.enviadas) setAviso({ tipo: "ok", texto: r.enviadas === 1 ? "Volvió la conexión: se envió la visita guardada en el celular." : `Volvió la conexión: se enviaron ${numero(r.enviadas)} visitas guardadas en el celular.` });
      if (r.rechazadas.length) setAviso({ tipo: "error", texto: `${r.rechazadas.length} visita${r.rechazadas.length === 1 ? "" : "s"} guardada${r.rechazadas.length === 1 ? "" : "s"} sin conexión no se pudo enviar: ${r.rechazadas[0]!.error}` });
    }
    await cargar();
  }, [cargar]);

  useEffect(() => {
    void sincronizar();
    const alVolver = () => void sincronizar();
    addEventListener("online", alVolver);
    return () => removeEventListener("online", alVolver);
  }, [sincronizar]);

  // Inmuebles por visitar: los que tienen medida en el plan o están marcados, por riesgo (posición en la priorización).
  const zonas = useMemo(() => (c.datos?.zonas.features ?? []).filter((f) => f.properties.elemento === "zona" && f.properties.nivel_amenaza === "media"), [c.datos]);
  const nombreZona = useMemo(() => new Map(zonas.map((f) => [f.properties.id_zona, f.properties.nombre_zona])), [zonas]);
  const visitadoHoy = useMemo(() => {
    const hoy = new Date().toDateString();
    const ids = new Set<string>();
    for (const v of [...(visitas ?? []), ...pendientes]) if (new Date(v.fecha).toDateString() === hoy) ids.add(v.id_inmueble);
    return ids;
  }, [visitas, pendientes]);
  const porVisitar = useMemo(() => {
    const lista: { inm: Inmueble; r: ResultadoInmueble }[] = [];
    for (const r of c.resultados) {
      const inm = c.inmueblePorId.get(r.id_inmueble);
      if (!inm) continue;
      const marcado = motivos(inm).length > 0;
      if (!marcado && r.nivel !== "critico" && r.nivel !== "alto") continue;
      if (zona && inm.id_zona !== zona) continue;
      if (soloNunca && !(inm.marcas.includes("sin_visita_tecnica") || !inm.fecha_ultima_visita)) continue;
      lista.push({ inm, r });
    }
    return lista.sort((a, b) => a.r.posicion - b.r.posicion);
  }, [c.resultados, c.inmueblePorId, zona, soloNunca]);
  useEffect(() => {
    setMostrar(PAGINA);
  }, [zona, soloNunca]);
  const cifras = useMemo(() => {
    let nunca = 0;
    let nuevas = 0;
    for (const inm of c.inmueblePorId.values()) {
      if (inm.marcas.includes("sin_visita_tecnica") || !inm.fecha_ultima_visita) nunca++;
      if (inm.marcas.includes("construccion_nueva")) nuevas++;
    }
    const hoy = new Date().toDateString();
    const deHoy = (visitas ?? []).filter((v) => new Date(v.fecha).toDateString() === hoy).length;
    return { nunca, nuevas, deHoy };
  }, [c.inmueblePorId, visitas]);

  if (!c.datos) return <Esqueleto alto={320} />;

  const elegido = visitando ? c.inmueblePorId.get(visitando) : undefined;
  if (elegido) {
    return (
      <div className="visitas">
        <div className="visitas__contenido">
          <FormularioVisita
            inm={elegido}
            r={c.resultadoPorId.get(elegido.id_inmueble)}
            zona={nombreZona.get(elegido.id_zona) ?? elegido.id_zona}
            funcionario={funcionario}
            onCancelar={() => setVisitando(null)}
            onGuardada={(texto, tipo) => {
              setVisitando(null);
              setAviso({ tipo, texto });
              setPendientes(visitasPendientes());
              void cargar();
            }}
          />
        </div>
      </div>
    );
  }

  const avisos = (
    <>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
      {pendientes.length > 0 && (
        <Aviso>
          {numero(pendientes.length)} visita{pendientes.length === 1 ? "" : "s"} guardada{pendientes.length === 1 ? "" : "s"} en el celular, sin enviar: se envían solas cuando vuelva la conexión.
        </Aviso>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </>
  );

  if (!esCampo) {
    const primeros = porVisitar.slice(0, 8);
    return (
      <div className="visitas">
        <div className="visitas__contenido visitas__contenido--ancho">
          <div>
            <h2 className="visitas__titulo">Visitas de campo</h2>
            <p className="visitas__nota">
              El funcionario de campo las registra desde el celular, en el orden de riesgo del plan; sin señal se guardan en el teléfono y se envían solas. El estado observado no cambia el puntaje hasta la próxima carga de datos.
            </p>
          </div>
          {avisos}
          <Tarjeta className="visitas__cifras">
            <Cifra valor={visitas ? numero(visitas.length) : "…"} etiqueta="visitas registradas" detalle={`${numero(cifras.deHoy)} hoy`} />
            <Cifra valor={numero(porVisitar.length)} etiqueta="inmuebles por visitar" detalle="riesgo crítico o alto, o marcados" color={COLOR_NIVEL.critico} />
            <Cifra valor={numero(cifras.nunca)} etiqueta="nunca visitados" detalle="sin visita técnica registrada" color="var(--senal-aviso)" />
            <Cifra valor={numero(cifras.nuevas)} etiqueta="construcciones nuevas" detalle="marcadas en los datos" />
          </Tarjeta>
          <div className="visitas__columnas">
            <section className="visitas__seccion" aria-label="Visitas registradas">
              <h3 className="visitas__subtitulo">Registradas</h3>
              <Registradas visitas={visitas} pendientes={pendientes} conFuncionario inmueblePorId={c.inmueblePorId} />
            </section>
            <section className="visitas__seccion" aria-label="Por visitar primero">
              <h3 className="visitas__subtitulo">Por visitar primero</h3>
              <p className="visitas__nota">Así le aparecen al funcionario de campo: primero los de mayor riesgo.</p>
              <ul className="visitas__lista">
                {primeros.map(({ inm, r }) => (
                  <li key={inm.id_inmueble}>
                    <Tarjeta className="visitas__tarjeta">
                      <div className="visitas__cabecera">
                        <span className="visitas__posicion">#{numero(r.posicion)}</span>
                        <ChipNivel nivel={r.nivel} />
                        {visitadoHoy.has(inm.id_inmueble) && <Chip color={COLOR_NIVEL.bajo}>Visitado hoy</Chip>}
                      </div>
                      <strong>{inm.direccion_aprox}</strong>
                      <span className="visitas__sub">
                        {inm.barrio} · {nombreZona.get(inm.id_zona) ?? inm.id_zona}
                        {motivos(inm).length ? ` · ${motivos(inm).join(" · ")}` : ""}
                      </span>
                    </Tarjeta>
                  </li>
                ))}
              </ul>
              {porVisitar.length > primeros.length && (
                <p className="visitas__nota">Y {numero(porVisitar.length - primeros.length)} más: la lista completa la ve el funcionario de campo en su celular.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="visitas">
      <div className="visitas__contenido">
        {esCampo ? (
          <Segmentado<Pestana>
            etiqueta="Visitas"
            lleno
            valor={pestana}
            onCambio={setPestana}
            opciones={[
              { valor: "por_visitar", etiqueta: `Por visitar (${numero(porVisitar.length)})` },
              { valor: "registradas", etiqueta: `Mis visitas (${numero((visitas?.length ?? 0) + pendientes.length)})` },
            ]}
          />
        ) : (
          <div>
            <h2 className="visitas__titulo">Visitas registradas ({numero(visitas?.length ?? 0)})</h2>
            <p className="visitas__nota">Las registra el funcionario de campo desde el celular. El estado observado no cambia el puntaje hasta la próxima carga de datos.</p>
          </div>
        )}
        {avisos}

        {pestana === "por_visitar" ? (
          <>
            <div className="visitas__filtros">
              <Selector etiqueta="Zona" valor={zona} onCambio={setZona} opciones={zonas.map((f) => ({ valor: f.properties.id_zona, etiqueta: f.properties.nombre_zona }))} />
              <label className="visitas__casilla">
                <input type="checkbox" checked={soloNunca} onChange={(e) => setSoloNunca(e.target.checked)} />
                Solo los nunca visitados
              </label>
            </div>
            <p className="visitas__nota">Primero los de mayor riesgo. Aparecen los inmuebles en riesgo crítico o alto, los nunca visitados y las construcciones nuevas.</p>
            <ul className="visitas__lista">
              {porVisitar.slice(0, mostrar).map(({ inm, r }) => (
                <li key={inm.id_inmueble}>
                  <Tarjeta className="visitas__tarjeta">
                    <div className="visitas__cabecera">
                      <span className="visitas__posicion">#{numero(r.posicion)}</span>
                      <ChipNivel nivel={r.nivel} />
                      {visitadoHoy.has(inm.id_inmueble) && <Chip color={COLOR_NIVEL.bajo}>Visitado hoy</Chip>}
                    </div>
                    <strong className="visitas__direccion">{inm.direccion_aprox}</strong>
                    <span className="visitas__sub">
                      {inm.barrio} · {nombreZona.get(inm.id_zona) ?? inm.id_zona} · {inm.id_inmueble}
                    </span>
                    <span className="visitas__sub">
                      {[...motivos(inm), inm.fecha_ultima_visita ? `Última visita: ${fechaLarga(inm.fecha_ultima_visita)}` : null].filter(Boolean).join(" · ")}
                    </span>
                    <div className="visitas__acciones">
                      <BotonEnlace tamano="s" href={comoLlegar(inm.latitud, inm.longitud)} target="_blank" rel="noopener noreferrer">
                        Cómo llegar
                      </BotonEnlace>
                      <Boton tamano="s" variante="primario" onClick={() => setVisitando(inm.id_inmueble)}>
                        Registrar visita
                      </Boton>
                    </div>
                  </Tarjeta>
                </li>
              ))}
            </ul>
            {porVisitar.length === 0 && <p className="visitas__nota">No hay inmuebles por visitar con estos filtros.</p>}
            {porVisitar.length > mostrar && (
              <Boton bloque onClick={() => setMostrar((m) => m + PAGINA)}>
                Ver {numero(Math.min(PAGINA, porVisitar.length - mostrar))} más
              </Boton>
            )}
          </>
        ) : (
          <Registradas visitas={visitas} pendientes={pendientes} conFuncionario={false} inmueblePorId={c.inmueblePorId} onIrAPorVisitar={() => setPestana("por_visitar")} />
        )}
      </div>
    </div>
  );
}

function Registradas({ visitas, pendientes, conFuncionario, inmueblePorId, onIrAPorVisitar }: {
  visitas: Visita[] | null;
  pendientes: VisitaPendiente[];
  conFuncionario: boolean;
  inmueblePorId: Map<string, Inmueble>;
  /** Solo el funcionario de campo: desde el estado vacío, a la lista por visitar. */
  onIrAPorVisitar?: () => void;
}) {
  if (!visitas) return <Esqueleto alto={160} />;
  const filas = [...pendientes.map((p) => ({ ...p, id: p.id_local, pendiente: true })), ...visitas.map((v) => ({ ...v, id: v.id_visita, pendiente: false }))];
  if (!filas.length)
    return (
      <EstadoVacio
        icono={<IconoVisitas />}
        titulo="Todavía no hay visitas"
        detalle={
          onIrAPorVisitar
            ? "Elige un inmueble en «Por visitar», llega con «Cómo llegar» y registra el estado que viste. Sin señal, la visita se guarda en el celular."
            : "Cuando el funcionario de campo registre una desde el celular aparece aquí, con el estado que vio, sus observaciones y quién la hizo."
        }
        accion={
          onIrAPorVisitar && (
            <Boton variante="primario" tamano="s" onClick={onIrAPorVisitar}>
              Ver por visitar
            </Boton>
          )
        }
      />
    );
  return (
    <ul className="visitas__lista">
      {filas.map((v) => {
        const inm = inmueblePorId.get(v.id_inmueble);
        return (
          <li key={v.id}>
            <Tarjeta className="visitas__tarjeta">
              <div className="visitas__cabecera">
                <strong>{inm?.direccion_aprox ?? v.id_inmueble}</strong>
                {v.pendiente && <Chip color={COLOR_NIVEL.medio}>Sin enviar</Chip>}
              </div>
              <span className="visitas__sub">
                {v.id_inmueble} · {fechaLarga(v.fecha)}
                {conFuncionario ? ` · ${v.funcionario}` : ""}
              </span>
              <span>Estado observado: {v.estado_estructural ?? "no se pudo revisar"}</span>
              {v.observaciones && <p className="visitas__observaciones">{v.observaciones}</p>}
            </Tarjeta>
          </li>
        );
      })}
    </ul>
  );
}

function FormularioVisita({ inm, r, zona, funcionario, onCancelar, onGuardada }: {
  inm: Inmueble;
  r: ResultadoInmueble | undefined;
  zona: string;
  funcionario: string;
  onCancelar: () => void;
  onGuardada: (texto: string, tipo: "ok" | "info") => void;
}) {
  const [estado, setEstado] = useState<Estado | "">("");
  const [observaciones, setObservaciones] = useState("");
  const [errores, setErrores] = useState<{ estado?: string; observaciones?: string }>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const raiz = useRef<HTMLFormElement>(null);

  useEffect(() => {
    raiz.current?.scrollIntoView({ block: "start" });
  }, []);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const err: typeof errores = {};
    if (!estado) err.estado = "Elige el estado que viste, o «No se pudo revisar».";
    if (observaciones.length > MAXIMO_OBSERVACIONES) err.observaciones = `Máximo ${numero(MAXIMO_OBSERVACIONES)} caracteres.`;
    setErrores(err);
    setGeneral(null);
    if (err.estado) {
      const campo = document.getElementById("visita-estado");
      campo?.scrollIntoView({ block: "center" });
      campo?.querySelector<HTMLElement>("button, input")?.focus();
      return;
    }
    if (err.observaciones) return document.getElementById("visita-observaciones")?.focus();
    setGuardando(true);
    try {
      const r = await registrarVisita({ id_inmueble: inm.id_inmueble, estado_estructural: estado === "sin_revisar" ? null : (estado as Exclude<Estado, "sin_revisar">), observaciones: observaciones.trim() }, funcionario);
      if ("visita" in r) onGuardada(`Visita guardada (${r.visita.id_visita}) en ${inm.direccion_aprox}.`, "ok");
      else onGuardada(`Sin conexión: la visita a ${inm.direccion_aprox} quedó guardada en el celular y se envía sola cuando vuelva la señal.`, "info");
    } catch (err) {
      setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form ref={raiz} className="visitas__formulario" onSubmit={(e) => void guardar(e)} noValidate>
      <div>
        <h2 className="visitas__titulo">Registrar visita</h2>
        <strong className="visitas__direccion">{inm.direccion_aprox}</strong>
        <span className="visitas__sub">
          {inm.barrio} · {zona} · {inm.id_inmueble}
        </span>
      </div>
      <Tarjeta className="visitas__ficha">
        {r && <ChipNivel nivel={r.nivel} />}
        <span>
          En los datos: {inm.material_predominante ?? "material sin dato"}, estado {inm.estado_estructural?.toLowerCase() ?? "sin dato"}, {numero(inm.num_pisos)} piso{inm.num_pisos === 1 ? "" : "s"}.
        </span>
        <span className="visitas__sub">{inm.fecha_ultima_visita ? `Última visita: ${fechaLarga(inm.fecha_ultima_visita)}` : "Nunca visitado por Gestión del Riesgo"}</span>
      </Tarjeta>
      <div id="visita-estado">
        <Selector etiqueta="Estado estructural que viste" obligatorio valor={estado} onCambio={(v) => setEstado(v as Estado)} opciones={ESTADOS} todas="Elige el estado" error={errores.estado} />
      </div>
      <AreaTexto
        id="visita-observaciones"
        etiqueta="Observaciones"
        valor={observaciones}
        onCambio={setObservaciones}
        filas={5}
        error={errores.observaciones}
        placeholder="Grietas, humedad, obras sin licencia, cercanía al cauce…"
        ayuda={`No escribas nombres, documentos ni teléfonos de las familias (Ley 1581). ${numero(observaciones.length)} / ${numero(MAXIMO_OBSERVACIONES)}`}
      />
      <p className="visitas__nota">El estado que registres no cambia el puntaje hasta la próxima carga de datos: queda como registro para planeación.</p>
      {general && <Aviso tipo="error">{general}</Aviso>}
      <Boton variante="primario" type="submit" bloque disabled={guardando}>
        {guardando ? "Guardando…" : "Guardar visita"}
      </Boton>
      <Boton bloque variante="fantasma" onClick={onCancelar}>
        Volver a la lista
      </Boton>
    </form>
  );
}
