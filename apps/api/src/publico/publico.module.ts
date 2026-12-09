import { Module } from "@nestjs/common";
import { DatosModule } from "../datos/datos.module.js";
import { ModeloModule } from "../modelo/modelo.module.js";
import { PublicoController } from "./publico.controller.js";
import { PublicoService } from "./publico.service.js";

@Module({ imports: [ModeloModule, DatosModule], controllers: [PublicoController], providers: [PublicoService] })
export class PublicoModule {}
