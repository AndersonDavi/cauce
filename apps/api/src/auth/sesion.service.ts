import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { CambioClave, CambiosPerfil, DesafioSegundoFactor, NuevoGestor, RespuestaIngreso, Sesion, Usuario } from "@cauce/contrato";
import { enviarCorreo } from "../common/correo.js";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { codigoAlAzar, coincide, enlaceTotp, huellaDe, huellaDeToken, pasoDelCodigo, secretoTotp, tokenAlAzar } from "./claves.js";
import { correoDeRecuperacion } from "./correo-recuperacion.js";
import type { CodigoRecuperacion, Cuenta, DesafioPendiente, Foto, Huella } from "./sesion.tipos.js";

/** Usuarios de prueba, uno por rol. Los demás gestores los crea el superadministrador (gestores.service.ts). */
const USUARIOS_DEMO: Omit<Cuenta, "clave">[] = [
  { usuario: "planeacion", id_usuario: "u-planeacion", nombre: "Planeación (demo)", rol: "planeacion", correo: "planeacion@cauce.example", foto_url: null },
  { usuario: "campo", id_usuario: "u-campo", nombre: "Campo (demo)", rol: "campo", correo: "campo@cauce.example", foto_url: null },
  { usuario: "datos", id_usuario: "u-datos", nombre: "Datos (demo)", rol: "admin_datos", correo: "datos@cauce.example", foto_url: null },
];

const DURACION = "8h";
/** El código para recuperar la clave vence a los 10 minutos y admite 5 intentos. */
const VIGENCIA_CODIGO_MS = 10 * 60_000;
const INTENTOS_CODIGO = 5;
/** Entre dos códigos para la misma cuenta pasa al menos un minuto: nadie llena un buzón ajeno. */
const ESPERA_ENTRE_CODIGOS_MS = 60_000;
const CODIGO_INVALIDO = "El código no es válido o ya venció: pide uno nuevo";

/** El desafío de la verificación en dos pasos vence a los 5 minutos y admite 5 códigos equivocados. */
const VIGENCIA_DESAFIO_MS = 5 * 60_000;
const INTENTOS_DESAFIO = 5;
const DESAFIO_VENCIDO = "La verificación venció: vuelve a ingresar con tu clave";

/** Firmas de los formatos de imagen aceptados: se mira el contenido, no la extensión ni lo que diga el navegador. */
function tipoDeImagen(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/**
 * Lo que sale de una cuenta: solo los campos del contrato, nombrados uno a uno. Nunca la huella de la clave, el secreto
 * de la verificación en dos pasos ni los datos internos de la sesión: un campo nuevo en la cuenta no sale por descuido.
 */
export function publico(cuenta: Cuenta): Usuario {
  const { id_usuario, nombre, correo, foto_url, rol } = cuenta;
  return { id_usuario, nombre, correo, foto_url, rol };
}

@Injectable()
export class SesionService {
  private readonly log = new Logger("Sesión");
  private readonly jwt: JwtService;
  /** Las cuentas viven en el proceso: los cambios de perfil y de clave se pierden al reiniciar. */
  private readonly cuentas: Cuenta[];
  /** Códigos pendientes para recuperar la clave, por id de usuario. */
  private readonly recuperaciones = new Map<string, CodigoRecuperacion>();
  /** Desafíos de verificación en dos pasos pendientes, por la huella de su token. */
  private readonly desafios = new Map<string, DesafioPendiente>();
  /** Para comparar aunque la cuenta no exista: así la respuesta tarda lo mismo. */
  private readonly huellaDeRelleno: Huella = huellaDe("relleno");

  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.jwt = new JwtService({ secret: config.secretoSesion, signOptions: { expiresIn: DURACION, algorithm: "HS256" }, verifyOptions: { algorithms: ["HS256"] } });
    // Misma clave de demostración, pero cada cuenta con su propia sal: las huellas no se repiten.
    this.cuentas = USUARIOS_DEMO.map((u) => ({ ...u, clave: huellaDe(config.claveDemo) }));
    if (config.superadmin) {
      this.cuentas.push({ usuario: "superadmin", id_usuario: "u-superadmin", nombre: "Superadministrador", rol: "superadmin", correo: config.superadmin.correo, foto_url: null, clave: huellaDe(config.superadmin.clave) });
    } else {
      this.log.warn("Sin SUPERADMIN_CORREO y SUPERADMIN_CLAVE no hay superadministrador: nadie puede crear cuentas de gestores");
    }
    if (config.secretoGenerado) this.log.warn("Sin SECRETO_SESION: se generó uno temporal y las sesiones se pierden al reiniciar");
  }

  /**
   * Comprueba usuario y clave y entrega un token firmado. El mismo error para usuario o clave mal: no se dice cuál.
   * El superadministrador no recibe la sesión todavía: recibe el desafío de la verificación en dos pasos.
   */
  iniciar(usuario: string, clave: string): RespuestaIngreso {
    // Se ingresa con el nombre de usuario o con el correo.
    const buscado = usuario.trim().toLowerCase();
    const cuenta = this.cuentas.find((u) => u.usuario === buscado || u.correo.toLowerCase() === buscado);
    // La clave se compara siempre, exista o no el usuario, para que la respuesta tarde lo mismo.
    const claveCorrecta = coincide(clave, cuenta?.clave ?? this.huellaDeRelleno);
    // Una cuenta invitada que aún no elige su clave no entra con ninguna.
    // Una cuenta sin acceso responde igual que una clave equivocada: no se revela que existe.
    if (!cuenta?.clave || cuenta.desactivada || !claveCorrecta) throw new ErrorApi(401, "Usuario o clave incorrectos");
    return cuenta.rol === "superadmin" ? this.desafioPara(cuenta) : this.sesionDe(cuenta);
  }

  /**
   * Primera vez: un secreto nuevo para la app de autenticación (y la clave del servidor pasa a ser temporal). Después:
   * pedir el código de la app. Un desafío nuevo anula los anteriores de la misma cuenta.
   */
  private desafioPara(cuenta: Cuenta): DesafioSegundoFactor {
    for (const [huella, d] of this.desafios) if (d.id_usuario === cuenta.id_usuario) this.desafios.delete(huella);
    const token = tokenAlAzar();
    const vence = Date.now() + VIGENCIA_DESAFIO_MS;
    if (cuenta.totp) {
      this.desafios.set(huellaDeToken(token), { id_usuario: cuenta.id_usuario, tipo: "verificar", vence, intentos: 0 });
      return { segundo_factor: "verificar", desafio: token };
    }
    const secreto = secretoTotp();
    this.desafios.set(huellaDeToken(token), { id_usuario: cuenta.id_usuario, tipo: "configurar", secreto, vence, intentos: 0 });
    return { segundo_factor: "configurar", desafio: token, otpauth_uri: enlaceTotp(cuenta.correo, secreto) };
  }

  /** Primera vez: comprueba un código de la app con el secreto nuevo, lo guarda, cambia la clave temporal y abre la sesión. */
  configurarSegundoFactor(desafio: string, codigo: string, nueva: string): Sesion {
    const { pendiente, cuenta } = this.desafioVigente(desafio, "configurar");
    if (cuenta.clave && coincide(nueva, cuenta.clave)) throw new ErrorApi(400, "La clave nueva debe ser distinta de la temporal");
    const paso = this.comprobarCodigo(pendiente, pendiente.secreto!, codigo, desafio);
    cuenta.totp = pendiente.secreto;
    cuenta.ultimoPasoTotp = paso;
    cuenta.clave = huellaDe(nueva);
    this.desafios.delete(huellaDeToken(desafio));
    return this.sesionDe(cuenta);
  }

  /** Ingresos siguientes: el código de la app abre la sesión. El mismo código no sirve dos veces. */
  verificarSegundoFactor(desafio: string, codigo: string): Sesion {
    const { pendiente, cuenta } = this.desafioVigente(desafio, "verificar");
    const paso = this.comprobarCodigo(pendiente, cuenta.totp!, codigo, desafio, cuenta.ultimoPasoTotp);
    cuenta.ultimoPasoTotp = paso;
    this.desafios.delete(huellaDeToken(desafio));
    return this.sesionDe(cuenta);
  }

  private desafioVigente(desafio: string, tipo: DesafioPendiente["tipo"]): { pendiente: DesafioPendiente; cuenta: Cuenta } {
    const huella = huellaDeToken(desafio);
    const pendiente = this.desafios.get(huella);
    const cuenta = pendiente ? this.cuentas.find((u) => u.id_usuario === pendiente.id_usuario) : undefined;
    if (!pendiente || pendiente.tipo !== tipo || !cuenta || cuenta.desactivada || Date.now() > pendiente.vence) {
      if (pendiente && Date.now() > pendiente.vence) this.desafios.delete(huella);
      throw new ErrorApi(400, DESAFIO_VENCIDO);
    }
    return { pendiente, cuenta };
  }

  /** El paso en que vale el código; si no vale, cuenta el intento y, al agotarlos, anula el desafío. */
  private comprobarCodigo(pendiente: DesafioPendiente, secreto: string, codigo: string, desafio: string, ultimoPaso?: number): number {
    const paso = pasoDelCodigo(secreto, codigo);
    if (paso !== null && (ultimoPaso === undefined || paso > ultimoPaso)) return paso;
    pendiente.intentos++;
    if (pendiente.intentos >= INTENTOS_DESAFIO) {
      this.desafios.delete(huellaDeToken(desafio));
      throw new ErrorApi(400, "Se agotaron los intentos: vuelve a ingresar con tu clave");
    }
    throw new ErrorApi(400, "El código no coincide: escribe el que muestra la app ahora (y revisa que la hora del celular esté bien)");
  }

  /** Usuario de un token válido, o null si el token no sirve (mal firmado, vencido o de un usuario que ya no existe). */
  usuarioDe(token: string): Usuario | null {
    try {
      const contenido = this.jwt.verify<{ sub?: string; g?: number }>(token);
      const cuenta = this.cuentas.find((u) => u.id_usuario === contenido.sub);
      if (!cuenta || cuenta.desactivada) return null;
      // Sesiones abiertas antes de quitarle el acceso no vuelven a valer al devolvérselo.
      if ((contenido.g ?? 0) !== (cuenta.generacion ?? 0)) return null;
      return publico(cuenta);
    } catch {
      return null;
    }
  }

  /** El propio usuario cambia su nombre o su correo. El rol no se cambia desde aquí. */
  actualizarPerfil(id_usuario: string, cambios: CambiosPerfil): Usuario {
    const cuenta = this.cuentaDe(id_usuario);
    if (cambios.correo !== undefined) {
      const correo = cambios.correo.trim().toLowerCase();
      // También contra el nombre de ingreso: el de un gestor invitado es el correo con el que se creó.
      if (this.cuentas.some((u) => u !== cuenta && (u.correo.toLowerCase() === correo || u.usuario === correo))) throw new ErrorApi(409, "Ese correo ya lo usa otra cuenta");
      cuenta.correo = correo;
    }
    if (cambios.nombre !== undefined) cuenta.nombre = cambios.nombre.trim();
    return publico(cuenta);
  }

  cambiarClave(id_usuario: string, cambio: CambioClave): void {
    const cuenta = this.cuentaDe(id_usuario);
    if (!cuenta.clave || !coincide(cambio.actual, cuenta.clave)) throw new ErrorApi(400, "La clave actual no es correcta");
    cuenta.clave = huellaDe(cambio.nueva);
  }

  /**
   * Manda un código de 6 dígitos al correo de la cuenta. No dice si la cuenta existe: quien llama responde 204 siempre,
   * y el envío no se espera, para que la respuesta tarde lo mismo exista o no.
   */
  pedirRecuperacion(correo: string): void {
    const cuenta = this.cuentaPorCorreo(correo);
    // Una cuenta invitada elige su primera clave con el enlace de la invitación, no con un código; una sin acceso, nada.
    // El superadministrador tampoco: un código por correo abriría la sesión sin el segundo paso. Recupera el acceso desde la
    // configuración del servidor (SUPERADMIN_CLAVE).
    if (!cuenta?.clave || cuenta.desactivada || cuenta.rol === "superadmin") return;
    const ahora = Date.now();
    const previa = this.recuperaciones.get(cuenta.id_usuario);
    if (previa && ahora - previa.pedido < ESPERA_ENTRE_CODIGOS_MS) return;
    const codigo = codigoAlAzar();
    this.recuperaciones.set(cuenta.id_usuario, { codigo: huellaDe(codigo), pedido: ahora, vence: ahora + VIGENCIA_CODIGO_MS, intentos: 0 });
    void this.enviarCodigo(cuenta, codigo);
  }

  /** Cambia la clave con el código recibido y abre la sesión, igual que el ingreso. */
  confirmarRecuperacion(correo: string, codigo: string, nueva: string): Sesion {
    const cuenta = this.cuentaPorCorreo(correo);
    const pendiente = cuenta ? this.recuperaciones.get(cuenta.id_usuario) : undefined;
    if (!cuenta || !pendiente || cuenta.desactivada || cuenta.rol === "superadmin" || Date.now() > pendiente.vence) {
      coincide(codigo, this.huellaDeRelleno);
      if (cuenta) this.recuperaciones.delete(cuenta.id_usuario);
      throw new ErrorApi(400, CODIGO_INVALIDO);
    }
    if (pendiente.intentos >= INTENTOS_CODIGO) {
      this.recuperaciones.delete(cuenta.id_usuario);
      throw new ErrorApi(400, "Se agotaron los intentos con ese código: pide uno nuevo");
    }
    pendiente.intentos++;
    if (!coincide(codigo, pendiente.codigo)) throw new ErrorApi(400, CODIGO_INVALIDO);
    this.recuperaciones.delete(cuenta.id_usuario);
    cuenta.clave = huellaDe(nueva);
    return this.sesionDe(cuenta);
  }

  /** Todas las cuentas, en el orden en que se crearon. */
  todas(): readonly Cuenta[] {
    return this.cuentas;
  }

  cuenta(id_usuario: string): Cuenta | undefined {
    return this.cuentas.find((u) => u.id_usuario === id_usuario);
  }

  /** Crea la cuenta de un gestor, sin clave: ingresa con su correo cuando la elija. */
  crear(datos: NuevoGestor): Cuenta {
    const correo = datos.correo.trim().toLowerCase();
    if (this.cuentas.some((u) => u.correo.toLowerCase() === correo || u.usuario === correo)) throw new ErrorApi(409, "Ese correo ya lo usa otra cuenta");
    const cuenta: Cuenta = { usuario: correo, id_usuario: `u-${randomUUID()}`, nombre: datos.nombre.trim(), rol: datos.rol, correo, foto_url: null, clave: null };
    this.cuentas.push(cuenta);
    return cuenta;
  }

  /** Solo para deshacer una cuenta recién creada cuya invitación no se pudo enviar. */
  quitar(id_usuario: string): void {
    const i = this.cuentas.findIndex((u) => u.id_usuario === id_usuario && u.clave === null);
    if (i >= 0) this.cuentas.splice(i, 1);
  }

  /** El gestor invitado elige su clave: la cuenta queda activa y se abre la sesión, igual que el ingreso. */
  activar(cuenta: Cuenta, clave: string): Sesion {
    cuenta.clave = huellaDe(clave);
    return this.sesionDe(cuenta);
  }

  /** Nuevo rol de un gestor. Vale desde su siguiente llamada: el rol de cada petición sale de la cuenta, no del token. */
  cambiarRol(cuenta: Cuenta, rol: Cuenta["rol"]): void {
    cuenta.rol = rol;
  }

  /** Le quita el acceso: no ingresa, no recupera la clave y las sesiones que tenía abiertas dejan de valer. */
  desactivar(cuenta: Cuenta): void {
    cuenta.desactivada = true;
    cuenta.generacion = (cuenta.generacion ?? 0) + 1;
    this.recuperaciones.delete(cuenta.id_usuario);
  }

  /** Le devuelve el acceso. Las sesiones de antes siguen sin valer: vuelve a ingresar. */
  reactivar(cuenta: Cuenta): void {
    cuenta.desactivada = false;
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

  /** Por Brevo si está configurado. Sin Brevo, en desarrollo el código sale en el log para poder probar; en producción, no. */
  private async enviarCodigo(cuenta: Cuenta, codigo: string): Promise<void> {
    const brevo = this.config.correo;
    if (!brevo) {
      if (this.config.produccion) this.log.warn("Se pidió recuperar una clave, pero sin Brevo configurado no se puede enviar el código");
      else this.log.warn(`[solo en desarrollo] Código para recuperar la clave de ${cuenta.correo}: ${codigo}`);
      return;
    }
    const { asunto, texto, html } = correoDeRecuperacion({
      nombre: cuenta.nombre,
      codigo,
      minutos: VIGENCIA_CODIGO_MS / 60_000,
      intentos: INTENTOS_CODIGO,
      urlWeb: this.config.urlWeb,
    });
    try {
      const r = await enviarCorreo(brevo, cuenta.correo, asunto, texto, html);
      if (!r.ok) this.log.warn(`Brevo respondió ${r.status} al enviar un código de recuperación`);
    } catch (error) {
      this.log.warn(`No se pudo llegar a Brevo para enviar un código de recuperación (${error instanceof Error ? error.name : "error"})`);
    }
  }

  private sesionDe(cuenta: Cuenta): Sesion {
    return { token: this.jwt.sign({ sub: cuenta.id_usuario, rol: cuenta.rol, g: cuenta.generacion ?? 0 }), usuario: publico(cuenta) };
  }

  private cuentaPorCorreo(correo: string): Cuenta | undefined {
    const buscado = correo.trim().toLowerCase();
    return this.cuentas.find((u) => u.correo.toLowerCase() === buscado);
  }

  private cuentaDe(id_usuario: string): Cuenta {
    const cuenta = this.cuentas.find((u) => u.id_usuario === id_usuario);
    if (!cuenta) throw new ErrorApi(401, "La sesión venció o no es válida: vuelve a ingresar");
    return cuenta;
  }
}
