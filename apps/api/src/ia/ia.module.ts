import { Module } from "@nestjs/common";
import { DatosModule } from "../datos/datos.module.js";
import { ModeloModule } from "../modelo/modelo.module.js";
import { IaController } from "./ia.controller.js";
import { IaService } from "./ia.service.js";
import { QvacCliente } from "./qvac.cliente.js";

@Module({ imports: [ModeloModule, DatosModule], controllers: [IaController], providers: [IaService, QvacCliente], exports: [IaService] })
export class IaModule {}
