import { Controller, Get, Header, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { PublicoService } from "./publico.service.js";

// Sin sesión: el contrato (RUTAS) declara estas dos rutas con el rol "publico". Solo agregados por zona.
// Cache-Control deja que nginx, un CDN y el navegador las guarden medio minuto: es lo que más visitas recibe.
const CACHE_PUBLICA = "public, max-age=30, stale-while-revalidate=60";

@ApiTags("Pública")
@Controller("publico")
export class PublicoController {
  constructor(@Inject(PublicoService) private readonly publico: PublicoService) {}

  @Get("zonas")
  @Header("Cache-Control", CACHE_PUBLICA)
  @ApiOperation({ summary: "Resumen por zona: inmuebles por nivel de riesgo y personas expuestas (sin datos de inmuebles ni hogares)" })
  zonas() {
    return this.publico.zonas();
  }

  @Get("zonas.geojson")
  @Header("Cache-Control", CACHE_PUBLICA)
  @ApiOperation({ summary: "Zonas de amenaza en GeoJSON: polígonos y cauces, sin inmuebles" })
  zonasGeo() {
    return this.publico.zonasGeo();
  }
}
