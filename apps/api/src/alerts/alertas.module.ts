import { Module } from "@nestjs/common";
import { LluviaModule } from "../rain/lluvia.module.js";
import { AlertasController } from "./alertas.controller.js";
import { AlertasService } from "./alertas.service.js";

@Module({ imports: [LluviaModule], controllers: [AlertasController], providers: [AlertasService], exports: [AlertasService] })
export class AlertasModule {}
