import { scryptSync, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { CambioClave, CambiosPerfil, Sesion, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import type { Cuenta, Foto } from "./sesion.tipos.js";

/** Usuarios de prueba, uno por rol. No hay registro: en una entidad saldrían de su directorio institucional. */
const USUARIOS_DEMO: Omit<Cuenta, "huella">[] = [
  { usuario: "planeacion", id_usuario: "u-planeacion", nombre: "Planeación (demo)", rol: "planeacion", correo: "planeacion@cauce.example", foto_url: null },
  { usuario: "campo", id_usuario: "u-campo", nombre: "Campo (demo)", rol: "campo", correo: "campo@cauce.example", foto_url: null },
  { usuario: "datos", id_usuario: "u-datos", nombre: "Datos (demo)", rol: "admin_datos", correo: "datos@cauce.example", foto_url: null },
];

const DURACION = "8h";
const SAL = "cauce-demo";
const huella = (clave: string) => scryptSync(clave, SAL, 32);

/** Firmas de los formatos de imagen aceptados: se mira el contenido, no la extensión ni lo que diga el navegador. */
function tipoDeImagen(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** Lo que sale de una cuenta: los datos del contrato, sin el nombre de ingreso ni la huella de la clave. */
function publico({ usuario: _usuario, huella: _huella, ...datos }: Cuenta): Usuario {
  return { ...datos };
}

@Injectable()
export class SesionService {
  private readonly jwt: JwtService;
  /** Las cuentas viven en el proceso: los cambios de perfil y de clave se pierden al reiniciar. */
  private readonly cuentas: Cuenta[];

  constructor(@Inject(CONFIG) config: Config) {
    this.jwt = new JwtService({ secret: config.secretoSesion, signOptions: { expiresIn: DURACION, algorithm: "HS256" }, verifyOptions: { algorithms: ["HS256"] } });
    const huellaDemo = huella(config.claveDemo);
    this.cuentas = USUARIOS_DEMO.map((u) => ({ ...u, huella: huellaDemo }));
    if (config.secretoGenerado) new Logger("Sesión").warn("Sin SECRETO_SESION: se generó uno temporal y las sesiones se pierden al reiniciar");
  }

  /** Comprueba usuario y clave y entrega un token firmado. El mismo error para usuario o clave mal: no se dice cuál. */
  iniciar(usuario: string, clave: string): Sesion {
    // Se ingresa con el nombre de usuario o con el correo.
    const buscado = usuario.trim().toLowerCase();
    const cuenta = this.cuentas.find((u) => u.usuario === buscado || u.correo.toLowerCase() === buscado);
    // La clave se compara siempre, exista o no el usuario, para que la respuesta tarde lo mismo.
    const claveCorrecta = timingSafeEqual(huella(clave), cuenta?.huella ?? this.cuentas[0]!.huella);
    if (!cuenta || !claveCorrecta) throw new ErrorApi(401, "Usuario o clave incorrectos");
    return { token: this.jwt.sign({ sub: cuenta.id_usuario, rol: cuenta.rol }), usuario: publico(cuenta) };
  }

  /** Usuario de un token válido, o null si el token no sirve (mal firmado, vencido o de un usuario que ya no existe). */
  usuarioDe(token: string): Usuario | null {
    try {
      const contenido = this.jwt.verify<{ sub?: string }>(token);
      const cuenta = this.cuentas.find((u) => u.id_usuario === contenido.sub);
      return cuenta ? publico(cuenta) : null;
    } catch {
      return null;
    }
  }

  /** El propio usuario cambia su nombre o su correo. El rol no se cambia desde aquí. */
  actualizarPerfil(id_usuario: string, cambios: CambiosPerfil): Usuario {
    const cuenta = this.cuentaDe(id_usuario);
    if (cambios.correo !== undefined) {
      const correo = cambios.correo.trim().toLowerCase();
      if (this.cuentas.some((u) => u !== cuenta && u.correo.toLowerCase() === correo)) throw new ErrorApi(409, "Ese correo ya lo usa otra cuenta");
      cuenta.correo = correo;
    }
    if (cambios.nombre !== undefined) cuenta.nombre = cambios.nombre.trim();
    return publico(cuenta);
  }

  cambiarClave(id_usuario: string, cambio: CambioClave): void {
    const cuenta = this.cuentaDe(id_usuario);
    if (!timingSafeEqual(huella(cambio.actual), cuenta.huella)) throw new ErrorApi(400, "La clave actual no es correcta");
    cuenta.huella = huella(cambio.nueva);
  }

  /** Guarda la foto de perfil. Se entrega como URL de datos: no hay un servidor de archivos aparte. */
  ponerFoto(id_usuario: string, foto: Foto): Usuario {
    const tipo = tipoDeImagen(foto.contenido);
    if (!tipo) throw new ErrorApi(400, "La foto debe ser una imagen JPG, PNG o WebP");
    const cuenta = this.cuentaDe(id_usuario);
    cuenta.foto_url = `data:${tipo};base64,${foto.contenido.toString("base64")}`;
    return publico(cuenta);
  }

  quitarFoto(id_usuario: string): Usuario {
    const cuenta = this.cuentaDe(id_usuario);
    cuenta.foto_url = null;
    return publico(cuenta);
  }

  private cuentaDe(id_usuario: string): Cuenta {
    const cuenta = this.cuentas.find((u) => u.id_usuario === id_usuario);
    if (!cuenta) throw new ErrorApi(401, "La sesión venció o no es válida: vuelve a ingresar");
    return cuenta;
  }
}
