import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AlertasService } from "./alertas.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): las alertas las ven los funcionarios y la consulta pública,
// porque no traen datos de personas (zona, estación, lluvia y umbral).
@ApiTags("Alertas")
@Controller("alertas")
export class AlertasController {
  constructor(@Inject(AlertasService) private readonly alertas: AlertasService) {}

  @Get()
  @ApiOperation({ summary: "Zonas cuya lluvia pasó su umbral: una alerta por zona con la lectura más alta, de la que más lo pasó a la que menos" })
  listar() {
    return this.alertas.alertas();
  }
}
