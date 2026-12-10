// Visitas de campo, pensada para el celular (bonus del reto: "registro de visitas de campo desde el celular"; el
// funcionario de campo "programa visitas").
// - Por visitar: a qué inmueble ir primero. Primero donde la visita resuelve una duda del puntaje (construcciones nuevas
//   sin visita técnica, estado o material sin dato), luego el riesgo crítico o alto (motor: priorizarVisitas).
// - Mi agenda: lo que el funcionario programó por día; se cumple sola al registrar la visita.
// - Mis visitas: lo registrado, con el riesgo que tendría la vivienda con lo observado.
// Planeación ve las cifras, la agenda de todos y lo registrado, y también puede programar.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { FuncionarioCampo, InmuebleMapa, ParametrosModelo, ResultadoInmueble, Visita, VisitaProgramada } from "@cauce/contrato";
import { ETIQUETA_MOTIVO, priorizarVisitas, riesgoConVisita, type MotivoVisita, type PrioridadVisita } from "@cauce/motor";
import { Aviso, AreaTexto, Boton, BotonEnlace, Calendario, Chip, ElegirPersona, ChipNivel, Cifra, COLOR_NIVEL, Dialogo, ETIQUETA_NIVEL, EstadoVacio, Esqueleto, IconoAgendado, IconoAgendar, IconoAlerta, IconoHecha, IconoObraNueva, IconoReloj, IconoSinDato, IconoSinVisita, IconoVisitas, Segmentado, Selector, Tarjeta, fechaLarga, numero, useErroresEnVivo } from "../ui";
import { useCauce } from "../estado/cauce";
import {
  comoLlegar,
  enviarPendientes,
  hoyLocal,
  listarAgenda,
  listarFuncionarios,
  listarVisitas,
  MAXIMO_OBSERVACIONES,
  programarVisita,
  quitarProgramada,
  registrarVisita,
  visitasPendientes,
  type VisitaPendiente,
} from "../api/visitas";
import "./visitas.css";

type Pestana = "por_visitar" | "agenda" | "registradas";
type Estado = "Bueno" | "Regular" | "Malo" | "sin_revisar";
type AvisoVista = { tipo: "ok" | "info" | "error"; texto: string };

const PAGINA = 20;

const ESTADOS = [
  { valor: "Bueno", etiqueta: "Bueno" },
  { valor: "Regular", etiqueta: "Regular" },
  { valor: "Malo", etiqueta: "Malo" },
  { valor: "sin_revisar", etiqueta: "No se pudo revisar" },
];

/** Cada motivo con su color y su ícono, para distinguirlos de un vistazo (y de los colores de nivel de riesgo). */
const COLOR_MOTIVO: Record<MotivoVisita, string> = {
  nueva_sin_visita: "var(--senal-aviso)",
  dato_faltante: "#a78bfa",
  nunca_visitado: "#2dd4bf",
  riesgo: COLOR_NIVEL.alto,
};
const ICONO_MOTIVO: Record<MotivoVisita, ReactNode> = {
  nueva_sin_visita: <IconoObraNueva tamano={14} />,
  dato_faltante: <IconoSinDato tamano={14} />,
  nunca_visitado: <IconoSinVisita tamano={14} />,
  riesgo: <IconoAlerta tamano={14} />,
};
const ChipMotivo = ({ m }: { m: MotivoVisita }) => (
  <Chip color={COLOR_MOTIVO[m]} icono={ICONO_MOTIVO[m]}>
    {ETIQUETA_MOTIVO[m]}
  </Chip>
);

/** "Hoy", "Mañana" o la fecha larga. */
function nombreDia(fecha: string): string {
  if (fecha === hoyLocal()) return "Hoy";
  if (fecha === hoyLocal(1)) return "Mañana";
  // Al mediodía: AAAA-MM-DD sola se lee como medianoche UTC, que en Colombia es el día anterior.
  if (fecha < hoyLocal()) return `Atrasada · ${fechaLarga(`${fecha}T12:00:00`)}`;
  return fechaLarga(`${fecha}T12:00:00`);
}

/** Lo que cambia el riesgo con el estado observado, si cambia algo. */
function cambioObservado(inm: InmuebleMapa | undefined, r: ResultadoInmueble | undefined, estado: Visita["estado_estructural"], fecha: string, parametros: ParametrosModelo) {
  if (!inm || !r || !estado) return null;
  const despues = riesgoConVisita(inm, r, estado, fecha, parametros);
  return { antes: r, despues };
}

function CambioRiesgo({ cambio }: { cambio: NonNullable<ReturnType<typeof cambioObservado>> }) {
  const { antes, despues } = cambio;
  const igual = antes.nivel === despues.nivel;
  return (
    <span className="visitas__cambio">
      Con lo observado: <ChipNivel nivel={antes.nivel} /> {Math.round(antes.puntaje)} → <ChipNivel nivel={despues.nivel} /> {Math.round(despues.puntaje)}
      {igual ? " (mismo nivel)" : despues.puntaje > antes.puntaje ? " · sube de nivel" : " · baja de nivel"}
    </span>
  );
}

export function Visitas() {
  const c = useCauce();
  const esCampo = c.sesion?.rol === "campo";
  const funcionario = c.perfil?.nombre ?? (c.sesion?.usuario || "Funcionario de campo");
  const [pestana, setPestana] = useState<Pestana>(esCampo ? "por_visitar" : "registradas");
  const [visitas, setVisitas] = useState<Visita[] | null>(null);
  const [agenda, setAgenda] = useState<VisitaProgramada[] | null>(null);
  const [pendientes, setPendientes] = useState<VisitaPendiente[]>(() => visitasPendientes());
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoVista | null>(null);
  const [visitando, setVisitando] = useState<string | null>(null);
  const [agendando, setAgendando] = useState<PrioridadVisita | null>(null);
  const [funcionarios, setFuncionarios] = useState<FuncionarioCampo[] | null>(null);
  const [zona, setZona] = useState("");
  const [soloNunca, setSoloNunca] = useState(false);
  const [mostrar, setMostrar] = useState(PAGINA);
  // Planeación arranca con los 8 primeros (al lado de la agenda) y puede ir mostrando más.
  const [mostrarPlan, setMostrarPlan] = useState(8);

  const cargar = useCallback(async () => {
    try {
      // El funcionario de campo ve lo suyo; planeación, todo.
      const [v, a] = await Promise.all([listarVisitas(esCampo ? funcionario : undefined), listarAgenda(esCampo ? funcionario : undefined)]);
      setVisitas(v);
      setAgenda(a);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setVisitas([]);
      setAgenda([]);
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

  // Planeación elige a quién agendarle: la lista de funcionarios de campo con su foto.
  useEffect(() => {
    if (!esCampo) void listarFuncionarios().then(setFuncionarios, () => setFuncionarios([]));
  }, [esCampo]);

  useEffect(() => {
    void sincronizar();
    const alVolver = () => void sincronizar();
    addEventListener("online", alVolver);
    return () => removeEventListener("online", alVolver);
  }, [sincronizar]);

  const zonas = useMemo(() => (c.datos?.zonas.features ?? []).filter((f) => f.properties.elemento === "zona" && f.properties.nivel_amenaza === "media"), [c.datos]);
  const nombreZona = useMemo(() => new Map(zonas.map((f) => [f.properties.id_zona, f.properties.nombre_zona])), [zonas]);
  const visitadoHoy = useMemo(() => {
    const hoy = new Date().toDateString();
    const ids = new Set<string>();
    for (const v of [...(visitas ?? []), ...pendientes]) if (new Date(v.fecha).toDateString() === hoy) ids.add(v.id_inmueble);
    return ids;
  }, [visitas, pendientes]);
  /** Lo agendado sin hacer, por inmueble. */
  const agendada = useMemo(() => new Map((agenda ?? []).filter((p) => !p.id_visita).map((p) => [p.id_inmueble, p])), [agenda]);

  const prioridad = useMemo(() => priorizarVisitas(c.inmueblePorId.values(), c.resultadoPorId), [c.inmueblePorId, c.resultadoPorId]);
  const porVisitar = useMemo(
    () => prioridad.filter(({ inm }) => (!zona || inm.id_zona === zona) && (!soloNunca || inm.marcas.includes("sin_visita_tecnica") || !inm.fecha_ultima_visita)),
    [prioridad, zona, soloNunca],
  );
  useEffect(() => {
    setMostrar(PAGINA);
  }, [zona, soloNunca]);
  const cifras = useMemo(() => {
    const cuenta = (m: MotivoVisita) => prioridad.filter((p) => p.motivos.includes(m)).length;
    const hoy = new Date().toDateString();
    return {
      nuevas: cuenta("nueva_sin_visita"),
      faltantes: cuenta("dato_faltante"),
      deHoy: (visitas ?? []).filter((v) => new Date(v.fecha).toDateString() === hoy).length,
      agendadas: (agenda ?? []).filter((p) => !p.id_visita).length,
    };
  }, [prioridad, visitas, agenda]);

  const quitar = async (p: VisitaProgramada) => {
    try {
      await quitarProgramada(p.id_programada);
      setAviso({ tipo: "ok", texto: `Se quitó de la agenda la visita a ${c.inmueblePorId.get(p.id_inmueble)?.direccion_aprox ?? p.id_inmueble}.` });
      void cargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  };

  if (!c.datos) return <Esqueleto alto={320} />;

  const elegido = visitando ? c.inmueblePorId.get(visitando) : undefined;
  if (elegido) {
    return (
      <div className="visitas">
        <div className="visitas__contenido">
          <FormularioVisita
            inm={elegido}
            r={c.resultadoPorId.get(elegido.id_inmueble)}
            parametros={c.parametros}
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

  const tarjeta = (prioridad: PrioridadVisita, acciones: "campo" | "planeacion") => {
    const { inm, r, motivos } = prioridad;
    const p = agendada.get(inm.id_inmueble);
    return (
      // Planeación: la acción va en una columna propia a la derecha (la tarjeta queda más baja); campo: fila de tres botones.
      <Tarjeta className={acciones === "planeacion" ? "visitas__tarjeta visitas__tarjeta--lado" : "visitas__tarjeta"}>
        <div className="visitas__cuerpo">
        <div className="visitas__cabecera">
          <span className="visitas__posicion">#{numero(r.posicion)}</span>
          <ChipNivel nivel={r.nivel} />
          {visitadoHoy.has(inm.id_inmueble) && <Chip color={COLOR_NIVEL.bajo}>Visitado hoy</Chip>}
          {p && (
            <Chip color={COLOR_ESTADO.pendiente} icono={<IconoAgendado tamano={14} />}>
              Agendada · {nombreDia(p.fecha)}
            </Chip>
          )}
        </div>
        <strong className="visitas__direccion">{inm.direccion_aprox}</strong>
        <span className="visitas__sub">
          {inm.barrio} · {nombreZona.get(inm.id_zona) ?? inm.id_zona} · {inm.id_inmueble}
        </span>
        <div className="visitas__motivos">
          {/* "Riesgo alto o crítico" ya lo dice el chip de nivel. */}
          {motivos.filter((m) => m !== "riesgo").map((m) => (
            <ChipMotivo key={m} m={m} />
          ))}
        </div>
        {inm.fecha_ultima_visita && <span className="visitas__sub">Última visita: {fechaLarga(inm.fecha_ultima_visita)}</span>}
        </div>
        <div className={acciones === "campo" ? "visitas__acciones visitas__acciones--tres" : "visitas__acciones visitas__acciones--una"}>
          {acciones === "campo" && (
            <BotonEnlace tamano="s" href={comoLlegar(inm.latitud, inm.longitud)} target="_blank" rel="noopener noreferrer">
              Cómo llegar
            </BotonEnlace>
          )}
          {p ? (
            <Boton tamano="s" variante="fantasma" disabled>
              <IconoAgendado tamano={16} />
              En la agenda
            </Boton>
          ) : (
            <Boton tamano="s" variante={acciones === "campo" ? "secundario" : "primario"} onClick={() => setAgendando(prioridad)}>
              <IconoAgendar tamano={16} />
              Agendar
            </Boton>
          )}
          {acciones === "campo" && (
            <Boton tamano="s" variante="primario" onClick={() => setVisitando(inm.id_inmueble)}>
              Registrar visita
            </Boton>
          )}
        </div>
      </Tarjeta>
    );
  };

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

  const dialogoAgendar = (
    <DialogoAgendar
      prioridad={agendando}
      zona={agendando ? (nombreZona.get(agendando.inm.id_zona) ?? agendando.inm.id_zona) : ""}
      funcionarios={esCampo ? null : funcionarios}
      agenda={agenda ?? []}
      onCerrar={() => setAgendando(null)}
      onAgendar={async (fecha, para) => {
        const inm = agendando!.inm;
        const p = await programarVisita({ id_inmueble: inm.id_inmueble, fecha, ...(esCampo ? {} : { funcionario: para }) }, funcionario);
        setAgendando(null);
        setAviso({ tipo: "ok", texto: `Agendada: ${inm.direccion_aprox}, ${nombreDia(p.fecha).toLowerCase()}${esCampo ? "" : ` para ${p.funcionario}`}.` });
        void cargar();
      }}
    />
  );

  if (!esCampo) {
    const primeros = porVisitar.slice(0, mostrarPlan);
    return (
      <div className="visitas">
        <div className="visitas__contenido visitas__contenido--ancho">
          <div>
            <h2 className="visitas__titulo">Visitas de campo</h2>
            <p className="visitas__nota">
              Primero van las viviendas donde una visita resuelve una duda del puntaje: construcciones nuevas sin visita técnica y estado o material sin dato. Después, el riesgo crítico y alto. El funcionario las agenda por día y las
              registra desde el celular, aun sin señal.
            </p>
          </div>
          {avisos}
          <Tarjeta className="visitas__cifras">
            <Cifra valor={visitas ? numero(visitas.length) : "…"} etiqueta="visitas registradas" detalle={`${numero(cifras.deHoy)} hoy`} />
            <Cifra valor={agenda ? numero(cifras.agendadas) : "…"} etiqueta="agendadas sin hacer" detalle="en la agenda de los funcionarios" />
            <Cifra valor={numero(cifras.nuevas)} etiqueta="construcciones nuevas sin visita" detalle="la visita técnica que falta" color="var(--senal-aviso)" />
            <Cifra valor={numero(cifras.faltantes)} etiqueta="con estado o material sin dato" detalle="hoy se estima con la moda de la zona" color="var(--senal-aviso)" />
          </Tarjeta>
          <div className="visitas__columnas">
            <section className="visitas__seccion" aria-label="Agenda y visitas registradas">
              <h3 className="visitas__subtitulo">Agenda</h3>
              <Agenda agenda={agenda} inmueblePorId={c.inmueblePorId} resultadoPorId={c.resultadoPorId} conFuncionario onQuitar={quitar} />
              <h3 className="visitas__subtitulo">Registradas</h3>
              <Registradas visitas={visitas} pendientes={pendientes} conFuncionario inmueblePorId={c.inmueblePorId} resultadoPorId={c.resultadoPorId} parametros={c.parametros} />
            </section>
            <section className="visitas__seccion" aria-label="Por visitar primero">
              <h3 className="visitas__subtitulo">Por visitar primero</h3>
              <p className="visitas__nota">Así le aparecen al funcionario de campo. Puedes agendarle una visita.</p>
              <ul className="visitas__lista">
                {primeros.map((p) => (
                  <li key={p.inm.id_inmueble}>{tarjeta(p, "planeacion")}</li>
                ))}
              </ul>
              {porVisitar.length > primeros.length && (
                <Boton bloque onClick={() => setMostrarPlan((m) => m + PAGINA)}>
                  Mostrar {numero(Math.min(PAGINA, porVisitar.length - primeros.length))} más
                  <span className="visitas__cuenta">· quedan {numero(porVisitar.length - primeros.length)}</span>
                </Boton>
              )}
            </section>
          </div>
        </div>
        {dialogoAgendar}
      </div>
    );
  }

  const pendientesAgenda = (agenda ?? []).filter((p) => !p.id_visita).length;
  return (
    <div className="visitas">
      <div className="visitas__contenido">
        <Segmentado<Pestana>
          etiqueta="Visitas"
          lleno
          valor={pestana}
          onCambio={setPestana}
          opciones={[
            { valor: "por_visitar", etiqueta: `Por visitar (${numero(porVisitar.length)})` },
            { valor: "agenda", etiqueta: `Agenda (${numero(pendientesAgenda)})` },
            { valor: "registradas", etiqueta: `Hechas (${numero((visitas?.length ?? 0) + pendientes.length)})` },
          ]}
        />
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
            <p className="visitas__nota">Primero donde tu visita completa los datos (construcciones nuevas, estado o material sin dato); después, el riesgo crítico y alto.</p>
            <ul className="visitas__lista">
              {porVisitar.slice(0, mostrar).map((p) => (
                <li key={p.inm.id_inmueble}>{tarjeta(p, "campo")}</li>
              ))}
            </ul>
            {porVisitar.length === 0 && <p className="visitas__nota">No hay inmuebles por visitar con estos filtros.</p>}
            {porVisitar.length > mostrar && (
              <Boton bloque onClick={() => setMostrar((m) => m + PAGINA)}>
                Ver {numero(Math.min(PAGINA, porVisitar.length - mostrar))} más
              </Boton>
            )}
          </>
        ) : pestana === "agenda" ? (
          <Agenda
            agenda={agenda}
            inmueblePorId={c.inmueblePorId}
            resultadoPorId={c.resultadoPorId}
            onQuitar={quitar}
            onRegistrar={(id) => setVisitando(id)}
            onIrAPorVisitar={() => setPestana("por_visitar")}
          />
        ) : (
          <Registradas
            visitas={visitas}
            pendientes={pendientes}
            conFuncionario={false}
            inmueblePorId={c.inmueblePorId}
            resultadoPorId={c.resultadoPorId}
            parametros={c.parametros}
            onIrAPorVisitar={() => setPestana("por_visitar")}
          />
        )}
      </div>
      {dialogoAgendar}
    </div>
  );
}

/**
 * Agendar una visita técnica: qué vivienda y por qué, quién va (planeación lo elige de la lista de funcionarios de
 * campo) y qué día. Ese día le aparece al funcionario en su Agenda.
 */
function DialogoAgendar({ prioridad, zona, funcionarios, agenda, onCerrar, onAgendar }: {
  prioridad: PrioridadVisita | null;
  zona: string;
  /** null: agenda el propio funcionario de campo, no se elige a nadie. */
  funcionarios: FuncionarioCampo[] | null;
  agenda: VisitaProgramada[];
  onCerrar: () => void;
  onAgendar: (fecha: string, funcionario: string) => Promise<void>;
}) {
  const [fecha, setFecha] = useState(hoyLocal());
  const [para, setPara] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorPara, setErrorPara] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (prioridad) {
      setFecha(hoyLocal());
      setPara("");
      setError(null);
      setErrorPara(undefined);
    }
  }, [prioridad]);
  // Con un solo funcionario de campo, ya queda elegido (se puede cambiar abriendo el desplegable). La lista puede llegar
  // después de abrir el diálogo, por eso va aparte.
  const unico = funcionarios?.length === 1 ? funcionarios[0]!.nombre : null;
  useEffect(() => {
    if (prioridad && unico) setPara((actual) => actual || unico);
  }, [prioridad, unico]);
  const elige = funcionarios !== null;
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (elige && !para) {
      setErrorPara("Elige quién hará la visita.");
      return document.querySelector<HTMLButtonElement>("#agenda-funcionario [role=combobox]")?.focus();
    }
    setEnviando(true);
    try {
      await onAgendar(fecha, para);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  };
  const pendientesDel = (nombre: string) => agenda.filter((p) => !p.id_visita && p.fecha === fecha && p.funcionario.toLowerCase() === nombre.toLowerCase()).length;
  const inm = prioridad?.inm;
  return (
    <Dialogo abierto={!!prioridad} onCerrar={onCerrar} titulo="Agendar una visita técnica" ancho={480}>
      {prioridad && inm && (
        <form className="visitas__formulario" onSubmit={(e) => void enviar(e)} noValidate>
          <p className="visitas__nota">
            {elige
              ? "El funcionario que elijas verá esta vivienda en su Agenda el día que indiques. Al ir, registra el estado que vio y el riesgo de la vivienda se actualiza con eso."
              : "Te aparece en tu Agenda el día que elijas. Al ir, registras el estado que viste y el riesgo de la vivienda se actualiza con eso."}
          </p>
          <Tarjeta className="visitas__tarjeta">
            <div className="visitas__cabecera">
              <span className="visitas__posicion">#{numero(prioridad.r.posicion)}</span>
              <ChipNivel nivel={prioridad.r.nivel} />
            </div>
            <strong className="visitas__direccion">{inm.direccion_aprox}</strong>
            <span className="visitas__sub">
              {inm.barrio} · {zona} · {inm.id_inmueble}
            </span>
            <span className="visitas__sub">Por qué visitarla:</span>
            <div className="visitas__motivos">
              {prioridad.motivos.filter((m) => m !== "riesgo").map((m) => (
                <ChipMotivo key={m} m={m} />
              ))}
              {prioridad.motivos.length === 1 && prioridad.motivos[0] === "riesgo" && <ChipMotivo m="riesgo" />}
            </div>
          </Tarjeta>
          {elige &&
            (funcionarios ? (
              <ElegirPersona
                id="agenda-funcionario"
                etiqueta="¿Quién va?"
                obligatorio
                valor={para}
                onCambio={(v) => {
                  setPara(v);
                  setErrorPara(undefined);
                }}
                error={errorPara}
                sinElegir="Elige quién va"
                vacio="No hay funcionarios de campo con acceso. Créalos en Gestores."
                personas={funcionarios.map((f) => {
                  const n = pendientesDel(f.nombre);
                  return { id: f.nombre, nombre: f.nombre, foto: f.foto_url, detalle: n ? `${numero(n)} visita${n === 1 ? "" : "s"} ese día` : "Sin visitas ese día" };
                })}
              />
            ) : (
              <Esqueleto alto={56} />
            ))}
          <span className="ui-campo__etiqueta">¿Qué día?</span>
          {/* En cada día, cuántas visitas pendientes tiene ya quien va (para repartir la carga). */}
          <Calendario
            etiqueta="Día de la visita"
            valor={fecha}
            onCambio={setFecha}
            min={hoyLocal()}
            max={hoyLocal(60)}
            marcas={agenda
              .filter((p) => !p.id_visita && (!elige || p.funcionario.toLowerCase() === para.toLowerCase()))
              .reduce<Record<string, number>>((m, p) => ({ ...m, [p.fecha]: (m[p.fecha] ?? 0) + 1 }), {})}
          />
          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="visitas__acciones">
            <Boton variante="fantasma" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton variante="primario" type="submit" disabled={enviando}>
              {enviando ? "Agendando…" : `Agendar para ${nombreDia(fecha).toLowerCase()}`}
            </Boton>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

type ModoAgenda = "lista" | "calendario";
type EstadoAgenda = "pendiente" | "atrasada" | "hecha";
type FiltroAgenda = "todas" | EstadoAgenda;

const COLOR_ESTADO: Record<EstadoAgenda, string> = { pendiente: "var(--tinta)", atrasada: "var(--senal-alerta)", hecha: COLOR_NIVEL.bajo };
const ETIQUETA_ESTADO: Record<EstadoAgenda, string> = { pendiente: "Pendiente", atrasada: "Atrasada", hecha: "Hecha" };
const ICONO_ESTADO: Record<EstadoAgenda, ReactNode> = {
  pendiente: <IconoReloj tamano={14} />,
  atrasada: <IconoAlerta tamano={14} />,
  hecha: <IconoHecha tamano={14} />,
};
const estadoDe = (p: VisitaProgramada): EstadoAgenda => (p.id_visita ? "hecha" : p.fecha < hoyLocal() ? "atrasada" : "pendiente");

/**
 * La agenda por día: atrasadas, hoy, mañana y después; lo hecho queda marcado. Se ve como lista (todos los días seguidos)
 * o como calendario (solo los meses y los días con visitas; al tocar un día, salen debajo las de ese día). Los filtros
 * rápidos (pendientes, atrasadas, hechas) valen para las dos vistas.
 */
function Agenda({ agenda, inmueblePorId, resultadoPorId, conFuncionario, onQuitar, onRegistrar, onIrAPorVisitar }: {
  agenda: VisitaProgramada[] | null;
  inmueblePorId: Map<string, InmuebleMapa>;
  resultadoPorId: Map<string, ResultadoInmueble>;
  conFuncionario?: boolean;
  onQuitar: (p: VisitaProgramada) => void;
  onRegistrar?: (id_inmueble: string) => void;
  onIrAPorVisitar?: () => void;
}) {
  const [modo, setModo] = useState<ModoAgenda>("calendario");
  const [filtro, setFiltro] = useState<FiltroAgenda>("todas");
  const [diaElegido, setDiaElegido] = useState<string | null>(null);
  if (!agenda) return <Esqueleto alto={120} />;
  // De lo hecho solo se ve lo de hoy en adelante: lo anterior está en las visitas registradas.
  const visibles = agenda.filter((p) => !p.id_visita || p.fecha >= hoyLocal());
  if (!visibles.length)
    return (
      <EstadoVacio
        icono={<IconoVisitas />}
        titulo="La agenda está vacía"
        detalle={onIrAPorVisitar ? "En «Por visitar», toca «Agendar» en las viviendas que vas a visitar y elige el día." : "Cuando un funcionario agende visitas, o se las agendes tú desde «Por visitar primero», aparecen aquí por día."}
        accion={
          onIrAPorVisitar && (
            <Boton variante="primario" tamano="s" onClick={onIrAPorVisitar}>
              Ver por visitar
            </Boton>
          )
        }
      />
    );
  const cuenta = (e: EstadoAgenda) => visibles.filter((p) => estadoDe(p) === e).length;
  const filtradas = filtro === "todas" ? visibles : visibles.filter((p) => estadoDe(p) === filtro);
  const dias = [...new Set(filtradas.map((p) => p.fecha))].sort();
  // En el calendario, sin elegir (o si el filtro dejó el día sin visitas): hoy si tiene, si no el próximo día con
  // visitas, o el último si todo quedó atrás.
  const dia = diaElegido && dias.includes(diaElegido) ? diaElegido : (dias.find((d) => d >= hoyLocal()) ?? dias[dias.length - 1] ?? null);
  const marcas = filtradas.reduce<Record<string, number>>((m, p) => ({ ...m, [p.fecha]: (m[p.fecha] ?? 0) + 1 }), {});

  const delDia = (d: string) => {
    const del = filtradas.filter((p) => p.fecha === d);
    const hechas = visibles.filter((p) => p.fecha === d && p.id_visita).length;
    const total = visibles.filter((p) => p.fecha === d).length;
    return (
      <section key={d} className="visitas__dia">
        <h4 className={d < hoyLocal() && hechas < total ? "visitas__dia-titulo visitas__dia-titulo--atrasada" : "visitas__dia-titulo"}>
          {nombreDia(d)} <span className="visitas__nota">· {numero(hechas)} de {numero(total)} hechas</span>
        </h4>
        <ul className="visitas__lista">
          {del.map((p) => {
            const inm = inmueblePorId.get(p.id_inmueble);
            const r = resultadoPorId.get(p.id_inmueble);
            const estado = estadoDe(p);
            return (
              <li key={p.id_programada}>
                <Tarjeta className={`visitas__tarjeta visitas__cita visitas__cita--${estado}${onRegistrar ? "" : " visitas__tarjeta--lado"}`}>
                  <div className="visitas__cuerpo">
                  <div className="visitas__cabecera">
                    <Chip color={COLOR_ESTADO[estado]} icono={ICONO_ESTADO[estado]}>
                      {ETIQUETA_ESTADO[estado]}
                    </Chip>
                    {r && <ChipNivel nivel={r.nivel} />}
                    {conFuncionario && <span className="visitas__quien">{p.funcionario}</span>}
                  </div>
                  <strong className="visitas__direccion">{inm?.direccion_aprox ?? p.id_inmueble}</strong>
                  <span className="visitas__sub">
                    {inm ? `${inm.barrio} · ` : ""}
                    {p.id_inmueble}
                    {p.programada_por !== p.funcionario ? ` · la agendó ${p.programada_por}` : ""}
                  </span>
                  </div>
                  {!p.id_visita && (
                    <div className={onRegistrar ? "visitas__acciones visitas__acciones--tres" : "visitas__acciones visitas__acciones--una"}>
                      {onRegistrar && inm && (
                        <BotonEnlace tamano="s" href={comoLlegar(inm.latitud, inm.longitud)} target="_blank" rel="noopener noreferrer">
                          Cómo llegar
                        </BotonEnlace>
                      )}
                      <Boton tamano="s" variante="fantasma" onClick={() => onQuitar(p)}>
                        Quitar
                      </Boton>
                      {onRegistrar && (
                        <Boton tamano="s" variante="primario" onClick={() => onRegistrar(p.id_inmueble)}>
                          Registrar visita
                        </Boton>
                      )}
                    </div>
                  )}
                </Tarjeta>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  const opcionFiltro = (valor: FiltroAgenda, etiqueta: string, n: number) => ({
    valor,
    etiqueta: (
      <>
        {etiqueta} <span className="visitas__cuenta">{numero(n)}</span>
      </>
    ),
  });

  return (
    <div className="visitas__agenda">
      <div className="visitas__agenda-barra">
        <Segmentado<ModoAgenda>
          etiqueta="Ver la agenda como"
          valor={modo}
          onCambio={setModo}
          opciones={[
            { valor: "lista", etiqueta: "Lista" },
            { valor: "calendario", etiqueta: "Calendario" },
          ]}
        />
        <Segmentado<FiltroAgenda>
          etiqueta="Filtrar la agenda"
          valor={filtro}
          onCambio={setFiltro}
          lleno
          opciones={[
            opcionFiltro("todas", "Todas", visibles.length),
            opcionFiltro("pendiente", "Pendientes", cuenta("pendiente")),
            ...(cuenta("atrasada") ? [opcionFiltro("atrasada", "Atrasadas", cuenta("atrasada"))] : []),
            opcionFiltro("hecha", "Hechas", cuenta("hecha")),
          ]}
        />
      </div>
      {!dias.length ? (
        <p className="visitas__nota">No hay visitas {filtro === "hecha" ? "hechas" : filtro === "atrasada" ? "atrasadas" : "pendientes"} en la agenda.</p>
      ) : modo === "lista" ? (
        dias.map(delDia)
      ) : (
        <div className="visitas__agenda-calendario ui-aparecer">
          {/* Solo se puede ir de la primera a la última fecha con visitas; los días sin visitas quedan en gris. */}
          <Calendario etiqueta="Días con visitas agendadas" valor={dia} onCambio={setDiaElegido} marcas={marcas} soloMarcados min={dias[0]} max={dias[dias.length - 1]} />
          {dia && delDia(dia)}
        </div>
      )}
    </div>
  );
}

function Registradas({ visitas, pendientes, conFuncionario, inmueblePorId, resultadoPorId, parametros, onIrAPorVisitar }: {
  visitas: Visita[] | null;
  pendientes: VisitaPendiente[];
  conFuncionario: boolean;
  inmueblePorId: Map<string, InmuebleMapa>;
  resultadoPorId: Map<string, ResultadoInmueble>;
  parametros: ParametrosModelo;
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
            : "Cuando el funcionario de campo registre una desde el celular aparece aquí, con el estado que vio, cómo cambia el riesgo de la vivienda y quién la hizo."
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
        const cambio = cambioObservado(inm, resultadoPorId.get(v.id_inmueble), v.estado_estructural, v.fecha, parametros);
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
              {cambio && <CambioRiesgo cambio={cambio} />}
              {v.observaciones && <p className="visitas__observaciones">{v.observaciones}</p>}
            </Tarjeta>
          </li>
        );
      })}
    </ul>
  );
}

function FormularioVisita({ inm, r, parametros, zona, funcionario, onCancelar, onGuardada }: {
  inm: InmuebleMapa;
  r: ResultadoInmueble | undefined;
  parametros: ParametrosModelo;
  zona: string;
  funcionario: string;
  onCancelar: () => void;
  onGuardada: (texto: string, tipo: "ok" | "info") => void;
}) {
  const [estado, setEstado] = useState<Estado | "">("");
  const [observaciones, setObservaciones] = useState("");
  const { errores, validarAhora } = useErroresEnVivo<{ estado?: string; observaciones?: string }>(() => {
    const err: { estado?: string; observaciones?: string } = {};
    if (!estado) err.estado = "Elige el estado que viste, o «No se pudo revisar».";
    if (observaciones.length > MAXIMO_OBSERVACIONES) err.observaciones = `Máximo ${numero(MAXIMO_OBSERVACIONES)} caracteres.`;
    return err;
  }, [estado, observaciones]);
  const [general, setGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const raiz = useRef<HTMLFormElement>(null);
  const observado = estado && estado !== "sin_revisar" ? estado : null;
  const cambio = cambioObservado(inm, r, observado, new Date().toISOString(), parametros);

  useEffect(() => {
    raiz.current?.scrollIntoView({ block: "start" });
  }, []);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const err = validarAhora();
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
      const res = await registrarVisita({ id_inmueble: inm.id_inmueble, estado_estructural: observado, observaciones: observaciones.trim() }, funcionario);
      const efecto = cambio && cambio.antes.nivel !== cambio.despues.nivel ? ` Con lo que viste, su riesgo pasaría de ${ETIQUETA_NIVEL[cambio.antes.nivel].toLowerCase()} a ${ETIQUETA_NIVEL[cambio.despues.nivel].toLowerCase()}.` : "";
      if ("visita" in res) onGuardada(`Visita guardada (${res.visita.id_visita}) en ${inm.direccion_aprox}.${efecto}`, "ok");
      else onGuardada(`Sin conexión: la visita a ${inm.direccion_aprox} quedó guardada en el celular y se envía sola cuando vuelva la señal.`, "info");
    } catch (err) {
      setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  };

  const imputado = inm.marcas.includes("estado_imputado") || !inm.estado_estructural;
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
          En los datos: {inm.material_predominante ?? "material sin dato"}
          {inm.marcas.includes("material_imputado") ? " (sin dato, se estimó)" : ""}, estado {inm.estado_estructural?.toLowerCase() ?? "sin dato"}
          {imputado ? " (sin dato, se estimó con la moda de la zona)" : ""}, {numero(inm.num_pisos)} piso{inm.num_pisos === 1 ? "" : "s"}.
        </span>
        <span className="visitas__sub">{inm.fecha_ultima_visita ? `Última visita: ${fechaLarga(inm.fecha_ultima_visita)}` : "Nunca visitado por Gestión del Riesgo"}</span>
      </Tarjeta>
      <div id="visita-estado">
        <Selector etiqueta="Estado estructural que viste" obligatorio valor={estado} onCambio={(v) => setEstado(v as Estado)} opciones={ESTADOS} todas="Elige el estado" error={errores.estado} />
      </div>
      {cambio && <CambioRiesgo cambio={cambio} />}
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
      <p className="visitas__nota">Planeación ve el riesgo con lo que observaste. El plan se recalcula con estos datos en la próxima carga.</p>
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
