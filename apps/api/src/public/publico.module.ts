import { Module } from "@nestjs/common";
import { AlertasModule } from "../alerts/alertas.module.js";
import { DatosModule } from "../data/datos.module.js";
import { ModeloModule } from "../model/modelo.module.js";
import { PublicoController } from "./publico.controller.js";
import { PublicoService } from "./publico.service.js";

@Module({ imports: [ModeloModule, DatosModule, AlertasModule], controllers: [PublicoController], providers: [PublicoService] })
export class PublicoModule {}
