import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Gestor, Invitacion, NuevoGestor, RolGestor, Sesion, Usuario } from "@cauce/contrato";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { enviarCorreo } from "../common/correo.js";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { huellaDeToken, tokenAlAzar } from "./claves.js";
import { SesionService, publico } from "./sesion.service.js";
import type { Cuenta, InvitacionPendiente } from "./sesion.tipos.js";

/** El enlace para elegir la clave vence a las 48 horas y sirve una sola vez. */
const VIGENCIA_MS = 48 * 60 * 60_000;
const VIGENCIA_TEXTO = "48 horas";
/** Entre dos enlaces para la misma cuenta pasa al menos un minuto: nadie llena un buzón ajeno. */
const ESPERA_ENTRE_ENLACES_MS = 60_000;
/** El mismo mensaje si el token no existe, ya se usó o venció: no se dice cuál. */
const ENLACE_INVALIDO = "El enlace no es válido o ya venció: pide a quien administra las cuentas que te envíe uno nuevo";

const NOMBRE_ROL: Record<RolGestor, string> = { planeacion: "Planeación", campo: "Funcionario de campo", admin_datos: "Administrador de datos" };

/**
 * Cuentas de los gestores. El superadministrador las crea con nombre, correo y rol; al correo llega un enlace con un
 * token de un solo uso y el gestor elige su propia clave: nadie más la conoce. Las invitaciones viven en el proceso,
 * como las cuentas: un enlace enviado deja de servir si la API se reinicia.
 */
@Injectable()
export class GestoresService {
  private readonly log = new Logger("Gestores");
  /** Invitaciones enviadas, por la huella de su token. Una por cuenta: la nueva reemplaza a la anterior. */
  private readonly invitaciones = new Map<string, InvitacionPendiente>();

  constructor(
    @Inject(SesionService) private readonly sesion: SesionService,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  listar(): Gestor[] {
    return this.sesion.todas().map((cuenta) => this.gestorDe(cuenta));
  }

  /** Crea la cuenta y manda el enlace. Si el correo no sale, la cuenta no queda creada. */
  async invitar(datos: NuevoGestor, por: Usuario): Promise<Gestor> {
    const cuenta = this.sesion.crear(datos);
    try {
      await this.enviarEnlace(cuenta, por);
    } catch (error) {
      this.sesion.quitar(cuenta.id_usuario);
      throw error;
    }
    await this.auditoria.registrar(por.nombre, "cuenta", `Invitó a ${cuenta.correo} con el rol ${cuenta.rol}`);
    return this.gestorDe(cuenta);
  }

  /** Manda un enlace nuevo a una cuenta que aún no elige su clave. El anterior deja de servir. */
  async reenviar(id_usuario: string, por: Usuario): Promise<Gestor> {
    const cuenta = this.sesion.cuenta(id_usuario);
    if (!cuenta) throw new ErrorApi(404, "No existe esa cuenta");
    if (cuenta.clave) throw new ErrorApi(409, "Esa cuenta ya eligió su clave: si la olvidó, la recupera desde el ingreso");
    const previa = this.invitacionDe(id_usuario)?.[1];
    if (previa && Date.now() - previa.enviada < ESPERA_ENTRE_ENLACES_MS) throw new ErrorApi(429, "Espera un minuto antes de enviar otro enlace a esta cuenta");
    await this.enviarEnlace(cuenta, por);
    await this.auditoria.registrar(por.nombre, "cuenta", `Reenvió la invitación a ${cuenta.correo}`);
    return this.gestorDe(cuenta);
  }

  /** De quién es la invitación de un enlace, para mostrarlo antes de pedir la clave. */
  consultar(token: string): Invitacion {
    const { cuenta, invitacion } = this.pendiente(token);
    return { nombre: cuenta.nombre, correo: cuenta.correo, rol: cuenta.rol as RolGestor, vence: new Date(invitacion.vence).toISOString() };
  }

  /** El gestor elige su clave: la cuenta queda activa, el enlace deja de servir y se abre la sesión. */
  async aceptar(token: string, nueva: string): Promise<Sesion> {
    const { cuenta } = this.pendiente(token);
    this.invitaciones.delete(huellaDeToken(token));
    const sesion = this.sesion.activar(cuenta, nueva);
    await this.auditoria.registrar(cuenta.nombre, "cuenta", "Eligió su clave y activó la cuenta");
    return sesion;
  }

  /** La invitación vigente de un token, o el error de enlace no válido. */
  private pendiente(token: string): { cuenta: Cuenta; invitacion: InvitacionPendiente } {
    const invitacion = this.invitaciones.get(huellaDeToken(token));
    const cuenta = invitacion ? this.sesion.cuenta(invitacion.id_usuario) : undefined;
    if (!invitacion || !cuenta || cuenta.clave || Date.now() > invitacion.vence) throw new ErrorApi(400, ENLACE_INVALIDO);
    return { cuenta, invitacion };
  }

  private invitacionDe(id_usuario: string): [string, InvitacionPendiente] | undefined {
    for (const par of this.invitaciones) if (par[1].id_usuario === id_usuario) return par;
    return undefined;
  }

  private gestorDe(cuenta: Cuenta): Gestor {
    const invitacion = cuenta.clave ? undefined : this.invitacionDe(cuenta.id_usuario)?.[1];
    return { ...publico(cuenta), estado: cuenta.clave ? "activo" : "invitado", invitacion_vence: invitacion ? new Date(invitacion.vence).toISOString() : null };
  }

  /**
   * Genera el token, manda el correo y, solo si salió, deja esa invitación como la única de la cuenta. Si no sale,
   * lanza el error y la invitación anterior (si había) sigue igual.
   */
  private async enviarEnlace(cuenta: Cuenta, por: Usuario): Promise<void> {
    const token = tokenAlAzar();
    // El token va después del #: el navegador no lo manda al servidor ni queda en los registros de nginx.
    const enlace = `${this.config.urlWeb}/#/invitacion/${token}`;
    await this.enviar(cuenta, por, enlace);
    const previa = this.invitacionDe(cuenta.id_usuario);
    if (previa) this.invitaciones.delete(previa[0]);
    const ahora = Date.now();
    this.invitaciones.set(huellaDeToken(token), { id_usuario: cuenta.id_usuario, enviada: ahora, vence: ahora + VIGENCIA_MS });
  }

  /** Por Brevo si está configurado. Sin Brevo, en desarrollo el enlace sale en el log para poder probar; en producción no se puede invitar. */
  private async enviar(cuenta: Cuenta, por: Usuario, enlace: string): Promise<void> {
    const brevo = this.config.correo;
    if (!brevo) {
      if (this.config.produccion) throw new ErrorApi(503, "El correo no está configurado en el servidor: no se puede enviar la invitación");
      this.log.warn(`[solo en desarrollo] Enlace de invitación para ${cuenta.correo}: ${enlace}`);
      return;
    }
    const texto = [
      `Hola, ${cuenta.nombre}:`,
      `${por.nombre} te creó una cuenta en Cauce con el rol ${NOMBRE_ROL[cuenta.rol as RolGestor]}.`,
      `Para elegir tu clave y entrar, abre este enlace:\n${enlace}`,
      `El enlace vence en ${VIGENCIA_TEXTO} y sirve una sola vez. Después ingresas con este correo y la clave que elijas.`,
      "Si no esperabas este correo, ignóralo: sin el enlace nadie puede usar la cuenta.",
    ].join("\n\n");
    let respuesta: Response;
    try {
      respuesta = await enviarCorreo(brevo, cuenta.correo, "Tu cuenta en Cauce: elige tu clave", texto);
    } catch (error) {
      this.log.warn(`No se pudo llegar a Brevo para enviar una invitación (${error instanceof Error ? error.name : "error"})`);
      throw new ErrorApi(502, "No se pudo enviar el correo de la invitación: intenta de nuevo");
    }
    if (!respuesta.ok) {
      this.log.warn(`Brevo respondió ${respuesta.status} al enviar una invitación`);
      throw new ErrorApi(502, "No se pudo enviar el correo de la invitación: revisa la dirección e intenta de nuevo");
    }
  }
}
