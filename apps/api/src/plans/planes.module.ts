import { Module } from "@nestjs/common";
import { ModeloModule } from "../model/modelo.module.js";
import { PlanesController, SimulacionController } from "./planes.controller.js";
import { PlanesService } from "./planes.service.js";

@Module({ imports: [ModeloModule], controllers: [PlanesController, SimulacionController], providers: [PlanesService] })
export class PlanesModule {}
