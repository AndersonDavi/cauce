import { Module } from "@nestjs/common";
import { CargasController } from "./cargas.controller.js";
import { CargasService } from "./cargas.service.js";

@Module({ controllers: [CargasController], providers: [CargasService], exports: [CargasService] })
export class CargasModule {}
