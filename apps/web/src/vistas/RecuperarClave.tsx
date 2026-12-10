// Clave olvidada, en el ingreso (solo con la API). Dos pasos: el correo de la cuenta y, con el código de 6 dígitos que
// llega a ese correo, la clave nueva. Al terminar entra directo, como el ingreso.

import { useState, type FormEvent } from "react";
import { Aviso, Boton, CampoTexto, useErroresEnVivo } from "../ui";
import { confirmarCodigo, pedirCodigo } from "../api/cliente";
import { validarClave, type ErroresClave } from "../api/perfil";
import type { SesionLocal } from "../estado/cauce";
import "./recuperar.css";

type Errores = Partial<Record<"correo" | "codigo", string>> & ErroresClave;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RecuperarClave({ correoInicial, onVolver, onEntrar }: { correoInicial: string; onVolver: () => void; onEntrar: (s: SesionLocal) => void }) {
  const [paso, setPaso] = useState<"correo" | "codigo">("correo");
  const [correo, setCorreo] = useState(CORREO.test(correoInicial) ? correoInicial : "");
  const [codigo, setCodigo] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const { errores, validarAhora, reiniciar } = useErroresEnVivo<Errores>(() => {
    const e: Errores = {};
    if (paso === "correo") {
      if (!correo.trim()) e.correo = "Escribe el correo de tu cuenta.";
      else if (!CORREO.test(correo.trim())) e.correo = "Revisa el correo: falta algo (por ejemplo, la @).";
    } else {
      Object.assign(e, validarClave({ actual: "", nueva, confirmacion }, false));
      if (!/^\d{6}$/.test(codigo.trim())) e.codigo = "El código tiene 6 dígitos.";
    }
    return e;
  }, [paso, correo, codigo, nueva, confirmacion]);
  const [general, setGeneral] = useState<string | undefined>();
  const [ocupado, setOcupado] = useState(false);

  // El primer campo con error se enfoca, como en el resto de formularios.
  const enfocar = (e: Errores) => {
    const orden: (keyof Errores)[] = ["correo", "codigo", "nueva", "confirmacion"];
    const primero = orden.find((k) => e[k]);
    if (primero) document.getElementById(`recuperar-${primero}`)?.focus();
  };

  const pedir = async (ev?: FormEvent) => {
    ev?.preventDefault();
    const e = validarAhora();
    setGeneral(undefined);
    if (Object.keys(e).length) return enfocar(e);
    setOcupado(true);
    try {
      await pedirCodigo(correo);
      reiniciar();
      setPaso("codigo");
      setTimeout(() => document.getElementById("recuperar-codigo")?.focus(), 0);
    } catch (err) {
      setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validarAhora();
    setGeneral(undefined);
    if (Object.keys(e).length) return enfocar(e);
    setOcupado(true);
    try {
      onEntrar(await confirmarCodigo(correo, codigo, nueva));
    } catch (err) {
      setGeneral(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(false);
    }
  };

  return paso === "correo" ? (
    <form className="login__tarjeta" onSubmit={(e) => void pedir(e)} noValidate>
      <div>
        <h2 className="login__titulo">Recuperar la clave</h2>
        <p className="login__nota">Escribe el correo de tu cuenta y te enviamos un código de 6 dígitos para crear una clave nueva.</p>
      </div>
      <CampoTexto id="recuperar-correo" etiqueta="Correo" tipo="email" obligatorio valor={correo} onCambio={setCorreo} autoComplete="email" placeholder="nombre@entidad.gov.co" error={errores.correo} />
      {general && <Aviso tipo="error">{general}</Aviso>}
      <Boton variante="primario" type="submit" bloque disabled={ocupado}>
        {ocupado ? "Enviando…" : "Enviar código"}
      </Boton>
      <Boton variante="fantasma" bloque onClick={onVolver}>
        Volver al ingreso
      </Boton>
    </form>
  ) : (
    <form className="login__tarjeta" onSubmit={(e) => void confirmar(e)} noValidate>
      <div>
        <h2 className="login__titulo">Crea tu clave nueva</h2>
        <p className="login__nota">
          Si <strong>{correo.trim()}</strong> tiene una cuenta, ahí llegó un código de 6 dígitos. Vence en 10 minutos.
        </p>
      </div>
      <CampoTexto id="recuperar-codigo" etiqueta="Código" obligatorio valor={codigo} onCambio={(v) => setCodigo(v.replace(/\D/g, "").slice(0, 6))} autoComplete="one-time-code" placeholder="123456" error={errores.codigo} />
      <CampoTexto id="recuperar-nueva" etiqueta="Clave nueva" tipo="password" obligatorio valor={nueva} onCambio={setNueva} autoComplete="new-password" error={errores.nueva} />
      <CampoTexto id="recuperar-confirmacion" etiqueta="Repite la clave nueva" tipo="password" obligatorio valor={confirmacion} onCambio={setConfirmacion} autoComplete="new-password" error={errores.confirmacion} />
      <p className="login__nota">Mínimo 8 caracteres, con letras y números.</p>
      {general && <Aviso tipo="error">{general}</Aviso>}
      <Boton variante="primario" type="submit" bloque disabled={ocupado}>
        {ocupado ? "Guardando…" : "Cambiar la clave y entrar"}
      </Boton>
      <Boton variante="fantasma" bloque disabled={ocupado} onClick={() => void pedir()}>
        Enviar otro código
      </Boton>
      <Boton variante="fantasma" bloque onClick={onVolver}>
        Volver al ingreso
      </Boton>
    </form>
  );
}
