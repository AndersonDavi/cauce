import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { SesionController } from "./sesion.controller.js";
import { SesionGuard } from "./sesion.guard.js";
import { SesionService } from "./sesion.service.js";

/** Sesión y roles. El guardia queda puesto en todas las rutas de la API. */
@Module({
  controllers: [SesionController],
  providers: [SesionService, { provide: APP_GUARD, useClass: SesionGuard }],
  exports: [SesionService],
})
export class SesionModule {}
