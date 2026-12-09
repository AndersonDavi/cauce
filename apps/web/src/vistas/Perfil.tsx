// Mi perfil: foto, nombre, correo y contraseña de quien inició sesión. El rol lo asigna el administrador.
// En real va a /auth/yo; con los datos de ejemplo se guarda en este navegador (api/perfil.ts).

import { useRef, useState, type FormEvent } from "react";
import { Avatar, Boton, CampoTexto, Chip, Esqueleto, Tarjeta } from "../ui";
import {
  actualizarPerfil,
  cambiarClave,
  pideClaveActual,
  quitarFoto,
  subirFoto,
  TIPOS_FOTO,
  validarClave,
  validarPerfil,
  type ErroresClave,
  type ErroresPerfil,
} from "../api/perfil";
import { MODO } from "../api/cliente";
import { useCauce } from "../estado/cauce";

const ROL: Record<string, string> = { planeacion: "Planeación", campo: "Funcionario de campo", admin_datos: "Administrador de datos" };

/** Lleva el foco (y la vista) al primer campo con error. */
const enfocarPrimero = (ids: string[]) => {
  const el = ids.map((id) => document.getElementById(id)).find(Boolean);
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
  el?.focus({ preventScroll: true });
};

function Aviso({ texto, tipo }: { texto: string; tipo: "ok" | "error" }) {
  return (
    <p className={`perfil__aviso perfil__aviso--${tipo} ui-aparecer`} role={tipo === "error" ? "alert" : "status"}>
      {texto}
    </p>
  );
}

function Datos() {
  const { perfil, setPerfil } = useCauce();
  const [nombre, setNombre] = useState(perfil!.nombre);
  const [correo, setCorreo] = useState(perfil!.correo);
  const [errores, setErrores] = useState<ErroresPerfil>({});
  const [estado, setEstado] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const cambio = nombre.trim() !== perfil!.nombre || correo.trim().toLowerCase() !== perfil!.correo;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const err = validarPerfil({ nombre, correo });
    setErrores(err);
    setEstado(null);
    if (Object.keys(err).length) return enfocarPrimero(["perfil-nombre", "perfil-correo"].filter((id) => err[id.replace("perfil-", "") as keyof ErroresPerfil]));
    setGuardando(true);
    try {
      const u = await actualizarPerfil({ nombre, correo });
      setPerfil(u);
      setNombre(u.nombre);
      setCorreo(u.correo);
      setEstado({ texto: "Datos guardados.", tipo: "ok" });
    } catch (x) {
      setEstado({ texto: x instanceof Error ? x.message : String(x), tipo: "error" });
    } finally {
      setGuardando(false);
    }
  };

  const elegirFoto = async (f: File | undefined) => {
    if (!f) return;
    setSubiendoFoto(true);
    setEstado(null);
    try {
      setPerfil(await subirFoto(f));
      setEstado({ texto: "Foto actualizada.", tipo: "ok" });
    } catch (x) {
      setEstado({ texto: x instanceof Error ? x.message : String(x), tipo: "error" });
    } finally {
      setSubiendoFoto(false);
      if (archivo.current) archivo.current.value = "";
    }
  };

  return (
    <Tarjeta className="perfil__tarjeta">
      <h2>Datos personales</h2>
      <div className="perfil__foto">
        {subiendoFoto ? <Esqueleto ancho={88} alto={88} style={{ borderRadius: "50%" }} /> : <Avatar nombre={perfil!.nombre} foto={perfil!.foto_url} tamano={88} />}
        <div className="perfil__foto-acciones">
          <input ref={archivo} id="perfil-foto" type="file" accept={TIPOS_FOTO} hidden onChange={(e) => void elegirFoto(e.target.files?.[0])} />
          <Boton variante="secundario" disabled={subiendoFoto} onClick={() => archivo.current?.click()}>
            {perfil!.foto_url ? "Cambiar foto" : "Subir foto"}
          </Boton>
          {perfil!.foto_url && (
            <Boton variante="fantasma" disabled={subiendoFoto} onClick={() => void quitarFoto().then(setPerfil)}>
              Quitar
            </Boton>
          )}
          <span className="perfil__nota">JPG, PNG o WebP. Se recorta en cuadrado.</span>
        </div>
      </div>
      <form onSubmit={guardar} noValidate className="perfil__form">
        <CampoTexto id="perfil-nombre" etiqueta="Nombre completo" obligatorio valor={nombre} onCambio={setNombre} autoComplete="name" error={errores.nombre} />
        <CampoTexto id="perfil-correo" etiqueta="Correo" tipo="email" obligatorio valor={correo} onCambio={setCorreo} autoComplete="email" error={errores.correo} />
        <div className="ui-campo">
          <span className="ui-campo__etiqueta">Rol</span>
          <span className="perfil__rol">
            <Chip color="var(--tinta)">{ROL[perfil!.rol] ?? perfil!.rol}</Chip>
            <span className="perfil__nota">Lo asigna el administrador de datos.</span>
          </span>
        </div>
        {estado && <Aviso {...estado} />}
        <div className="perfil__acciones">
          <Boton variante="primario" type="submit" disabled={guardando || !cambio}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </Boton>
        </div>
      </form>
    </Tarjeta>
  );
}

function Clave() {
  const pideActual = pideClaveActual();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [errores, setErrores] = useState<ErroresClave>({});
  const [estado, setEstado] = useState<{ texto: string; tipo: "ok" | "error" } | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const err = validarClave({ actual, nueva, confirmacion }, pideActual);
    setErrores(err);
    setEstado(null);
    if (Object.keys(err).length) return enfocarPrimero((["actual", "nueva", "confirmacion"] as const).filter((k) => err[k]).map((k) => `clave-${k}`));
    setGuardando(true);
    try {
      await cambiarClave({ actual, nueva });
      setActual("");
      setNueva("");
      setConfirmacion("");
      setEstado({ texto: "Contraseña actualizada. Úsala la próxima vez que ingreses.", tipo: "ok" });
    } catch (x) {
      const texto = x instanceof Error ? x.message : String(x);
      if (/actual/i.test(texto)) {
        setErrores({ actual: texto });
        enfocarPrimero(["clave-actual"]);
      } else setEstado({ texto, tipo: "error" });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Tarjeta className="perfil__tarjeta">
      <h2>Contraseña</h2>
      <p className="perfil__nota">
        Mínimo 8 caracteres, con letras y números.
        {!pideActual && " La cuenta de prueba aún no tiene contraseña: al fijarla, el ingreso la pedirá."}
      </p>
      <form onSubmit={guardar} noValidate className="perfil__form">
        {pideActual && <CampoTexto id="clave-actual" etiqueta="Contraseña actual" tipo="password" obligatorio valor={actual} onCambio={setActual} autoComplete="current-password" error={errores.actual} />}
        <CampoTexto id="clave-nueva" etiqueta="Nueva contraseña" tipo="password" obligatorio valor={nueva} onCambio={setNueva} autoComplete="new-password" error={errores.nueva} />
        <CampoTexto id="clave-confirmacion" etiqueta="Repite la nueva contraseña" tipo="password" obligatorio valor={confirmacion} onCambio={setConfirmacion} autoComplete="new-password" error={errores.confirmacion} />
        {estado && <Aviso {...estado} />}
        <div className="perfil__acciones">
          <Boton variante="primario" type="submit" disabled={guardando}>
            {guardando ? "Guardando…" : "Cambiar contraseña"}
          </Boton>
        </div>
      </form>
    </Tarjeta>
  );
}

export function Perfil() {
  const { perfil, sesion } = useCauce();
  if (sesion?.rol === "publico") {
    return (
      <div className="perfil">
        <Tarjeta className="perfil__tarjeta">
          <h2>Consulta pública</h2>
          <p className="perfil__nota">Estás viendo la consulta pública sin cuenta. Ingresa con tu usuario para tener un perfil.</p>
        </Tarjeta>
      </div>
    );
  }
  return (
    <div className="perfil">
      {perfil ? (
        <>
          <Datos key={perfil.id_usuario} />
          <Clave />
          {MODO === "mock" && <p className="perfil__nota perfil__pie">Con los datos de ejemplo el perfil se guarda solo en este navegador; el servidor lo guardará en tu cuenta.</p>}
        </>
      ) : (
        <>
          <Esqueleto alto={320} />
          <Esqueleto alto={260} />
        </>
      )}
    </div>
  );
}
