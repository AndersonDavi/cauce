import { Controller, Get, Inject, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { LluviaService } from "./lluvia.service.js";

// Rutas de funcionarios (RUTAS del contrato): sin sesión responden 401.
@ApiTags("Lluvia")
@ApiBearerAuth()
@Controller("lluvia")
export class LluviaController {
  constructor(@Inject(LluviaService) private readonly lluvia: LluviaService) {}

  @Get("estaciones")
  @ApiOperation({ summary: "Estaciones de lluvia con las zonas que cubre cada una" })
  estaciones() {
    return this.lluvia.estaciones();
  }

  @Get()
  @ApiOperation({ summary: "Lluvia horaria en mm; la fecha va como AAAA-MM-DD HH:mm en hora local" })
  @ApiQuery({ name: "id_estacion", required: false, description: "Por ejemplo, EST-01" })
  @ApiQuery({ name: "desde", required: false, description: "AAAA-MM-DD o AAAA-MM-DD HH:mm" })
  @ApiQuery({ name: "hasta", required: false, description: "AAAA-MM-DD (incluye el día completo) o AAAA-MM-DD HH:mm" })
  lecturas(@Query() query: unknown) {
    return this.lluvia.lecturas(query);
  }
}
