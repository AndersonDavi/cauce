import { Body, Controller, Get, HttpCode, Inject, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { VisitasService } from "./visitas.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): consultan campo y planeación; registra el funcionario de campo.
@ApiTags("Visitas de campo")
@ApiBearerAuth()
@Controller("visitas")
export class VisitasController {
  constructor(@Inject(VisitasService) private readonly visitas: VisitasService) {}

  @Get()
  @ApiOperation({ summary: "Visitas registradas, en el orden en que se hicieron" })
  @ApiQuery({ name: "funcionario", required: false, description: "Solo las de este funcionario (su nombre)" })
  listar(@Query() query: unknown) {
    return this.visitas.listar(query);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: "Registra una visita: el funcionario es quien tiene la sesión. No cambia el puntaje hasta una nueva carga" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["id_inmueble"],
      properties: {
        id_inmueble: { type: "string", example: "INM-00001" },
        estado_estructural: { type: "string", enum: ["Bueno", "Regular", "Malo"], nullable: true },
        observaciones: { type: "string", maxLength: 2000 },
      },
    },
  })
  registrar(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.visitas.registrar(cuerpo, usuario);
  }
}
