import { Module } from "@nestjs/common";
import { AlertasModule } from "../alerts/alertas.module.js";
import { LluviaModule } from "../rain/lluvia.module.js";
import { NotificacionesController } from "./notificaciones.controller.js";
import { NotificacionesService } from "./notificaciones.service.js";

@Module({ imports: [AlertasModule, LluviaModule], controllers: [NotificacionesController], providers: [NotificacionesService] })
export class NotificacionesModule {}
