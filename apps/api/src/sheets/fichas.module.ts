import { Module } from "@nestjs/common";
import { ModeloModule } from "../model/modelo.module.js";
import { FichasController } from "./fichas.controller.js";
import { FichasService } from "./fichas.service.js";

@Module({ imports: [ModeloModule], controllers: [FichasController], providers: [FichasService] })
export class FichasModule {}
