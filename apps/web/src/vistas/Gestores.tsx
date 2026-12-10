// Cuentas de gestores, solo para el superadministrador (con la API). Crea la cuenta con nombre, correo y rol; al correo
// llega un enlace para que el gestor elija su clave (vistas/Invitacion.tsx). Mientras no la elija, la cuenta no ingresa.

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { Gestor, RolGestor } from "@cauce/contrato";
import { Aviso, Boton, CampoTexto, Chip, COLOR_ESTADO_CUENTA, Comprobacion, DialogoConfirmar, Esqueleto, IconoEditar, Segmentado, Selector, Tarjeta, fechaLarga, numero } from "../ui";
import { useCauce } from "../estado/cauce";
import { cambiarRolGestor, desactivarGestor, ErrorGestores, invitarGestor, listarGestores, reactivarGestor, reenviarInvitacion } from "../api/gestores";
import "./gestores.css";

const ROLES: { valor: RolGestor; etiqueta: string }[] = [
  { valor: "planeacion", etiqueta: "Planeación" },
  { valor: "campo", etiqueta: "Funcionario de campo" },
  { valor: "admin_datos", etiqueta: "Administrador de datos" },
];
const ETIQUETA_ROL: Record<string, string> = { ...Object.fromEntries(ROLES.map((r) => [r.valor, r.etiqueta])), superadmin: "Superadministrador" };

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Errores = Partial<Record<"nombre" | "correo" | "rol", string>>;

const ESTADO: Record<Gestor["estado"], string> = { activo: "Activa", invitado: "Esperando su clave", desactivada: "Sin acceso" };

export function Gestores() {
  const yo = useCauce().perfil?.id_usuario;
  const [gestores, setGestores] = useState<Gestor[] | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  // Cambiar el rol y quitar el acceso se confirman en una ventana: nada cambia con un solo clic.
  const [accion, setAccion] = useState<{ tipo: "rol" | "quitar" | "devolver"; g: Gestor } | null>(null);
  const [rolNuevo, setRolNuevo] = useState<RolGestor | "">("");
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [reenviando, setReenviando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setGestores(await listarGestores());
      setErrorLista(null);
    } catch (e) {
      setErrorLista(e instanceof Error ? e.message : String(e));
      setGestores([]);
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const reenviar = async (g: Gestor) => {
    setReenviando(g.id_usuario);
    setAviso(null);
    try {
      await reenviarInvitacion(g.id_usuario);
      setAviso({ tipo: "ok", texto: `Se envió un enlace nuevo a ${g.correo}. El anterior ya no sirve.` });
      await cargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setReenviando(null);
    }
  };

  /** Cambia el rol o el acceso de una cuenta y actualiza la lista con lo que responde la API. */
  const cambiar = async (g: Gestor, accion: () => Promise<Gestor>, texto: (g: Gestor) => string) => {
    setCambiando(g.id_usuario);
    setAviso(null);
    try {
      const nuevo = await accion();
      setGestores((l) => l?.map((x) => (x.id_usuario === nuevo.id_usuario ? nuevo : x)) ?? null);
      setAviso({ tipo: "ok", texto: texto(nuevo) });
    } catch (e) {
      setAviso({ tipo: "error", texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setCambiando(null);
      setAccion(null);
    }
  };

  const correosUsados = useMemo(() => gestores?.map((g) => g.correo.toLowerCase()) ?? null, [gestores]);

  // Buscar por nombre o correo y filtrar por estado: con muchas cuentas, la lista se recorre rápido.
  const [buscar, setBuscar] = useState("");
  const [filtro, setFiltro] = useState<"todas" | Gestor["estado"]>("todas");
  const cuantas = (e: Gestor["estado"]) => gestores?.filter((g) => g.estado === e).length ?? 0;
  const visibles = useMemo(() => {
    const t = buscar
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "");
    const sinTildes = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    return (gestores ?? []).filter((g) => (filtro === "todas" || g.estado === filtro) && (!t || sinTildes(g.nombre).includes(t) || g.correo.toLowerCase().includes(t)));
  }, [gestores, buscar, filtro]);

  return (
    <div className="gestores">
      <div className="gestores__contenido">
        <div>
          <h2 className="gestores__titulo">Cuentas de gestores</h2>
          <p className="gestores__nota">
            Crea la cuenta con el correo de la persona: le llega un enlace para elegir su clave. El enlace vence en 48 horas y sirve una sola vez; mientras no elija la clave, la cuenta no puede entrar.
          </p>
        </div>

        {/* Dos columnas: el formulario a un lado (fijo al bajar) y la lista al otro. En angosto, una sola. */}
        <div className="gestores__columnas">
        <aside className="gestores__lado">
        <NuevaCuenta
          correosUsados={correosUsados}
          onCreada={(g) => {
            setAviso({ tipo: "ok", texto: `Cuenta creada para ${g.nombre}. Le llegó a ${g.correo} el enlace para elegir su clave.` });
            void cargar();
          }}
        />
        </aside>

        <section className="gestores__lista-seccion" aria-label="Cuentas">
          {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
          {errorLista && <Aviso tipo="error">{errorLista}</Aviso>}
          <div className="gestores__herramientas">
            <CampoTexto id="gestores-buscar" etiqueta="Buscar" valor={buscar} onCambio={setBuscar} placeholder="Nombre o correo" autoComplete="off" />
            <Segmentado<"todas" | Gestor["estado"]>
              etiqueta="Filtrar por estado"
              valor={filtro}
              onCambio={setFiltro}
              opciones={[
                { valor: "todas", etiqueta: `Todas (${numero(gestores?.length ?? 0)})` },
                { valor: "activo", etiqueta: `Activas (${numero(cuantas("activo"))})` },
                { valor: "invitado", etiqueta: `Esperando clave (${numero(cuantas("invitado"))})` },
                { valor: "desactivada", etiqueta: `Sin acceso (${numero(cuantas("desactivada"))})` },
              ]}
            />
          </div>
          {!gestores ? (
            <Esqueleto alto={140} />
          ) : gestores.length === 0 ? (
            <p className="gestores__nota">Todavía no hay cuentas.</p>
          ) : visibles.length === 0 ? (
            <p className="gestores__nota">Ninguna cuenta coincide con la búsqueda o el filtro.</p>
          ) : (
            <ul className="gestores__lista">
              {visibles.map((g) => (
                <li key={g.id_usuario}>
                  <Tarjeta className={g.estado === "desactivada" ? "gestores__tarjeta gestores__tarjeta--sin-acceso" : "gestores__tarjeta"}>
                    <div className="gestores__datos">
                      <strong>{g.nombre}</strong>
                      <span className="gestores__nota">{g.correo}</span>
                      <span className="gestores__rol">
                        {ETIQUETA_ROL[g.rol] ?? g.rol}
                        {/* El rol de otro superadministrador, el propio o el de una cuenta sin acceso no se cambian (lo dice la API). */}
                        {g.rol !== "superadmin" && g.id_usuario !== yo && g.estado !== "desactivada" && (
                          <Boton
                            tamano="s"
                            variante="fantasma"
                            className="gestores__editar"
                            aria-label={`Cambiar el rol de ${g.nombre}`}
                            title="Cambiar el rol"
                            onClick={() => {
                              setRolNuevo(g.rol as RolGestor);
                              setAccion({ tipo: "rol", g });
                            }}
                          >
                            <IconoEditar />
                          </Boton>
                        )}
                      </span>
                    </div>
                    <div className="gestores__estado">
                      <Chip color={COLOR_ESTADO_CUENTA[g.estado]}>{ESTADO[g.estado]}</Chip>
                      {g.estado === "invitado" && g.invitacion_vence && <span className="gestores__nota">El enlace vence el {fechaHora(g.invitacion_vence)}</span>}
                      {g.estado === "invitado" && (
                        <Boton tamano="s" disabled={reenviando === g.id_usuario} onClick={() => void reenviar(g)}>
                          {reenviando === g.id_usuario ? "Enviando…" : "Enviar otro enlace"}
                        </Boton>
                      )}
                      {g.rol !== "superadmin" && g.id_usuario !== yo && (
                        g.estado === "desactivada" ? (
                          <Boton tamano="s" onClick={() => setAccion({ tipo: "devolver", g })}>
                            Devolver acceso
                          </Boton>
                        ) : (
                          <Boton tamano="s" onClick={() => setAccion({ tipo: "quitar", g })}>
                            Quitar acceso
                          </Boton>
                        )
                      )}
                    </div>
                  </Tarjeta>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </div>

      <DialogoConfirmar
        abierto={accion?.tipo === "quitar"}
        titulo="Quitar el acceso"
        confirmar="Quitar acceso"
        peligro
        ocupado={!!cambiando}
        onCerrar={() => setAccion(null)}
        onConfirmar={() => accion && void cambiar(accion.g, () => desactivarGestor(accion.g.id_usuario), (n) => `${n.nombre} ya no tiene acceso a Cauce.`)}
      >
        <p>
          ¿Quitar el acceso a <strong>{accion?.g.nombre}</strong> ({accion?.g.correo})?
        </p>
        <p>No podrá entrar ni recuperar la clave, y la sesión que tenga abierta se cierra. Se lo puedes devolver después.</p>
      </DialogoConfirmar>

      <DialogoConfirmar
        abierto={accion?.tipo === "devolver"}
        titulo="Devolver el acceso"
        confirmar="Devolver acceso"
        ocupado={!!cambiando}
        onCerrar={() => setAccion(null)}
        onConfirmar={() =>
          accion &&
          void cambiar(accion.g, () => reactivarGestor(accion.g.id_usuario), (n) =>
            n.estado === "invitado" ? `${n.nombre} tiene acceso de nuevo. Nunca eligió su clave: mándale otro enlace.` : `${n.nombre} tiene acceso de nuevo: ya puede ingresar.`,
          )
        }
      >
        <p>
          ¿Devolver el acceso a <strong>{accion?.g.nombre}</strong> ({accion?.g.correo})?
        </p>
        <p>Podrá ingresar otra vez con su clave y con el rol que tenía ({ETIQUETA_ROL[accion?.g.rol ?? ""]}).</p>
      </DialogoConfirmar>

      <DialogoConfirmar
        abierto={accion?.tipo === "rol"}
        titulo={`Cambiar el rol de ${accion?.g.nombre ?? ""}`}
        confirmar="Cambiar rol"
        ocupado={!!cambiando}
        deshabilitado={!rolNuevo || rolNuevo === accion?.g.rol}
        onCerrar={() => setAccion(null)}
        onConfirmar={() =>
          accion && rolNuevo && void cambiar(accion.g, () => cambiarRolGestor(accion.g.id_usuario, rolNuevo), (n) => `${n.nombre} ahora es ${ETIQUETA_ROL[n.rol]}. Vale desde su siguiente acción en Cauce.`)
        }
      >
        <p>
          Hoy es <strong>{ETIQUETA_ROL[accion?.g.rol ?? ""]}</strong>. El rol nuevo vale desde su siguiente acción en Cauce: verá y podrá hacer lo de ese rol.
        </p>
        <Selector etiqueta="Rol nuevo" valor={rolNuevo} todas={null} opciones={ROLES} onCambio={(v) => setRolNuevo(v as RolGestor)} />
      </DialogoConfirmar>
    </div>
  );
}

/** "10 de diciembre de 2026, 4:30 p. m.": la fecha larga con la hora, para saber cuándo vence un enlace. */
function fechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${fechaLarga(iso)}, ${d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}`;
}

/** Errores del formulario. El correo repetido se avisa aparte, en vivo (ver `disponible`). */
function validar(nombre: string, correo: string, rol: string): Errores {
  const e: Errores = {};
  const n = nombre.trim();
  if (!n) e.nombre = "Escribe el nombre de la persona.";
  else if (n.length < 2 || n.length > 80) e.nombre = "Entre 2 y 80 caracteres.";
  if (!correo.trim()) e.correo = "Escribe su correo: ahí le llega el enlace.";
  else if (!CORREO.test(correo.trim())) e.correo = "Revisa el correo: falta algo (por ejemplo, la @ o el dominio).";
  if (!rol) e.rol = "Elige el rol.";
  return e;
}

/**
 * ¿El correo está libre? Se comprueba mientras se escribe, con una pausa corta para no hacerlo en cada tecla, contra las
 * cuentas que ya están en la lista (las ve el superadministrador). La API lo confirma al crear (409).
 */
function useCorreoDisponible(correo: string, usados: string[] | null): "vacio" | "comprobando" | "libre" | "ocupado" {
  const limpio = correo.trim().toLowerCase();
  const [resultado, setResultado] = useState<{ correo: string; libre: boolean } | null>(null);
  useEffect(() => {
    if (!CORREO.test(limpio) || !usados) return;
    const t = window.setTimeout(() => setResultado({ correo: limpio, libre: !usados.includes(limpio) }), 450);
    return () => window.clearTimeout(t);
  }, [limpio, usados]);
  if (!CORREO.test(limpio) || !usados) return "vacio";
  if (resultado?.correo !== limpio) return "comprobando";
  return resultado.libre ? "libre" : "ocupado";
}

const YA_TIENE_CUENTA = "Ese correo ya tiene una cuenta.";

function NuevaCuenta({ correosUsados, onCreada }: { correosUsados: string[] | null; onCreada: (g: Gestor) => void }) {
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [rol, setRol] = useState<RolGestor | "">("");
  const [errores, setErrores] = useState<Errores>({});
  // Tras el primer intento de enviar, los errores se recalculan al escribir: se ven desaparecer al corregir.
  const [intentado, setIntentado] = useState(false);
  const disponible = useCorreoDisponible(correo, correosUsados);
  useEffect(() => {
    if (intentado) setErrores(validar(nombre, correo, rol));
  }, [intentado, nombre, correo, rol]);
  const errorCorreo = errores.correo ?? (disponible === "ocupado" ? YA_TIENE_CUENTA : undefined);
  const [general, setGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enfocar = (e: Errores) => {
    const primero = (["nombre", "correo", "rol"] as const).find((k) => e[k]);
    if (!primero) return;
    const el = document.getElementById(`gestor-${primero}`);
    el?.scrollIntoView({ block: "center" });
    (el?.matches("input") ? el : el?.querySelector<HTMLElement>("button, input"))?.focus();
  };

  const crear = async (ev: FormEvent) => {
    ev.preventDefault();
    setIntentado(true);
    const e = validar(nombre, correo, rol);
    if (!e.correo && disponible === "ocupado") e.correo = YA_TIENE_CUENTA;
    setErrores(e);
    const n = nombre.trim();
    setGeneral(null);
    if (Object.keys(e).length) return enfocar(e);
    setEnviando(true);
    try {
      const g = await invitarGestor({ nombre: n, correo, rol: rol as RolGestor });
      setIntentado(false);
      setErrores({});
      setNombre("");
      setCorreo("");
      setRol("");
      onCreada(g);
    } catch (err) {
      if (err instanceof ErrorGestores && err.estado === 409) {
        const e2 = { correo: err.message };
        setErrores(e2);
        enfocar(e2);
      } else setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Tarjeta className="gestores__formulario">
      <form onSubmit={(e) => void crear(e)} noValidate>
        <h3 className="gestores__subtitulo">Nueva cuenta</h3>
        <div className="gestores__campos">
          <CampoTexto id="gestor-nombre" etiqueta="Nombre" obligatorio valor={nombre} onCambio={setNombre} autoComplete="off" placeholder="María Pérez" error={errores.nombre} />
          <CampoTexto
            id="gestor-correo"
            etiqueta="Correo"
            tipo="email"
            obligatorio
            valor={correo}
            onCambio={setCorreo}
            autoComplete="off"
            placeholder="maria.perez@entidad.gov.co"
            error={errorCorreo}
            ayuda={
              disponible === "comprobando" ? (
                <Comprobacion estado="comprobando">Comprobando si está libre…</Comprobacion>
              ) : disponible === "libre" ? (
                <Comprobacion estado="ok">Disponible</Comprobacion>
              ) : undefined
            }
          />
          <div id="gestor-rol">
            <Selector etiqueta="Rol" obligatorio valor={rol} onCambio={(v) => setRol(v as RolGestor)} opciones={ROLES} todas="Elige el rol" error={errores.rol} />
          </div>
        </div>
        {general && <Aviso tipo="error">{general}</Aviso>}
        <Boton variante="primario" type="submit" bloque disabled={enviando}>
          {enviando ? "Enviando la invitación…" : "Crear cuenta y enviar invitación"}
        </Boton>
      </form>
    </Tarjeta>
  );
}
