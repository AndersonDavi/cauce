import { Body, Controller, Get, Inject, Put, Query, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiProduces, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { ApiFiltros, leerFiltros } from "./filtros.js";
import { ModeloService } from "./modelo.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): consultan los funcionarios; los parámetros los cambia planeación.
@ApiTags("Modelo")
@ApiBearerAuth()
@Controller()
export class ModeloController {
  constructor(@Inject(ModeloService) private readonly modelo: ModeloService) {}

  @Get("modelo/parametros")
  @ApiOperation({ summary: "Pesos y cortes del modelo: los guardados o los de por defecto" })
  parametros() {
    return this.modelo.parametros();
  }

  @Put("modelo/parametros")
  @ApiOperation({ summary: "Guarda pesos y cortes; los resultados se recalculan con ellos" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["pesos", "cortes"],
      properties: {
        pesos: { type: "object", description: "Entre 0 y 1; wf + ws = 1", properties: { wf: { type: "number" }, ws: { type: "number" } } },
        cortes: { type: "object", description: "0 < medio < alto < critico <= 100", properties: { medio: { type: "number" }, alto: { type: "number" }, critico: { type: "number" } } },
      },
    },
  })
  guardarParametros(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.modelo.guardarParametros(cuerpo, usuario);
  }

  @Get("resultados")
  @ApiOperation({ summary: "Riesgo por inmueble, del más urgente al menos; la posición es la global aunque se filtre" })
  @ApiFiltros()
  async resultados(@Query() query: unknown) {
    return (await this.modelo.consultar(leerFiltros(query))).resultados;
  }

  @Get("resultados.csv")
  @ApiOperation({ summary: "Entregable 2: id_inmueble, puntaje, nivel y posición en CSV, ordenado por posición" })
  @ApiProduces("text/csv")
  @ApiFiltros()
  async resultadosCsv(@Query() query: unknown, @Res({ passthrough: true }) respuesta: Response) {
    const csv = await this.modelo.csv(leerFiltros(query));
    // Las cabeceras de descarga se ponen solo si hay archivo: un error sigue saliendo como JSON.
    respuesta.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="resultados.csv"' });
    return csv;
  }

  @Get("indicadores")
  @ApiOperation({ summary: "Inmuebles y personas por nivel de riesgo, sobre los inmuebles que pasan los filtros" })
  @ApiFiltros()
  indicadores(@Query() query: unknown) {
    return this.modelo.indicadores(leerFiltros(query));
  }
}
