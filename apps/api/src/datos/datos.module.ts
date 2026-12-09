import { Module } from "@nestjs/common";
import { ModeloModule } from "../modelo/modelo.module.js";
import { DatosController } from "./datos.controller.js";
import { DatosService } from "./datos.service.js";

@Module({ imports: [ModeloModule], controllers: [DatosController], providers: [DatosService], exports: [DatosService] })
export class DatosModule {}
