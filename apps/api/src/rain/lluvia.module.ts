import { Module } from "@nestjs/common";
import { LluviaController } from "./lluvia.controller.js";
import { LluviaService } from "./lluvia.service.js";

@Module({ controllers: [LluviaController], providers: [LluviaService], exports: [LluviaService] })
export class LluviaModule {}
