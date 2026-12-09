import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Publica } from "../sesion/sesion.guard.js";
import { SaludService } from "./salud.service.js";

@ApiTags("Salud")
@Controller("salud")
export class SaludController {
  constructor(@Inject(SaludService) private readonly salud: SaludService) {}

  @Get()
  @Publica()
  @ApiOperation({ summary: "Estado de la API (sin datos)" })
  estado() {
    return this.salud.estado();
  }
}
