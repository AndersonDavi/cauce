import { Module } from "@nestjs/common";
import { SesionModule } from "../auth/sesion.module.js";
import { VisitasController } from "./visitas.controller.js";
import { VisitasService } from "./visitas.service.js";

@Module({ imports: [SesionModule], controllers: [VisitasController], providers: [VisitasService], exports: [VisitasService] })
export class VisitasModule {}
