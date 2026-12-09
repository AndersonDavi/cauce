// Ingreso. Con los datos de ejemplo (modo mock) acepta campos vacíos y guarda la sesión en el navegador; con la API
// (modo real) valida usuario y clave con POST /auth/login y guarda el token.

import { useState, type FormEvent } from "react";
import { Boton, CampoTexto, Flujo, Marca, Selector } from "../ui";
import { useCauce, type SesionLocal } from "../estado/cauce";
import { verificarClaveMock } from "../api/perfil";
import { ingresar, MODO } from "../api/cliente";
import "./login.css";

const ROLES: { valor: SesionLocal["rol"]; etiqueta: string }[] = [
  { valor: "planeacion", etiqueta: "Planeación" },
  { valor: "campo", etiqueta: "Funcionario de campo" },
  { valor: "admin_datos", etiqueta: "Administrador de datos" },
];

export function Login() {
  const { iniciarSesion } = useCauce();
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const [rol, setRol] = useState<SesionLocal["rol"]>("planeacion");

  const [error, setError] = useState<string | undefined>();

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    // Con la API (VITE_API=real) el ingreso es de verdad: usuario y clave contra POST /auth/login.
    if (MODO === "real") {
      try {
        iniciarSesion(await ingresar(usuario, clave));
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo ingresar.");
        document.getElementById("login-clave")?.focus();
      }
      return;
    }
    // Con los datos de ejemplo se entra sin contraseña, salvo que la cuenta ya tenga una (se fija en Mi perfil).
    if (!(await verificarClaveMock(usuario, clave))) {
      setError("Contraseña incorrecta.");
      document.getElementById("login-clave")?.focus();
      return;
    }
    iniciarSesion({ usuario: usuario.trim(), rol });
  };

  return (
    <div className="login" data-tema="oscuro">
      <Flujo className="login__fondo" calma=".login__nombre, .login__lema, .login__tarjeta, .login__pies > *" />
      <div className="login__velo" aria-hidden />

      <section className="login__marca">
        <Marca tamano={72} animada />
        <h1 className="login__nombre">Cauce</h1>
        <p className="login__lema">El territorio ya sabe dónde está el riesgo. Cauce le dice por dónde empezar.</p>
      </section>

      <form className="login__tarjeta" onSubmit={(e) => void entrar(e)} noValidate>
        <div>
          <h2 className="login__titulo">Ingresar</h2>
          <p className="login__nota">Acceso de prueba: puedes entrar con los campos vacíos.</p>
        </div>
        <CampoTexto etiqueta="Usuario" valor={usuario} onCambio={setUsuario} autoComplete="username" placeholder="nombre.apellido" />
        <CampoTexto
          id="login-clave"
          etiqueta="Contraseña"
          tipo="password"
          valor={clave}
          onCambio={(v) => {
            setClave(v);
            setError(undefined);
          }}
          autoComplete="current-password"
          error={error}
        />
        <Selector etiqueta="Rol" valor={rol} onCambio={(v) => setRol(v as SesionLocal["rol"])} opciones={ROLES} todas={null} />
        <Boton variante="primario" type="submit" bloque>
          Entrar
        </Boton>
        <Boton variante="fantasma" bloque onClick={() => iniciarSesion({ usuario: "", rol: "publico" })}>
          Ver la consulta pública sin cuenta
        </Boton>
      </form>

      <footer className="login__pies">
        <p className="login__pie">Datos sintéticos del reto Territorio Previene · Hackatón Territorios Inteligentes 2026</p>
        <p className="login__pista" aria-hidden>
        <span style={{ color: "#5b8def" }}>agua</span> que corre · <span style={{ color: "#b8823a" }}>tierra</span> que se desliza · <span style={{ color: "#f2994a" }}>fuego</span> que sube
        <br />
          mueve el mouse para remover la corriente · haz clic para dejar caer una gota
        </p>
      </footer>
    </div>
  );
}
