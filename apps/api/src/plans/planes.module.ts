import { Module } from "@nestjs/common";
import { ModeloModule } from "../model/modelo.module.js";
import { PlanesController } from "./planes.controller.js";
import { PlanesService } from "./planes.service.js";

@Module({ imports: [ModeloModule], controllers: [PlanesController], providers: [PlanesService] })
export class PlanesModule {}
