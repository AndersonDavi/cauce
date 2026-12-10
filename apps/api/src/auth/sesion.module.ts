import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { GestoresController } from "./gestores.controller.js";
import { GestoresService } from "./gestores.service.js";
import { SesionController } from "./sesion.controller.js";
import { SesionGuard } from "./sesion.guard.js";
import { SesionService } from "./sesion.service.js";

/** Sesión, roles y cuentas de los gestores. El guardia queda puesto en todas las rutas de la API. */
@Module({
  controllers: [SesionController, GestoresController],
  providers: [SesionService, GestoresService, { provide: APP_GUARD, useClass: SesionGuard }],
  exports: [SesionService],
})
export class SesionModule {}
