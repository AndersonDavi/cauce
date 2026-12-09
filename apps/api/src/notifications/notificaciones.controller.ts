import { Body, Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { NotificacionesService } from "./notificaciones.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): la bandeja la ven los funcionarios; crear, aprobar y descartar,
// solo planeación. Nada sale sin aprobación.
@ApiTags("Notificaciones")
@ApiBearerAuth()
@Controller("notificaciones")
export class NotificacionesController {
  constructor(@Inject(NotificacionesService) private readonly notificaciones: NotificacionesService) {}

  @Get()
  @ApiOperation({ summary: "La bandeja de avisos: borradores por aprobar (incluidos los de las alertas de lluvia) y avisos ya resueltos" })
  listar() {
    return this.notificaciones.listar();
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: "Crea un borrador. A hogares, el servidor elige los que aceptaron avisos y prefieren ese canal" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["tipo", "canal", "id_zona", "mensaje"],
      properties: {
        tipo: { type: "string", enum: ["alerta_zona", "hogar"] },
        canal: { type: "string", enum: ["telegram", "correo", "sms", "whatsapp", "llamada"] },
        id_zona: { type: "string", example: "ZI-01" },
        mensaje: { type: "string", maxLength: 1000 },
        fuente_texto: { type: "string", enum: ["qvac", "plantilla"] },
      },
    },
  })
  crear(@Body() cuerpo: unknown) {
    return this.notificaciones.crear(cuerpo);
  }

  @Post(":id/aprobar")
  @HttpCode(200)
  @ApiOperation({ summary: "Aprueba un borrador (con el texto corregido, si viene) y lo envía: Telegram y correo de verdad si están configurados; el resto, simulado" })
  @ApiBody({ required: false, schema: { type: "object", properties: { mensaje: { type: "string", maxLength: 1000 } } } })
  aprobar(@Param("id") id: string, @Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.notificaciones.aprobar(id, cuerpo, usuario);
  }

  @Post(":id/descartar")
  @HttpCode(204)
  @ApiOperation({ summary: "Quita un borrador de la bandeja; queda en el historial con quién y cuándo" })
  descartar(@Param("id") id: string, @UsuarioActual() usuario: Usuario) {
    return this.notificaciones.descartar(id, usuario);
  }
}
