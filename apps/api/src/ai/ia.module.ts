import { VisitasModule } from "../visits/visitas.module.js";
import { Module } from "@nestjs/common";
import { DatosModule } from "../data/datos.module.js";
import { ModeloModule } from "../model/modelo.module.js";
import { ChatService } from "./chat.service.js";
import { IaController } from "./ia.controller.js";
import { IaService } from "./ia.service.js";
import { QvacCliente } from "./qvac.cliente.js";

@Module({ imports: [ModeloModule, DatosModule, VisitasModule], controllers: [IaController], providers: [IaService, ChatService, QvacCliente], exports: [IaService] })
export class IaModule {}
