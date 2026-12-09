import { Global, Module } from "@nestjs/common";
import { AuditoriaController } from "./auditoria.controller.js";
import { AuditoriaService } from "./auditoria.service.js";

/** Global: cualquier módulo puede dejar una entrada de auditoría sin importarlo. */
@Global()
@Module({ controllers: [AuditoriaController], providers: [AuditoriaService], exports: [AuditoriaService] })
export class AuditoriaModule {}
