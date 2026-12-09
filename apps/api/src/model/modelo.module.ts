import { Module } from "@nestjs/common";
import { ModeloController } from "./modelo.controller.js";
import { ModeloService } from "./modelo.service.js";

@Module({ controllers: [ModeloController], providers: [ModeloService], exports: [ModeloService] })
export class ModeloModule {}
