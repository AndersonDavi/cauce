// Verificación en dos pasos (#75), en el ingreso, en lugar de su tarjeta. Hoy solo la pide el superadministrador.
// - "configurar" (primer ingreso): escanear el QR con una app de autenticación, escribir su código y elegir la clave
//   definitiva (la del servidor es temporal).
// - "verificar" (los siguientes): escribir el código de 6 dígitos de la app.

import { useState, type FormEvent } from "react";
import type { DesafioSegundoFactor } from "@cauce/contrato";
import { Aviso, Boton, CampoTexto, CodigoQR, useErroresEnVivo } from "../ui";
import { configurarSegundoFactor, verificarSegundoFactor } from "../api/cliente";
import { validarClave } from "../api/perfil";
import type { SesionLocal } from "../estado/cauce";
import "./dos-pasos.css";

type Errores = Partial<Record<"codigo" | "nueva" | "confirmacion", string>>;

/** El secreto del QR en grupos de 4, para escribirlo a mano si la cámara no lo lee. */
const secretoLegible = (uri: string) => (new URL(uri).searchParams.get("secret") ?? "").replace(/(.{4})/g, "$1 ").trim();

export function SegundoFactor({ desafio, correo, onEntrar, onVolver }: { desafio: DesafioSegundoFactor; correo: string; onEntrar: (s: SesionLocal) => void; onVolver: () => void }) {
  const configurar = desafio.segundo_factor === "configurar";
  const [codigo, setCodigo] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const { errores, setErrores, validarAhora } = useErroresEnVivo<Errores>(() => {
    const e: Errores = {};
    if (!/^\d{6}$/.test(codigo)) e.codigo = "El código tiene 6 dígitos: el que muestra la app ahora.";
    if (configurar) Object.assign(e, validarClave({ actual: "", nueva, confirmacion }, false));
    return e;
  }, [codigo, nueva, confirmacion]);
  const [general, setGeneral] = useState<string | null>(null);
  // Si el desafío venció o se agotaron los intentos, ya no hay nada que hacer aquí: volver a ingresar.
  const [terminado, setTerminado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validarAhora();
    setGeneral(null);
    const primero = (["codigo", "nueva", "confirmacion"] as const).find((k) => e[k]);
    if (primero) return document.getElementById(`dos-pasos-${primero}`)?.focus();
    setEnviando(true);
    try {
      onEntrar(configurar ? await configurarSegundoFactor(desafio.desafio, codigo, nueva, correo) : await verificarSegundoFactor(desafio.desafio, codigo, correo));
    } catch (err) {
      const texto = err instanceof Error ? err.message : String(err);
      if (/venció|agotaron/.test(texto)) setTerminado(true);
      if (/distinta de la temporal/.test(texto)) {
        setErrores({ nueva: texto });
        document.getElementById("dos-pasos-nueva")?.focus();
      } else if (/no coincide/.test(texto)) {
        setErrores({ codigo: texto });
        setCodigo("");
        document.getElementById("dos-pasos-codigo")?.focus();
      } else setGeneral(texto);
    } finally {
      setEnviando(false);
    }
  };

  if (terminado) {
    return (
      <div className="login__tarjeta">
        <div>
          <h2 className="login__titulo">Vuelve a ingresar</h2>
          <p className="login__nota">La verificación venció o se agotaron los intentos. Ingresa de nuevo con tu correo y tu clave.</p>
        </div>
        <Boton variante="primario" bloque onClick={onVolver}>
          Volver al ingreso
        </Boton>
      </div>
    );
  }

  return (
    <form className="login__tarjeta" onSubmit={(e) => void enviar(e)} noValidate>
      <div>
        <h2 className="login__titulo">{configurar ? "Activa la verificación en dos pasos" : "Verificación en dos pasos"}</h2>
        <p className="login__nota">
          {configurar
            ? "Tu cuenta crea y quita accesos, así que además de la clave pide un código de una app de autenticación (Google Authenticator, Microsoft Authenticator u otra)."
            : "Escribe el código de 6 dígitos que muestra tu app de autenticación."}
        </p>
      </div>
      {configurar && desafio.otpauth_uri && (
        <div className="login__qr">
          <CodigoQR texto={desafio.otpauth_uri} tamano={168} etiqueta="Código QR para la app de autenticación" />
          <p className="login__nota">
            <strong>1.</strong> Escanéalo con la app. ¿No puedes? Agrega la cuenta a mano con esta clave:
            <code className="login__secreto">{secretoLegible(desafio.otpauth_uri)}</code>
          </p>
        </div>
      )}
      <CampoTexto
        id="dos-pasos-codigo"
        etiqueta={configurar ? "2. Código que muestra la app" : "Código de la app"}
        obligatorio
        valor={codigo}
        onCambio={(v) => setCodigo(v.replace(/\D/g, "").slice(0, 6))}
        autoComplete="one-time-code"
        placeholder="123456"
        error={errores.codigo}
      />
      {configurar && (
        <>
          <CampoTexto id="dos-pasos-nueva" etiqueta="3. Tu clave definitiva" tipo="password" obligatorio valor={nueva} onCambio={setNueva} autoComplete="new-password" error={errores.nueva} />
          <CampoTexto id="dos-pasos-confirmacion" etiqueta="Repite la clave" tipo="password" obligatorio valor={confirmacion} onCambio={setConfirmacion} autoComplete="new-password" error={errores.confirmacion} />
          <p className="login__nota">La clave del servidor era temporal: elige una nueva, de 8 caracteres o más, con letras y números.</p>
        </>
      )}
      {general && <Aviso tipo="error">{general}</Aviso>}
      <Boton variante="primario" type="submit" bloque disabled={enviando}>
        {enviando ? "Comprobando…" : configurar ? "Activar y entrar" : "Entrar"}
      </Boton>
      <Boton variante="fantasma" bloque onClick={onVolver}>
        Volver al ingreso
      </Boton>
    </form>
  );
}
