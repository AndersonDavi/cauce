import { Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ApiFiltros, leerFiltros } from "../model/filtros.js";
import { DatosService } from "./datos.service.js";

// Todas las rutas son de funcionarios (RUTAS del contrato): sin sesión responden 401.
@ApiTags("Datos")
@ApiBearerAuth()
@Controller()
export class DatosController {
  constructor(@Inject(DatosService) private readonly datos: DatosService) {}

  @Get("zonas")
  @ApiOperation({ summary: "Zonas de amenaza vigentes en GeoJSON: polígonos alta y media, y cauces" })
  zonas() {
    return this.datos.zonas();
  }

  @Get("inmuebles")
  @ApiOperation({ summary: "Inmuebles como puntos GeoJSON [longitud, latitud], con el inmueble en properties (sin datos de sus personas)" })
  @ApiFiltros()
  inmuebles(@Query() query: unknown) {
    return this.datos.inmuebles(leerFiltros(query));
  }

  @Get("inmuebles/:id")
  @ApiOperation({ summary: "Un inmueble con su resultado, sin hogares ni conteos de personas" })
  inmueble(@Param("id") id: string) {
    return this.datos.inmueble(id);
  }

  @Get("eventos")
  @ApiOperation({ summary: "Emergencias históricas de la versión vigente" })
  eventos() {
    return this.datos.eventos();
  }

  @Get("costos")
  @ApiOperation({ summary: "Costos de referencia de la versión vigente" })
  costos() {
    return this.datos.costos();
  }
}
