// Ingreso. Un solo sistema en los dos modos: usuario y contraseña obligatorios, el rol sale de la cuenta y, solo en
// local, los enlaces de cuentas de prueba llenan los dos campos. Con la API (modo real) valida POST /auth/login y guarda
// el token; con los datos de ejemplo (modo mock) el navegador hace de servidor con las mismas cuentas de prueba.

import { useState, type FormEvent } from "react";
import { Aviso, Boton, CampoTexto, Flujo, Marca } from "../ui";
import { useCauce, type SesionLocal } from "../estado/cauce";
import { verificarClaveMock } from "../api/perfil";
import { ingresar, MODO } from "../api/cliente";
import { RecuperarClave } from "./RecuperarClave";
import { Invitacion } from "./Invitacion";
import { SegundoFactor } from "./SegundoFactor";
import type { DesafioSegundoFactor } from "@cauce/contrato";
import "./login.css";

/**
 * Atajo de cuentas de prueba, solo para probar en local. Se muestra únicamente si se cumplen las tres cosas: build de
 * desarrollo (vite dev; en un build de producción esto ni se incluye), la página se abre en localhost y las variables
 * VITE_CUENTAS_PRUEBA (usuarios separados por coma) y VITE_CLAVE_PRUEBA están puestas en apps/web/.env, que no se sube.
 * Ni usuarios ni clave van escritos en el código.
 */
const PRUEBA = (() => {
  if (!import.meta.env.DEV) return null;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const usuarios = String(import.meta.env.VITE_CUENTAS_PRUEBA ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  const clave = String(import.meta.env.VITE_CLAVE_PRUEBA ?? "");
  return local && usuarios.length && clave ? { usuarios, clave } : null;
})();

/**
 * Cuentas de los datos de ejemplo: las mismas de la API en memoria (planeacion, campo, datos y superadmin). El rol sale
 * de la cuenta, como con la API; no se elige.
 */
const CUENTAS_MOCK: Record<string, SesionLocal["rol"]> = { planeacion: "planeacion", campo: "campo", datos: "admin_datos", superadmin: "superadmin" };

/** Cuentas que se ofrecen con un clic: las de .env con la API; en mock, las de ejemplo (y su clave, si está en .env). */
const ATAJO = MODO === "real" ? PRUEBA : import.meta.env.DEV ? { usuarios: Object.keys(CUENTAS_MOCK), clave: PRUEBA?.clave ?? "" } : null;

/** Con `invitacion` (token del enlace del correo), la tarjeta es la de elegir la clave de una cuenta nueva. */
export function Login({ invitacion }: { invitacion?: string } = {}) {
  const { iniciarSesion } = useCauce();
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  // Clave olvidada (solo con la API): la tarjeta de ingreso se cambia por la de recuperar.
  const [recuperar, setRecuperar] = useState(false);
  // Verificación en dos pasos (superadministrador): tras la clave, la tarjeta pide el código de la app.
  const [desafio, setDesafio] = useState<DesafioSegundoFactor | null>(null);

  const [error, setError] = useState<string | undefined>();
  const [errorUsuario, setErrorUsuario] = useState<string | undefined>();
  // La sesión venció (la guardia de cauce.tsx la cerró): se avisa una vez.
  const [vencida] = useState(() => {
    const v = sessionStorage.getItem("cauce.sesion-vencida") === "1";
    sessionStorage.removeItem("cauce.sesion-vencida");
    return v;
  });

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    // Los dos campos son obligatorios en los dos modos; el foco va al primero que falte.
    const faltaUsuario = !usuario.trim();
    const faltaClave = !clave;
    setErrorUsuario(faltaUsuario ? "Escribe tu usuario o correo." : undefined);
    setError(faltaClave ? "Escribe tu contraseña." : undefined);
    if (faltaUsuario || faltaClave) {
      document.getElementById(faltaUsuario ? "login-usuario" : "login-clave")?.focus();
      return;
    }
    // Con la API (VITE_API=real) el ingreso es de verdad: usuario y clave contra POST /auth/login.
    if (MODO === "real") {
      try {
        const r = await ingresar(usuario, clave);
        if ("desafio" in r) {
          setDesafio(r.desafio);
          setClave("");
        } else iniciarSesion(r);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo ingresar.");
        document.getElementById("login-clave")?.focus();
      }
      return;
    }
    // Con los datos de ejemplo: una de las cuentas de prueba, con la clave de prueba de .env (si está puesta) o la que
    // se fijó en Mi perfil. El rol sale de la cuenta.
    const cuenta = usuario.trim().toLowerCase().replace(/@.*/, "");
    const rol = CUENTAS_MOCK[cuenta];
    const claveOk = ATAJO?.clave ? clave === ATAJO.clave : true;
    if (!rol || !claveOk || !(await verificarClaveMock(cuenta, clave))) {
      setError(`Usuario o contraseña incorrectos. Con los datos de ejemplo las cuentas son ${Object.keys(CUENTAS_MOCK).join(", ")}.`);
      document.getElementById("login-clave")?.focus();
      return;
    }
    iniciarSesion({ usuario: cuenta, rol });
  };

  return (
    <div className="login" data-tema="oscuro">
      <Flujo className="login__fondo" calma=".login__nombre, .login__lema, .login__tarjeta, .login__pies > *" />
      <div className="login__velo" aria-hidden />

      <section className="login__marca">
        <div className="login__cabecera">
          <Marca tamano={72} animada />
          <h1 className="login__nombre">Cauce</h1>
        </div>
        <p className="login__lema">El territorio ya sabe dónde está el riesgo. Cauce le dice por dónde empezar.</p>
      </section>

      {invitacion ? (
        <Invitacion
          key={invitacion} // otro enlace, otra tarjeta: sin el error ni la clave del anterior
          token={invitacion}
          onIrAlIngreso={() => (location.hash = "/")}
          onEntrar={(s) => {
            location.hash = "/";
            iniciarSesion(s);
          }}
        />
      ) : desafio ? (
        <SegundoFactor key={desafio.desafio} desafio={desafio} correo={usuario} onEntrar={iniciarSesion} onVolver={() => setDesafio(null)} />
      ) : recuperar ? (
        <RecuperarClave correoInicial={usuario} onVolver={() => setRecuperar(false)} onEntrar={iniciarSesion} />
      ) : (
      <form className="login__tarjeta" onSubmit={(e) => void entrar(e)} noValidate>
        <div>
          <h2 className="login__titulo">Ingresar</h2>
          {ATAJO && (
            <p className="login__nota">
              Solo en local · cuentas de prueba:{" "}
              {ATAJO.usuarios.map((x, i) => (
                <span key={x}>
                  {i > 0 && " · "}
                  <button
                    type="button"
                    className="login__prueba"
                    onClick={() => {
                      setUsuario(x);
                      setClave(ATAJO.clave);
                      setError(undefined);
                      setErrorUsuario(undefined);
                      // Sin clave de prueba en .env, la contraseña la escribe quien prueba.
                      if (!ATAJO.clave) document.getElementById("login-clave")?.focus();
                    }}
                  >
                    {x}
                  </button>
                </span>
              ))}
            </p>
          )}
        </div>
        {vencida && <Aviso>Tu sesión venció. Vuelve a entrar.</Aviso>}
        <CampoTexto
          id="login-usuario"
          etiqueta="Usuario o correo"
          obligatorio
          valor={usuario}
          onCambio={(v) => {
            setUsuario(v);
            setErrorUsuario(undefined);
          }}
          autoComplete="username"
          placeholder="nombre.apellido"
          error={errorUsuario}
        />
        <CampoTexto
          id="login-clave"
          etiqueta="Contraseña"
          tipo="password"
          obligatorio
          valor={clave}
          onCambio={(v) => {
            setClave(v);
            setError(undefined);
          }}
          autoComplete="current-password"
          error={error}
        />
        <Boton variante="primario" type="submit" bloque>
          Entrar
        </Boton>
        <Boton variante="fantasma" bloque onClick={() => iniciarSesion({ usuario: "", rol: "publico" })}>
          Ver la consulta pública sin cuenta
        </Boton>
        {MODO === "real" && (
          <button type="button" className="login__olvido" onClick={() => setRecuperar(true)}>
            ¿Olvidaste tu clave?
          </button>
        )}
      </form>
      )}

      <footer className="login__pies">
        <p className="login__pie">Datos sintéticos del reto Territorio Previene · Hackatón Territorios Inteligentes 2026</p>
      </footer>
    </div>
  );
}
