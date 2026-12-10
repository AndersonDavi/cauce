import { Body, Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { NotificacionesService } from "./notificaciones.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): la bandeja la ven los funcionarios; crear, aprobar y descartar,
// solo planeación. Las alertas de lluvia recientes salen solas si nadie las revisa a tiempo.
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
  @ApiOperation({ summary: "Aprueba un borrador (con el texto corregido, si viene) y lo envía: Telegram, WhatsApp y correo de verdad si están configurados; el resto, simulado" })
  @ApiBody({ required: false, schema: { type: "object", properties: { mensaje: { type: "string", maxLength: 1000 } } } })
  aprobar(@Param("id") id: string, @Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.notificaciones.aprobar(id, cuerpo, usuario);
  }

  @Post(":id/aclarar")
  @HttpCode(200)
  @ApiOperation({ summary: "Un aviso ya enviado a la zona resultó falso: manda por el mismo canal un mensaje que levanta la alerta" })
  @ApiBody({ required: false, schema: { type: "object", properties: { mensaje: { type: "string", maxLength: 1000 } } } })
  aclarar(@Param("id") id: string, @Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.notificaciones.aclarar(id, cuerpo, usuario);
  }

  @Post(":id/descartar")
  @HttpCode(204)
  @ApiOperation({ summary: "Quita un borrador de la bandeja; queda en el historial con quién y cuándo" })
  descartar(@Param("id") id: string, @UsuarioActual() usuario: Usuario) {
    return this.notificaciones.descartar(id, usuario);
  }
}

/** Simulacro de lluvia: va aquí y no en Alertas porque además deja los borradores de la bandeja. */
@ApiTags("Alertas")
@ApiBearerAuth()
@Controller("alertas")
export class SimulacroController {
  constructor(@Inject(NotificacionesService) private readonly notificaciones: NotificacionesService) {}

  @Post("simular")
  @HttpCode(201)
  @ApiOperation({ summary: "Simulacro: lluvia sobre el umbral de una zona, ahora. Deja la alerta y sus borradores, que salen solos si nadie los revisa a tiempo" })
  @ApiBody({ schema: { type: "object", required: ["id_zona"], properties: { id_zona: { type: "string", example: "ZI-04" } } } })
  simular(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.notificaciones.simular(cuerpo, usuario);
  }
}
