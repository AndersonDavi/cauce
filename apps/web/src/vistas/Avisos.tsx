// Avisos: Cauce detecta (alertas de lluvia) y redacta el borrador; una persona de planeación lo revisa y lo aprueba con
// un clic. Si una alerta reciente no se revisa a tiempo, el aviso a toda la zona sale solo, y si resultó falso se aclara.
// A los hogares solo se les escribe si aceptaron recibir avisos, por el canal que prefieren, y siempre con aprobación.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { AlertaLluvia, CanalNotificacion, TipoAmenaza } from "@cauce/contrato";
import {
  AreaTexto,
  Aviso,
  Boton,
  BotonConfirmar,
  Cajon,
  CampoCasillas,
  Chip,
  cuentaRegresiva,
  DialogoConfirmar,
  enfocarPrimerError,
  Esqueleto,
  EstadoVacio,
  IconoAmenaza,
  IconoAvisos,
  InsigniaIA,
  numero,
  Segmentado,
  Selector,
  Tarjeta,
  useAhora,
  VistaPreviaCanal,
} from "../ui";
import { hogaresVigentesMock, MODO, type DatosApp } from "../api/cliente";
import { avisosLocales, conEnvioSinRevision, contextoDeZona, type BorradorAviso } from "../api/avisos";
import { useAvisos } from "../estado/avisos";
import { useCauce } from "../estado/cauce";
import { desglosePorCanal, destinatariosHogares, type EstadoAviso, type GrupoAviso } from "../avisos/grupos";
import { ETIQUETA_CANAL, mensajePara, type ContextoAviso } from "../avisos/plantillas";
import "./avisos.css";

type Pestana = "por_aprobar" | "enviados";

interface ZonaInfo {
  id_zona: string;
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
}

const fecha = (iso: string) => new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

const ESTADO: Record<EstadoAviso, { texto: string; color: string; ayuda: string }> = {
  borrador: { texto: "Por aprobar", color: "var(--senal-aviso)", ayuda: "Redactado, a la espera de que planeación lo apruebe." },
  aprobada: { texto: "En cola", color: "var(--senal-aviso)", ayuda: "Aprobado, en cola de envío." },
  simulada: { texto: "Simulada", color: "var(--apagado)", ayuda: "Aprobado y registrado, pero no salió ningún mensaje real: este canal se simula por ahora." },
  enviada: { texto: "Enviada", color: "var(--senal-ok)", ayuda: "Aprobada y enviada." },
  fallida: { texto: "Fallida", color: "var(--senal-alerta)", ayuda: "Se aprobó pero el envío falló." },
  descartada: { texto: "Descartada", color: "var(--tenue)", ayuda: "Un funcionario descartó el borrador: no se envió." },
};

/** Canales que sí salen de verdad en modo real; el resto se simula en la bandeja de salida. WhatsApp (Cloud API de
 *  Meta) sale de verdad solo en el aviso a toda la zona: a los hogares sigue simulado, sus teléfonos vienen enmascarados. */
const CANALES_REALES: CanalNotificacion[] = ["telegram", "correo"];
const esReal = (g: GrupoAviso, c: CanalNotificacion) => CANALES_REALES.includes(c) || (c === "whatsapp" && g.tipo === "alerta_zona");

/** Los avisos se mandan solo por WhatsApp, el canal que prefiere más de la mitad de los hogares (como en el servidor). */
const CANALES_AVISO: CanalNotificacion[] = ["whatsapp"];

const listaDeCanales = (canales: CanalNotificacion[]) => new Intl.ListFormat("es", { style: "long", type: "conjunction" }).format(canales.map((c) => ETIQUETA_CANAL[c]));

const hogaresTexto = (n: number) => `${numero(n)} ${n === 1 ? "hogar que aceptó avisos" : "hogares que aceptaron avisos"}`;

/** A quién llega el aviso, en palabras. */
function destinatarios(g: GrupoAviso): string {
  if (g.tipo === "alerta_zona") return "Toda la zona";
  return g.hogares !== null ? hogaresTexto(g.hogares) : "Hogares de la zona que aceptaron avisos";
}

function Canales({ g }: { g: GrupoAviso }) {
  return (
    <ul className="avisos__canales" aria-label="Canales">
      {g.canales.map((c) => (
        <li key={c}>
          <span className="ui-chip">
            {ETIQUETA_CANAL[c]}
            {g.tipo === "hogar" && g.hogares !== null && <strong className="avisos__cuenta">{numero(g.porCanal[c] ?? 0)}</strong>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function contextoDe(g: GrupoAviso, zona: ZonaInfo | undefined, alerta: AlertaLluvia | undefined, estacion: string | undefined): ContextoAviso {
  return {
    amenaza: zona?.tipo_amenaza ?? "inundacion",
    zona: zona?.nombre_zona ?? g.id_zona ?? "la zona",
    lluvia_mm_h: alerta?.lluvia_mm_h,
    umbral_mm_h: alerta?.umbral_mm_h,
    estacion,
    destino: g.tipo === "hogar" ? "hogar" : "zona",
  };
}

function NombreZona({ zona, id }: { zona?: ZonaInfo; id: string | null }) {
  return (
    <span className="avisos__zona">
      {zona && <IconoAmenaza tipo={zona.tipo_amenaza} tamano={20} titulo />}
      <strong>{zona?.nombre_zona ?? id ?? "Sin zona"}</strong>
      {zona && <span className="avisos__sub">{zona.id_zona}</span>}
    </span>
  );
}

// ---------- Borrador por aprobar ----------

function TarjetaBorrador({ g, zona, alerta, estacion, puedeAprobar, usuario, ocupado, onAprobar, onDescartar, error }: {
  g: GrupoAviso;
  zona?: ZonaInfo;
  alerta?: AlertaLluvia;
  estacion?: string;
  puedeAprobar: boolean;
  usuario: string;
  ocupado: boolean;
  onAprobar: (mensaje: string) => void;
  onDescartar: () => void;
  error?: string;
}) {
  const [texto, setTexto] = useState(g.mensaje);
  const ctx = contextoDe(g, zona, alerta, estacion);
  const reales = g.canales.filter((c) => esReal(g, c));
  const simulados = g.canales.filter((c) => !esReal(g, c));
  const pregunta = (
    <>
      ¿Aprobar y enviar a <strong>{destinatarios(g).toLowerCase()}</strong> por {listaDeCanales(g.canales)}? Quedará registrado a nombre de {usuario}.{" "}
      {MODO === "mock"
        ? "Con los datos de ejemplo es una simulación: no sale ningún mensaje real."
        : simulados.length
          ? `${listaDeCanales(simulados)} se simula${simulados.length > 1 ? "n" : ""} por ahora${reales.length ? `; ${listaDeCanales(reales)} sale de verdad` : ""}.`
          : ""}
    </>
  );
  return (
    <Tarjeta className="avisos__tarjeta ui-aparecer">
      <header className="avisos__cab">
        <NombreZona zona={zona} id={g.id_zona} />
        <InsigniaIA fuente={g.fuente_texto} />
      </header>

      {g.sale_solo && <SaleSolo cuando={g.sale_solo} />}

      <div className="avisos__origen">
        {g.origen === "alerta_lluvia" ? (
          <>
            <Chip color="var(--senal-alerta)">{alerta?.simulada ? "Simulacro de lluvia" : "Alerta de lluvia"}</Chip>
            <span>
              {alerta ? (
                <>
                  <strong>{String(alerta.lluvia_mm_h).replace(".", ",")} mm/h</strong> frente a un umbral de {String(alerta.umbral_mm_h).replace(".", ",")} mm/h
                  {estacion ? ` · ${estacion}` : ""} · {fecha(alerta.fecha_hora.replace(" ", "T"))}
                </>
              ) : (
                <>Una estación pasó el umbral de lluvia de la zona · {fecha(g.fecha)}</>
              )}
            </span>
          </>
        ) : (
          <>
            <Chip color="var(--apagado)">Aviso manual</Chip>
            <span>Redactado el {fecha(g.fecha)}</span>
          </>
        )}
      </div>

      <dl className="avisos__datos">
        <div>
          <dt>Destinatarios</dt>
          <dd>{destinatarios(g)}</dd>
          {g.muestra.length > 0 && (
            <dd className="avisos__sub">
              {g.muestra.join(" · ")}
              {g.hogares !== null && g.hogares > g.muestra.length ? ` y ${numero(g.hogares - g.muestra.length)} más` : ""}
            </dd>
          )}
        </div>
        <div>
          <dt>Canales</dt>
          <dd>
            <Canales g={g} />
          </dd>
        </div>
      </dl>

      <AreaTexto
        etiqueta="Mensaje"
        obligatorio
        filas={4}
        valor={texto}
        onCambio={setTexto}
        disabled={!puedeAprobar}
        ayuda={puedeAprobar ? "Puedes corregir el texto: cada canal lo muestra de inmediato abajo." : undefined}
      />
      <div className="avisos__previas">
        {g.canales.map((c) => (
          <VistaPreviaCanal key={c} canal={c} texto={texto} contexto={ctx} />
        ))}
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {puedeAprobar && (
        <div className="avisos__acciones">
          <BotonConfirmar etiqueta="Aprobar y enviar" confirmar="Sí, aprobar y enviar" pregunta={pregunta} onConfirmar={() => onAprobar(texto)} deshabilitado={!texto.trim()} ocupado={ocupado} />
          <Boton variante="fantasma" onClick={onDescartar} disabled={ocupado}>
            Descartar
          </Boton>
        </div>
      )}
    </Tarjeta>
  );
}

/** Cuenta regresiva de un borrador que sale solo a toda la zona si nadie lo revisa. */
function SaleSolo({ cuando }: { cuando: string }) {
  const ahora = useAhora(1000);
  const falta = Date.parse(cuando) - ahora;
  return (
    <Aviso tipo="error">
      {falta > 0 ? (
        <>
          <strong>Sale solo a toda la zona en {cuentaRegresiva(falta)}</strong> si nadie lo aprueba ni lo descarta. En una emergencia, esperar es peor que un
          falso positivo: si resulta falso, se aclara desde Enviados.
        </>
      ) : (
        <strong>Saliendo a toda la zona: nadie lo revisó a tiempo.</strong>
      )}
    </Aviso>
  );
}

// ---------- Fila de la lista de borradores ----------

function FilaBorrador({ g, zona, alerta, elegida, onElegir }: { g: GrupoAviso; zona?: ZonaInfo; alerta?: AlertaLluvia; elegida: boolean; onElegir: () => void }) {
  const ahora = useAhora(1000, !!g.sale_solo);
  return (
    <li>
      <button type="button" className="avisos__item" aria-current={elegida} onClick={onElegir}>
        <span className="avisos__item-cab">
          {zona && <IconoAmenaza tipo={zona.tipo_amenaza} tamano={16} titulo />}
          <strong>{zona?.nombre_zona ?? g.id_zona ?? "Sin zona"}</strong>
        </span>
        <span className="avisos__item-pie">
          {g.origen === "alerta_lluvia" ? (
            <span className="avisos__item-alerta">
              {alerta?.simulada ? "Simulacro · " : ""}
              {alerta ? `Lluvia ${String(alerta.lluvia_mm_h).replace(".", ",")} mm/h` : "Alerta de lluvia"}
            </span>
          ) : (
            <span>Aviso manual</span>
          )}
          <span>· {destinatarios(g)}</span>
        </span>
        {g.sale_solo && <span className="avisos__item-cuenta">Sale solo en {cuentaRegresiva(Date.parse(g.sale_solo) - ahora)}</span>}
      </button>
    </li>
  );
}

// ---------- Historial ----------

function FilaHistorial({ g, zona, puedeAclarar, ocupado, onAclarar }: { g: GrupoAviso; zona?: ZonaInfo; puedeAclarar: boolean; ocupado: boolean; onAclarar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [aclarando, setAclarando] = useState(false);
  // Se aclara un aviso a toda la zona que ya salió (enviado o simulado), una sola vez, y nunca una aclaración.
  const aclarable = puedeAclarar && g.tipo === "alerta_zona" && (g.estado === "enviada" || g.estado === "simulada") && g.origen !== "aclaracion" && !g.aclarado_por;
  // El mensaje se recorta a dos líneas; "Ver todo" solo aparece si de verdad quedó recortado.
  const texto = useRef<HTMLParagraphElement>(null);
  const [recortado, setRecortado] = useState(false);
  useLayoutEffect(() => {
    const p = texto.current;
    if (!p || abierto) return;
    const medir = () => setRecortado(p.scrollHeight > p.clientHeight + 1);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(p);
    return () => ro.disconnect();
  }, [abierto, g.mensaje]);
  const e = ESTADO[g.estado];
  const descartada = g.estado === "descartada";
  return (
    <li className="avisos__fila ui-aparecer">
      <div className="avisos__fila-cab">
        <span title={e.ayuda}>
          <Chip color={e.color}>{e.texto}</Chip>
        </span>
        <NombreZona zona={zona} id={g.id_zona} />
        <span className="avisos__sub avisos__fila-cuando">{fecha(descartada ? (g.fecha_descarte ?? g.fecha) : (g.fecha_aprobacion ?? g.fecha))}</span>
      </div>
      <p ref={texto} className={abierto ? "avisos__mensaje" : "avisos__mensaje avisos__mensaje--corto"}>
        {g.mensaje}
      </p>
      {(recortado || abierto) && (
        <button type="button" className="avisos__mas" onClick={() => setAbierto(!abierto)}>
          {abierto ? "Ver menos" : "Ver todo el mensaje"}
        </button>
      )}
      <div className="avisos__fila-pie">
        <Canales g={g} />
        <span className="avisos__sub">
          {destinatarios(g)}
          {g.muestra.length > 0 && ` (${g.muestra.join(" · ")}${g.hogares !== null && g.hogares > g.muestra.length ? ` y ${numero(g.hogares - g.muestra.length)} más` : ""})`}
        </span>
        <span className="avisos__sub">
          {descartada ? `Descartado por ${g.descartada_por ?? "—"}` : g.sin_revision ? "Salió solo: nadie lo revisó a tiempo" : g.aprobada_por ? `Aprobado por ${g.aprobada_por}` : "Sin aprobación registrada"}
          {g.origen === "alerta_lluvia" ? " · alerta de lluvia" : g.origen === "aclaracion" ? " · aclaración de un aviso anterior" : " · aviso manual"}
          {g.aclarado_por ? " · ya se aclaró" : ""}
        </span>
      </div>
      {aclarable && (
        <div className="avisos__fila-acciones">
          <Boton tamano="s" onClick={() => setAclarando(true)} disabled={ocupado}>
            {ocupado ? "Enviando aclaración…" : "Era falso: enviar aclaración"}
          </Boton>
        </div>
      )}
      <DialogoConfirmar
        abierto={aclarando}
        titulo="Enviar aclaración"
        confirmar="Sí, enviar aclaración"
        ocupado={ocupado}
        onCerrar={() => setAclarando(false)}
        onConfirmar={() => {
          setAclarando(false);
          onAclarar();
        }}
      >
        Se manda a <strong>toda la zona {zona?.nombre_zona ?? g.id_zona}</strong>, por {listaDeCanales(g.canales)}, un mensaje que levanta esta alerta: «se levanta
        la alerta… el aviso anterior no se confirmó». Queda registrado a tu nombre.
      </DialogoConfirmar>
    </li>
  );
}

// ---------- Nuevo aviso ----------

type Errores = Partial<Record<"zona" | "canales" | "mensaje", string>>;

function FormularioAviso({ datos, zonas, onCrear, onCancelar }: {
  datos: DatosApp;
  zonas: ZonaInfo[];
  onCrear: (b: BorradorAviso) => Promise<void>;
  onCancelar: () => void;
}) {
  const [tipo, setTipo] = useState<BorradorAviso["tipo"]>("alerta_zona");
  const [idZona, setIdZona] = useState("");
  const [canales, setCanales] = useState<CanalNotificacion[]>(CANALES_AVISO);
  const [mensaje, setMensaje] = useState("");
  const [editado, setEditado] = useState(false);
  // Tras el primer intento de crear, los errores se recalculan en vivo: desaparecen en cuanto el campo queda bien.
  const [intento, setIntento] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | undefined>();
  const formulario = useRef<HTMLFormElement>(null);

  const permitidos = CANALES_AVISO;
  const elegidos = canales.filter((c) => permitidos.includes(c));
  const zona = zonas.find((z) => z.id_zona === idZona);
  const ctx = useMemo(() => (idZona ? contextoDeZona(datos, idZona, tipo === "hogar" ? "hogar" : "zona") : null), [datos, idZona, tipo]);

  // Mientras no se haya tocado el texto, sigue a la plantilla de la zona, el destino y los canales.
  useEffect(() => {
    if (!editado) setMensaje(ctx ? mensajePara(ctx, elegidos) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, elegidos.join(","), editado]);

  // Con datos de ejemplo el navegador conoce los hogares; en real los elige el servidor.
  const hogares = useMemo(
    () => (MODO === "mock" && tipo === "hogar" && idZona ? destinatariosHogares(idZona, hogaresVigentesMock(), datos.inmuebles, elegidos) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tipo, idZona, datos.inmuebles, elegidos.join(",")],
  );

  // Tras un envío con errores, el foco va al primer campo inválido (cuando ya se pintó).
  useEffect(() => {
    if (intento) enfocarPrimerError(formulario.current);
  }, [intento]);

  const errores: Errores = {};
  if (intento) {
    if (!idZona) errores.zona = "Elige la zona.";
    if (!elegidos.length) errores.canales = "Elige al menos un canal.";
    else if (hogares && hogares.length === 0) errores.canales = "Ningún hogar de esta zona aceptó avisos por esos canales.";
    if (!mensaje.trim()) errores.mensaje = "Escribe el mensaje.";
  }
  const hayErrores = !idZona || !elegidos.length || (hogares !== null && hogares.length === 0) || !mensaje.trim();

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setFallo(undefined);
    if (hayErrores) {
      setIntento((n) => n + 1);
      return;
    }
    setEnviando(true);
    try {
      await onCrear({ tipo, id_zona: idZona, canales: elegidos, mensaje: mensaje.trim() });
    } catch (x) {
      setFallo(x instanceof Error ? x.message : String(x));
      setEnviando(false);
    }
  };

  return (
    <form ref={formulario} className="avisos__form" onSubmit={(e) => void enviar(e)} noValidate>
      <p className="avisos__sub">El aviso queda como borrador en «Por aprobar»: no sale hasta que alguien de planeación lo apruebe.</p>

      <div className="ui-campo">
        <span className="ui-campo__etiqueta">A quién va</span>
        <Segmentado<BorradorAviso["tipo"]>
          etiqueta="A quién va"
          lleno
          valor={tipo}
          onCambio={setTipo}
          opciones={[
            { valor: "alerta_zona", etiqueta: "Toda la zona" },
            { valor: "hogar", etiqueta: "Hogares de la zona" },
          ]}
        />
        <span className="avisos__sub">
          {tipo === "alerta_zona"
            ? "Una alerta general para quienes viven en la zona, sin lista de personas."
            : "Solo a los hogares que aceptaron recibir avisos, por el canal que prefieren."}
        </span>
      </div>

      <Selector
        etiqueta="Zona"
        obligatorio
        valor={idZona}
        todas="Elige una zona"
        onCambio={setIdZona}
        opciones={zonas.map((z) => ({ valor: z.id_zona, etiqueta: `${z.id_zona} · ${z.nombre_zona}`, icono: <IconoAmenaza tipo={z.tipo_amenaza} tamano={18} /> }))}
        error={errores.zona}
      />

      <CampoCasillas<CanalNotificacion>
        etiqueta={tipo === "hogar" ? "Canal (hogares que prefieren WhatsApp)" : "Canal"}
        obligatorio
        opciones={permitidos.map((c) => ({ valor: c, etiqueta: ETIQUETA_CANAL[c] }))}
        valor={elegidos}
        onCambio={setCanales}
        error={errores.canales}
      />

      {tipo === "hogar" &&
        idZona &&
        (hogares ? (
          <Aviso tipo={hogares.length ? "info" : "error"}>
            {hogares.length
              ? `Recibirían el aviso ${hogaresTexto(hogares.length)}: ${Object.entries(desglosePorCanal(hogares))
                  .map(([c, n]) => `${ETIQUETA_CANAL[c as CanalNotificacion]} ${n}`)
                  .join(", ")}. Los teléfonos se ven enmascarados.`
              : "Ningún hogar de esta zona aceptó avisos por esos canales."}
          </Aviso>
        ) : (
          <Aviso>El servidor elige los hogares de la zona que aceptaron recibir avisos; aquí nunca se ven sus datos.</Aviso>
        ))}

      <AreaTexto
        etiqueta="Mensaje"
        obligatorio
        filas={6}
        valor={mensaje}
        placeholder={idZona ? "Escribe el aviso" : "Elige la zona y el mensaje se rellena solo"}
        onCambio={(v) => {
          setMensaje(v);
          setEditado(true);
        }}
        error={errores.mensaje}
        ayuda={
          <span className="avisos__ayuda-texto">
            <InsigniaIA fuente="plantilla" />
            {editado && ctx && (
              <button type="button" className="avisos__mas" onClick={() => setEditado(false)}>
                Volver a la plantilla
              </button>
            )}
          </span>
        }
      />

      {ctx && elegidos.length > 0 && (
        <div className="avisos__previas avisos__previas--form">
          {elegidos.map((c) => (
            <VistaPreviaCanal key={c} canal={c} texto={mensaje} contexto={ctx} />
          ))}
        </div>
      )}
      {zona && elegidos.length === 0 && <p className="avisos__sub">Elige un canal para ver cómo se vería.</p>}

      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      <div className="avisos__acciones">
        <Boton variante="primario" type="submit" disabled={enviando}>
          {enviando ? "Creando…" : "Crear borrador"}
        </Boton>
        <Boton variante="fantasma" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

// ---------- Vista ----------

export function Avisos() {
  const c = useCauce();
  const usuario = c.perfil?.nombre ?? (c.sesion?.usuario || "Usuario de prueba");
  const a = useAvisos(c.datos, usuario);
  const [pestana, setPestana] = useState<Pestana>("por_aprobar");
  const [nuevo, setNuevo] = useState(false);
  const [resultado, setResultado] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  // Con la API, pero sin rutas de avisos todavía: la bandeja vive en este navegador y se dice.
  const [locales, setLocales] = useState(false);
  // Simulacro y aclaraciones: solo con la API (el envío sin revisión corre en el servidor).
  const [conServidor, setConServidor] = useState(false);
  useEffect(() => {
    void avisosLocales().then(setLocales);
    void conEnvioSinRevision().then(setConServidor);
  }, []);
  const [simulando, setSimulando] = useState(false);
  const [zonaSimulacro, setZonaSimulacro] = useState("");
  const [enviandoSimulacro, setEnviandoSimulacro] = useState(false);
  const [errorGrupo, setErrorGrupo] = useState<{ clave: string; texto: string } | null>(null);
  // Borrador abierto a la derecha (lista y detalle, como una bandeja de correo).
  const [elegido, setElegido] = useState<string | null>(null);
  // Solo planeación aprueba: los demás roles ven la bandeja, sin acciones.
  const puedeAprobar = c.sesion?.rol === "planeacion" || c.sesion?.rol === "superadmin";

  const zonas = useMemo(() => {
    const m = new Map<string, ZonaInfo>();
    for (const f of c.datos?.zonas.features ?? []) {
      const p = f.properties;
      if (p.elemento === "zona" && !m.has(p.id_zona)) m.set(p.id_zona, { id_zona: p.id_zona, nombre_zona: p.nombre_zona, tipo_amenaza: p.tipo_amenaza });
    }
    return m;
  }, [c.datos]);
  const listaZonas = useMemo(() => [...zonas.values()].sort((x, y) => x.id_zona.localeCompare(y.id_zona)), [zonas]);
  const alertaPorId = useMemo(() => new Map(a.alertas.map((x) => [x.id_alerta, x])), [a.alertas]);
  const nombreEstacion = (id: string | undefined) => c.datos?.estaciones.find((e) => e.id_estacion === id)?.nombre;

  const porAprobar = useMemo(() => a.grupos.filter((g) => g.estado === "borrador").sort((x, y) => y.fecha.localeCompare(x.fecha)), [a.grupos]);
  const enviados = useMemo(
    () => a.grupos.filter((g) => g.estado !== "borrador").sort((x, y) => (y.fecha_descarte ?? y.fecha_aprobacion ?? y.fecha).localeCompare(x.fecha_descarte ?? x.fecha_aprobacion ?? x.fecha)),
    [a.grupos],
  );

  const aprobar = async (g: GrupoAviso, mensaje: string) => {
    setErrorGrupo(null);
    try {
      await a.aprobar(g, mensaje);
      setResultado({ tipo: "ok", texto: MODO === "mock" ? "Aviso aprobado y registrado a tu nombre. Con los datos de ejemplo se simuló: no salió ningún mensaje real." : "Aviso aprobado y registrado a tu nombre." });
    } catch (e) {
      setErrorGrupo({ clave: g.clave, texto: e instanceof Error ? e.message : String(e) });
    }
  };
  const descartar = async (g: GrupoAviso) => {
    setErrorGrupo(null);
    try {
      await a.descartar(g);
      setResultado({ tipo: "ok", texto: "Borrador descartado. Queda anotado en el historial." });
    } catch (e) {
      setErrorGrupo({ clave: g.clave, texto: e instanceof Error ? e.message : String(e) });
    }
  };

  const simular = async () => {
    setEnviandoSimulacro(true);
    try {
      const alerta = await a.simular(zonaSimulacro);
      setSimulando(false);
      setPestana("por_aprobar");
      setElegido(null);
      setResultado({ tipo: "ok", texto: `Simulacro en ${zonas.get(alerta.id_zona)?.nombre_zona ?? alerta.id_zona}: ${String(alerta.lluvia_mm_h).replace(".", ",")} mm/h. El aviso queda por aprobar y sale solo si nadie lo revisa a tiempo.` });
    } catch (e) {
      setSimulando(false);
      setResultado({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setEnviandoSimulacro(false);
    }
  };
  const aclarar = async (g: GrupoAviso) => {
    try {
      await a.aclarar(g);
      setResultado({ tipo: "ok", texto: "Aclaración enviada a toda la zona y registrada a tu nombre." });
    } catch (e) {
      setResultado({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    }
  };

  const botonNuevo = puedeAprobar && (
    <Boton variante="primario" onClick={() => setNuevo(true)}>
      Nuevo aviso
    </Boton>
  );

  return (
    <div className="avisos">
      <div className="avisos__contenido">
        <div className="avisos__barra">
          <Segmentado<Pestana>
            etiqueta="Avisos"
            valor={pestana}
            onCambio={(p) => {
              setPestana(p);
              setResultado(null);
            }}
            opciones={[
              { valor: "por_aprobar", etiqueta: `Por aprobar (${porAprobar.length})` },
              { valor: "enviados", etiqueta: `Enviados (${enviados.length})` },
            ]}
          />
          <div className="avisos__barra-acciones">
            {MODO === "mock" && puedeAprobar && (
              <Boton variante="fantasma" tamano="s" onClick={() => void a.reiniciarMock()} title="Vuelve a los borradores de ejemplo de la lluvia de septiembre">
                Restablecer ejemplo
              </Boton>
            )}
            {conServidor && puedeAprobar && (
              <Boton tamano="s" onClick={() => setSimulando(true)} title="Lluvia sobre el umbral de una zona, ahora, para practicar el aviso">
                Simular aguacero
              </Boton>
            )}
            {botonNuevo}
          </div>
        </div>

        <p className="avisos__politica" data-guia="avisos-politica">
          Cauce detecta la lluvia y redacta el aviso; planeación lo aprueba, corrige o descarta, y queda anotado quién y cuándo.{" "}
          {conServidor ? (
            <>
              <strong>Si una alerta reciente no se revisa a tiempo, el aviso a toda la zona sale solo</strong>, y si resulta falso se aclara.{" "}
            </>
          ) : null}
          A los hogares, solo con aprobación y si aceptaron avisos; teléfonos enmascarados.
        </p>
        {!puedeAprobar && <Aviso>Solo planeación puede aprobar, descartar y crear avisos. Tu rol puede ver la bandeja.</Aviso>}
        {resultado && <Aviso tipo={resultado.tipo}>{resultado.texto}</Aviso>}
        {locales && <Aviso>La API todavía no tiene avisos: la bandeja funciona en este navegador, con los datos vigentes, y no envía nada.</Aviso>}

        {a.error ? (
          <Aviso tipo="error">No se pudieron cargar los avisos: {a.error}</Aviso>
        ) : a.cargando || !c.datos ? (
          <div className="avisos__lista" aria-busy>
            {[0, 1].map((i) => (
              <Tarjeta key={i} className="avisos__tarjeta">
                <Esqueleto alto={22} ancho="55%" />
                <Esqueleto alto={14} ancho="80%" />
                <Esqueleto alto={84} />
                <div className="avisos__previas">
                  <Esqueleto alto={96} />
                  <Esqueleto alto={96} />
                </div>
                <Esqueleto alto={36} ancho={180} />
              </Tarjeta>
            ))}
          </div>
        ) : pestana === "por_aprobar" ? (
          porAprobar.length === 0 ? (
            <EstadoVacio
              icono={<IconoAvisos />}
              titulo="No hay avisos por aprobar"
              detalle="Cuando la lluvia pase el umbral de una zona, Cauce deja aquí un borrador listo para revisar. También puedes redactar uno a mano."
              accion={botonNuevo || undefined}
            />
          ) : (
            (() => {
              const g = porAprobar.find((x) => x.clave === elegido) ?? porAprobar[0]!;
              const alerta = g.id_alerta ? alertaPorId.get(g.id_alerta) : undefined;
              return (
                <div className="avisos__bandeja">
                  <ul className="avisos__items" aria-label="Borradores por aprobar" data-guia="avisos-lista">
                    {porAprobar.map((x) => (
                      <FilaBorrador
                        key={x.clave}
                        g={x}
                        zona={x.id_zona ? zonas.get(x.id_zona) : undefined}
                        alerta={x.id_alerta ? alertaPorId.get(x.id_alerta) : undefined}
                        elegida={x.clave === g.clave}
                        onElegir={() => setElegido(x.clave)}
                      />
                    ))}
                  </ul>
                  <div data-guia="avisos-borrador">
                    <TarjetaBorrador
                      key={g.clave}
                      g={g}
                      zona={g.id_zona ? zonas.get(g.id_zona) : undefined}
                      alerta={alerta}
                      estacion={nombreEstacion(alerta?.id_estacion)}
                      puedeAprobar={puedeAprobar}
                      usuario={usuario}
                      ocupado={a.ocupados.has(g.clave)}
                      onAprobar={(m) => void aprobar(g, m)}
                      onDescartar={() => void descartar(g)}
                      error={errorGrupo?.clave === g.clave ? errorGrupo.texto : undefined}
                    />
                  </div>
                </div>
              );
            })()
          )
        ) : enviados.length === 0 ? (
          <EstadoVacio icono={<IconoAvisos />} titulo="Todavía no hay avisos enviados" detalle="Aquí queda el historial: qué se aprobó, a quién iba, quién lo aprobó y cuándo, y lo que se descartó." />
        ) : (
          <Tarjeta className="avisos__historial">
            <ul>
              {enviados.map((g) => (
                <FilaHistorial
                  key={g.clave}
                  g={g}
                  zona={g.id_zona ? zonas.get(g.id_zona) : undefined}
                  puedeAclarar={conServidor && puedeAprobar}
                  ocupado={a.ocupados.has(g.clave)}
                  onAclarar={() => void aclarar(g)}
                />
              ))}
            </ul>
          </Tarjeta>
        )}
      </div>

      <DialogoConfirmar
        abierto={simulando}
        titulo="Simular aguacero"
        confirmar="Simular"
        deshabilitado={!zonaSimulacro}
        ocupado={enviandoSimulacro}
        onCerrar={() => setSimulando(false)}
        onConfirmar={() => void simular()}
      >
        <p>La estación de la zona marcará ahora 1,4 veces su umbral de lluvia. Queda la alerta y el borrador del aviso, que sale solo si nadie lo revisa a tiempo.</p>
        <Selector
          etiqueta="Zona"
          obligatorio
          todas={null}
          valor={zonaSimulacro}
          onCambio={setZonaSimulacro}
          opciones={listaZonas.filter((z) => z.tipo_amenaza !== "incendio_forestal").map((z) => ({ valor: z.id_zona, etiqueta: `${z.nombre_zona} (${z.id_zona})`, icono: <IconoAmenaza tipo={z.tipo_amenaza} tamano={16} /> }))}
        />
      </DialogoConfirmar>

      <Cajon abierto={nuevo && puedeAprobar && !!c.datos} titulo="Nuevo aviso" onCerrar={() => setNuevo(false)}>
        {c.datos && (
          <FormularioAviso
            datos={c.datos}
            zonas={listaZonas}
            onCancelar={() => setNuevo(false)}
            onCrear={async (b) => {
              await a.crear(b);
              setNuevo(false);
              setPestana("por_aprobar");
              setResultado({ tipo: "ok", texto: "Borrador creado. Revísalo y apruébalo cuando esté listo." });
            }}
          />
        )}
      </Cajon>
    </div>
  );
}
