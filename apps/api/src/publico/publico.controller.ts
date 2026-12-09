import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { PublicoService } from "./publico.service.js";

// Sin sesión: el contrato (RUTAS) declara estas dos rutas con el rol "publico". Solo agregados por zona.
@ApiTags("Pública")
@Controller("publico")
export class PublicoController {
  constructor(@Inject(PublicoService) private readonly publico: PublicoService) {}

  @Get("zonas")
  @ApiOperation({ summary: "Resumen por zona: inmuebles por nivel de riesgo y personas expuestas (sin datos de inmuebles ni hogares)" })
  zonas() {
    return this.publico.zonas();
  }

  @Get("zonas.geojson")
  @ApiOperation({ summary: "Zonas de amenaza en GeoJSON: polígonos y cauces, sin inmuebles" })
  zonasGeo() {
    return this.publico.zonasGeo();
  }
}
