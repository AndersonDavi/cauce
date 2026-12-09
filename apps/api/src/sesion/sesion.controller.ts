import { Body, Controller, Get, HttpCode, Inject, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { Sesion, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../comun/errores.filter.js";
import { UsuarioActual } from "./sesion.guard.js";
import { SesionService } from "./sesion.service.js";

const Credenciales = z.object({ usuario: z.string().min(1).max(100), clave: z.string().min(1).max(200) });

@ApiTags("Sesión")
@Controller("auth")
export class SesionController {
  constructor(@Inject(SesionService) private readonly sesion: SesionService) {}

  @Post("login")
  @HttpCode(200)
  @ApiOperation({ summary: "Ingresa con usuario y clave y entrega el token de la sesión (8 horas)" })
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
}
