// Enlace de invitación (`#/invitacion/<token>`): el gestor que creó el superadministrador elige su clave y entra.
// Va en la pantalla del ingreso, en lugar de su tarjeta. Primero se pregunta a la API de quién es el enlace, para
// saludar con el nombre y el rol; si venció o ya se usó, se dice y se ofrece ir al ingreso.

import { useEffect, useState, type FormEvent } from "react";
import type { Invitacion as DatosInvitacion } from "@cauce/contrato";
import { Aviso, Boton, CampoTexto, Esqueleto, fechaLarga, useErroresEnVivo } from "../ui";
import { aceptarInvitacion, consultarInvitacion } from "../api/gestores";
import { validarClave, type ErroresClave } from "../api/perfil";
import type { SesionLocal } from "../estado/cauce";

const ETIQUETA_ROL: Record<string, string> = { planeacion: "Planeación", campo: "Funcionario de campo", admin_datos: "Administrador de datos" };

export function Invitacion({ token, onEntrar, onIrAlIngreso }: { token: string; onEntrar: (s: SesionLocal) => void; onIrAlIngreso: () => void }) {
  const [datos, setDatos] = useState<DatosInvitacion | null>(null);
  const [invalida, setInvalida] = useState<string | null>(null);
  const [nueva, setNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const { errores, validarAhora } = useErroresEnVivo<ErroresClave>(() => validarClave({ actual: "", nueva, confirmacion }, false), [nueva, confirmacion]);
  const [general, setGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    consultarInvitacion(token).then(
      (d) => {
        if (vigente) setDatos(d);
      },
      (e: unknown) => {
        if (vigente) setInvalida(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      vigente = false;
    };
  }, [token]);

  const guardar = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validarAhora();
    setGeneral(null);
    const primero = (["nueva", "confirmacion"] as const).find((k) => e[k]);
    if (primero) return document.getElementById(`invitacion-${primero}`)?.focus();
    setGuardando(true);
    try {
      onEntrar(await aceptarInvitacion(token, nueva));
    } catch (err) {
      setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setGuardando(false);
    }
  };

  if (invalida) {
    return (
      <div className="login__tarjeta">
        <div>
          <h2 className="login__titulo">Este enlace ya no sirve</h2>
          <p className="login__nota">{invalida}</p>
          <p className="login__nota">Los enlaces vencen a las 48 horas y sirven una sola vez. Pídele a quien te creó la cuenta que te envíe otro; si ya elegiste tu clave, entra desde el ingreso.</p>
        </div>
        <Boton variante="primario" bloque onClick={onIrAlIngreso}>
          Ir al ingreso
        </Boton>
      </div>
    );
  }

  if (!datos) {
    return (
      <div className="login__tarjeta" aria-busy>
        <Esqueleto alto={22} ancho="60%" />
        <Esqueleto alto={14} />
        <Esqueleto alto={40} />
        <Esqueleto alto={40} />
      </div>
    );
  }

  return (
    <form className="login__tarjeta" onSubmit={(e) => void guardar(e)} noValidate>
      <div>
        <h2 className="login__titulo">Hola, {datos.nombre.split(" ")[0]}</h2>
        <p className="login__nota">
          Te crearon una cuenta en Cauce como <strong>{ETIQUETA_ROL[datos.rol] ?? datos.rol}</strong>. Elige tu clave para entrar; después ingresas con <strong>{datos.correo}</strong> y esta clave.
        </p>
      </div>
      <CampoTexto id="invitacion-nueva" etiqueta="Clave" tipo="password" obligatorio valor={nueva} onCambio={setNueva} autoComplete="new-password" error={errores.nueva} />
      <CampoTexto id="invitacion-confirmacion" etiqueta="Repite la clave" tipo="password" obligatorio valor={confirmacion} onCambio={setConfirmacion} autoComplete="new-password" error={errores.confirmacion} />
      <p className="login__nota">Mínimo 8 caracteres, con letras y números. El enlace vence el {fechaLarga(datos.vence)}.</p>
      {general && <Aviso tipo="error">{general}</Aviso>}
      <Boton variante="primario" type="submit" bloque disabled={guardando}>
        {guardando ? "Guardando…" : "Guardar la clave y entrar"}
      </Boton>
    </form>
  );
}
