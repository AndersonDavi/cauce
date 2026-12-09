import { Controller, Get, Inject } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AuditoriaService } from "./auditoria.service.js";

// Quién puede cada ruta lo decide el contrato (RUTAS): la auditoría la consultan planeación y el administrador de datos.
@ApiTags("Auditoría")
@ApiBearerAuth()
@Controller("auditoria")
export class AuditoriaController {
  constructor(@Inject(AuditoriaService) private readonly auditoria: AuditoriaService) {}

  @Get()
  @ApiOperation({ summary: "Quién hizo qué: cargas, cambios de pesos y planes guardados y aprobados, de lo más reciente a lo más antiguo" })
  listar() {
    return this.auditoria.listar();
  }
}
