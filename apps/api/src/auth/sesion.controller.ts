import { Body, Controller, Delete, Get, HttpCode, Inject, Ip, Patch, Post, Put, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { Invitacion, RespuestaIngreso, Sesion, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { GestoresService } from "./gestores.service.js";
import { Limitador } from "./limitador.js";
import { UsuarioActual } from "./sesion.guard.js";
import { SesionService } from "./sesion.service.js";
import type { FotoMultipart } from "./sesion.tipos.js";

const Credenciales = z.object({ usuario: z.string().min(1).max(100), clave: z.string().min(1).max(200) });

const Perfil = z
  .object({ nombre: z.string().trim().min(2).max(80).optional(), correo: z.string().trim().max(120).email().optional() })
  .refine((p) => p.nombre !== undefined || p.correo !== undefined);

/** La clave nueva: mínimo 8 caracteres, con letras y números (docs/contrato.md). */
const ClaveNueva = z.string().min(8).max(200).regex(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/).regex(/\d/);
const Clave = z.object({ actual: z.string().min(1).max(200), nueva: ClaveNueva });
const REGLA_CLAVE = "La clave nueva debe tener al menos 8 caracteres, con letras y números";

const Correo = z.object({ correo: z.string().trim().max(120).email() });
const Confirmacion = z.object({ correo: z.string().trim().max(120).email(), codigo: z.string().trim().regex(/^\d{6}$/), nueva: ClaveNueva });

/** El token del enlace de invitación: 32 bytes en base64url. */
const Token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const ConsultaInvitacion = z.object({ token: Token });
const Aceptacion = z.object({ token: Token, nueva: ClaveNueva });
const ENLACE_INCOMPLETO = "El enlace está incompleto: ábrelo de nuevo desde el correo";

/** El código de la app de autenticación: 6 dígitos (se aceptan con espacios, como los muestran algunas apps). */
const CodigoApp = z.string().transform((c) => c.replace(/\s/g, "")).pipe(z.string().regex(/^\d{6}$/));
const Verificacion = z.object({ desafio: Token, codigo: CodigoApp });
const ConfiguracionDosPasos = z.object({ desafio: Token, codigo: CodigoApp, nueva: ClaveNueva });

const MINUTO = 60_000;
const DIEZ_MINUTOS = 10 * MINUTO;
const DEMASIADOS = "Demasiados intentos desde esta conexión: espera un momento y vuelve a intentar";

/** Máximo de la foto de perfil, según el contrato. */
const FOTO_MAXIMA = 2 * 1024 * 1024;

@ApiTags("Sesión")
@Controller("auth")
export class SesionController {
  /** Límites por dirección IP: frenan a quien prueba claves o códigos sin parar. */
  private readonly ingresos: Limitador;
  private readonly pedidosDeCodigo: Limitador;
  private readonly confirmaciones: Limitador;
  private readonly invitaciones: Limitador;
  private readonly segundosFactores: Limitador;

  constructor(
    @Inject(SesionService) private readonly sesion: SesionService,
    @Inject(GestoresService) private readonly gestores: GestoresService,
    @Inject(CONFIG) config: Config,
  ) {
    this.ingresos = new Limitador(config.limiteIngresos, MINUTO);
    this.pedidosDeCodigo = new Limitador(config.limiteRecuperacion, DIEZ_MINUTOS);
    this.confirmaciones = new Limitador(config.limiteRecuperacion * 4, DIEZ_MINUTOS);
    this.invitaciones = new Limitador(config.limiteRecuperacion * 4, DIEZ_MINUTOS);
    this.segundosFactores = new Limitador(config.limiteRecuperacion * 4, DIEZ_MINUTOS);
  }

  @Post("login")
  @HttpCode(200)
  @ApiOperation({ summary: "Ingresa con usuario (o correo) y clave y entrega el token de la sesión (8 horas). El superadministrador recibe antes un desafío de verificación en dos pasos" })
  @ApiBody({ schema: { type: "object", required: ["usuario", "clave"], properties: { usuario: { type: "string", example: "planeacion" }, clave: { type: "string" } } } })
  ingresar(@Body() cuerpo: unknown, @Ip() ip: string): RespuestaIngreso {
    if (!this.ingresos.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = Credenciales.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, "Faltan el usuario y la clave");
    return this.sesion.iniciar(datos.data.usuario, datos.data.clave);
  }

  @Post("segundo-factor/configurar")
  @HttpCode(200)
  @ApiOperation({ summary: "Primera vez: el código de la app recién configurada y la clave definitiva; abre la sesión" })
  @ApiBody({ schema: { type: "object", required: ["desafio", "codigo", "nueva"], properties: { desafio: { type: "string" }, codigo: { type: "string", example: "123456" }, nueva: { type: "string" } } } })
  configurarSegundoFactor(@Body() cuerpo: unknown, @Ip() ip: string): Sesion {
    if (!this.segundosFactores.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = ConfiguracionDosPasos.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, `Envía el código de 6 dígitos de la app y la clave nueva. ${REGLA_CLAVE}`);
    return this.sesion.configurarSegundoFactor(datos.data.desafio, datos.data.codigo, datos.data.nueva);
  }

  @Post("segundo-factor")
  @HttpCode(200)
  @ApiOperation({ summary: "El código de 6 dígitos de la app de autenticación; abre la sesión" })
  @ApiBody({ schema: { type: "object", required: ["desafio", "codigo"], properties: { desafio: { type: "string" }, codigo: { type: "string", example: "123456" } } } })
  verificarSegundoFactor(@Body() cuerpo: unknown, @Ip() ip: string): Sesion {
    if (!this.segundosFactores.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = Verificacion.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, "Escribe el código de 6 dígitos que muestra la app");
    return this.sesion.verificarSegundoFactor(datos.data.desafio, datos.data.codigo);
  }

  @Get("yo")
  @ApiBearerAuth()
  @ApiOperation({ summary: "El usuario de la sesión actual" })
  yo(@UsuarioActual() usuario: Usuario): Usuario {
    return usuario;
  }

  @Patch("yo")
  @ApiBearerAuth()
  @ApiOperation({ summary: "El usuario cambia su nombre o su correo" })
  @ApiBody({ schema: { type: "object", properties: { nombre: { type: "string" }, correo: { type: "string", format: "email" } } } })
  actualizarPerfil(@UsuarioActual() usuario: Usuario, @Body() cuerpo: unknown): Usuario {
    const datos = Perfil.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, "Envía un nombre (2 a 80 caracteres) o un correo válido");
    return this.sesion.actualizarPerfil(usuario.id_usuario, datos.data);
  }

  @Put("yo/foto")
  @UseInterceptors(FileInterceptor("foto", { limits: { fileSize: FOTO_MAXIMA, files: 1 } }))
  @ApiBearerAuth()
  @ApiOperation({ summary: "Sube la foto de perfil (JPG, PNG o WebP, máximo 2 MB)" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", required: ["foto"], properties: { foto: { type: "string", format: "binary" } } } })
  subirFoto(@UsuarioActual() usuario: Usuario, @UploadedFile() foto: FotoMultipart | undefined): Usuario {
    if (!foto) throw new ErrorApi(400, "Falta la foto (campo «foto»)");
    return this.sesion.ponerFoto(usuario.id_usuario, { contenido: foto.buffer });
  }

  @Delete("yo/foto")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Quita la foto de perfil" })
  quitarFoto(@UsuarioActual() usuario: Usuario): Usuario {
    return this.sesion.quitarFoto(usuario.id_usuario);
  }

  @Post("yo/clave")
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cambia la clave; exige la actual" })
  @ApiBody({ schema: { type: "object", required: ["actual", "nueva"], properties: { actual: { type: "string" }, nueva: { type: "string", minLength: 8 } } } })
  cambiarClave(@UsuarioActual() usuario: Usuario, @Body() cuerpo: unknown): void {
    const datos = Clave.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, REGLA_CLAVE);
    this.sesion.cambiarClave(usuario.id_usuario, datos.data);
  }

  @Post("recuperar")
  @HttpCode(204)
  @ApiOperation({ summary: "Manda un código de 6 dígitos al correo de la cuenta para recuperar la clave. Responde 204 exista o no la cuenta" })
  @ApiBody({ schema: { type: "object", required: ["correo"], properties: { correo: { type: "string", format: "email" } } } })
  recuperar(@Body() cuerpo: unknown, @Ip() ip: string): void {
    if (!this.pedidosDeCodigo.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = Correo.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, "Escribe el correo de tu cuenta");
    this.sesion.pedirRecuperacion(datos.data.correo);
  }

  @Post("recuperar/confirmar")
  @HttpCode(200)
  @ApiOperation({ summary: "Cambia la clave con el código recibido (vence a los 10 minutos, 5 intentos) y abre la sesión" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["correo", "codigo", "nueva"],
      properties: { correo: { type: "string", format: "email" }, codigo: { type: "string", example: "004217" }, nueva: { type: "string", minLength: 8 } },
    },
  })
  confirmar(@Body() cuerpo: unknown, @Ip() ip: string): Sesion {
    if (!this.confirmaciones.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = Confirmacion.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, `Faltan el correo y el código de 6 dígitos, o la clave no cumple: ${REGLA_CLAVE.toLowerCase()}`);
    return this.sesion.confirmarRecuperacion(datos.data.correo, datos.data.codigo, datos.data.nueva);
  }

  @Post("invitacion")
  @HttpCode(200)
  @ApiOperation({ summary: "De quién es la invitación de un enlace (nombre, correo, rol y vencimiento), para mostrarlo antes de pedir la clave" })
  @ApiBody({ schema: { type: "object", required: ["token"], properties: { token: { type: "string" } } } })
  invitacion(@Body() cuerpo: unknown, @Ip() ip: string): Invitacion {
    if (!this.invitaciones.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = ConsultaInvitacion.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, ENLACE_INCOMPLETO);
    return this.gestores.consultar(datos.data.token);
  }

  @Post("invitacion/aceptar")
  @HttpCode(200)
  @ApiOperation({ summary: "El gestor invitado elige su clave con el token del enlace (48 horas, un solo uso) y queda con la sesión abierta" })
  @ApiBody({ schema: { type: "object", required: ["token", "nueva"], properties: { token: { type: "string" }, nueva: { type: "string", minLength: 8 } } } })
  aceptarInvitacion(@Body() cuerpo: unknown, @Ip() ip: string): Promise<Sesion> {
    if (!this.invitaciones.permitir(ip)) throw new ErrorApi(429, DEMASIADOS);
    const datos = Aceptacion.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, ConsultaInvitacion.safeParse(cuerpo).success ? REGLA_CLAVE : ENLACE_INCOMPLETO);
    return this.gestores.aceptar(datos.data.token, datos.data.nueva);
  }
}
