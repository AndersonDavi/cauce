import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { Sesion, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { UsuarioActual } from "./sesion.guard.js";
import { SesionService } from "./sesion.service.js";
import type { FotoMultipart } from "./sesion.tipos.js";

const Credenciales = z.object({ usuario: z.string().min(1).max(100), clave: z.string().min(1).max(200) });

const Perfil = z
  .object({ nombre: z.string().trim().min(2).max(80).optional(), correo: z.string().trim().max(120).email().optional() })
  .refine((p) => p.nombre !== undefined || p.correo !== undefined);

/** La clave nueva: mínimo 8 caracteres, con letras y números (docs/contrato.md). */
const Clave = z.object({
  actual: z.string().min(1).max(200),
  nueva: z.string().min(8).max(200).regex(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/).regex(/\d/),
});

/** Máximo de la foto de perfil, según el contrato. */
const FOTO_MAXIMA = 2 * 1024 * 1024;

@ApiTags("Sesión")
@Controller("auth")
export class SesionController {
  constructor(@Inject(SesionService) private readonly sesion: SesionService) {}

  @Post("login")
  @HttpCode(200)
  @ApiOperation({ summary: "Ingresa con usuario (o correo) y clave y entrega el token de la sesión (8 horas)" })
  @ApiBody({ schema: { type: "object", required: ["usuario", "clave"], properties: { usuario: { type: "string", example: "planeacion" }, clave: { type: "string" } } } })
  ingresar(@Body() cuerpo: unknown): Sesion {
    const datos = Credenciales.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, "Faltan el usuario y la clave");
    return this.sesion.iniciar(datos.data.usuario, datos.data.clave);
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
    if (!datos.success) throw new ErrorApi(400, "La clave nueva debe tener al menos 8 caracteres, con letras y números");
    this.sesion.cambiarClave(usuario.id_usuario, datos.data);
  }
}
