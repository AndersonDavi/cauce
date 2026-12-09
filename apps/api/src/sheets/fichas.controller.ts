import { Body, Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { FichasService } from "./fichas.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): crear, planeación y campo; leer, cualquiera con el código.
@ApiTags("Fichas para la familia")
@Controller("fichas")
export class FichasController {
  constructor(@Inject(FichasService) private readonly fichas: FichasService) {}

  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Crea (o devuelve) el código público de la ficha de una vivienda, para el enlace y el QR" })
  @ApiBody({ schema: { type: "object", required: ["id_inmueble"], properties: { id_inmueble: { type: "string", example: "INM-00001" } } } })
  crear(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.fichas.crear(cuerpo, usuario);
  }

  @Get(":codigo")
  @ApiOperation({ summary: "La ficha de la vivienda, sin cuenta: dirección, nivel de riesgo, por qué y qué hacer. Sin datos del hogar" })
  leer(@Param("codigo") codigo: string) {
    return this.fichas.leer(codigo);
  }
}
