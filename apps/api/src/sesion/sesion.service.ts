import { scryptSync, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Sesion, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../comun/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import type { UsuarioDemo } from "./sesion.tipos.js";

/** Usuarios de prueba, uno por rol. No hay registro: en una entidad saldrían de su directorio institucional. */
const USUARIOS_DEMO: UsuarioDemo[] = [
  { usuario: "planeacion", id_usuario: "u-planeacion", nombre: "Planeación (demo)", rol: "planeacion", correo: "planeacion@cauce.example", foto_url: null },
  { usuario: "campo", id_usuario: "u-campo", nombre: "Campo (demo)", rol: "campo", correo: "campo@cauce.example", foto_url: null },
  { usuario: "datos", id_usuario: "u-datos", nombre: "Datos (demo)", rol: "admin_datos", correo: "datos@cauce.example", foto_url: null },
];

const DURACION = "8h";
const SAL = "cauce-demo";
const huella = (clave: string) => scryptSync(clave, SAL, 32);

@Injectable()
export class SesionService {
  private readonly jwt: JwtService;
  private readonly huellaDemo: Buffer;

  constructor(@Inject(CONFIG) config: Config) {
    this.jwt = new JwtService({ secret: config.secretoSesion, signOptions: { expiresIn: DURACION, algorithm: "HS256" }, verifyOptions: { algorithms: ["HS256"] } });
    this.huellaDemo = huella(config.claveDemo);
    if (config.secretoGenerado) new Logger("Sesión").warn("Sin SECRETO_SESION: se generó uno temporal y las sesiones se pierden al reiniciar");
  }

  /** Comprueba usuario y clave y entrega un token firmado. El mismo error para usuario o clave mal: no se dice cuál. */
  iniciar(usuario: string, clave: string): Sesion {
    // Se ingresa con el nombre de usuario o con el correo.
    const buscado = usuario.trim().toLowerCase();
    const encontrado = USUARIOS_DEMO.find((u) => u.usuario === buscado || u.correo === buscado);
    // La clave se compara siempre, exista o no el usuario, para que la respuesta tarde lo mismo.
    const claveCorrecta = timingSafeEqual(huella(clave), this.huellaDemo);
    if (!encontrado || !claveCorrecta) throw new ErrorApi(401, "Usuario o clave incorrectos");
    const { usuario: _login, ...datos } = encontrado;
    return { token: this.jwt.sign({ sub: datos.id_usuario, nombre: datos.nombre, rol: datos.rol }), usuario: datos };
  }

  /** Usuario de un token válido, o null si el token no sirve (mal firmado, vencido o de un usuario que ya no existe). */
  usuarioDe(token: string): Usuario | null {
    try {
      const contenido = this.jwt.verify<{ sub?: string }>(token);
      const encontrado = USUARIOS_DEMO.find((u) => u.id_usuario === contenido.sub);
      if (!encontrado) return null;
      const { usuario: _login, ...datos } = encontrado;
      return datos;
    } catch {
      return null;
    }
  }
}
