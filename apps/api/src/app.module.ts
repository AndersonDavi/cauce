import { type DynamicModule, Module } from "@nestjs/common";
import { AlertasModule } from "./alerts/alertas.module.js";
import { AuditoriaModule } from "./audit/auditoria.module.js";
import { CargasModule } from "./uploads/cargas.module.js";
import type { Config } from "./config.js";
import { DatosModule } from "./data/datos.module.js";
import { IaModule } from "./ai/ia.module.js";
import { LluviaModule } from "./rain/lluvia.module.js";
import { ModeloModule } from "./model/modelo.module.js";
import { NucleoModule } from "./core/nucleo.module.js";
import { NotificacionesModule } from "./notifications/notificaciones.module.js";
import { PlanesModule } from "./plans/planes.module.js";
import { FichasModule } from "./sheets/fichas.module.js";
import { VisitasModule } from "./visits/visitas.module.js";
import { PublicoModule } from "./public/publico.module.js";
import { SaludController } from "./health/salud.controller.js";
import { SaludService } from "./health/salud.service.js";
import { SesionModule } from "./auth/sesion.module.js";

// La inyección es explícita (@Inject) en todo el proyecto: el código corre sin compilar y sin metadatos de tipos.
@Module({})
export class AppModule {
  static con(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [NucleoModule.con(config), AuditoriaModule, SesionModule, CargasModule, DatosModule, ModeloModule, PlanesModule, PublicoModule, IaModule, LluviaModule, AlertasModule, NotificacionesModule, FichasModule, VisitasModule],
      controllers: [SaludController],
      providers: [SaludService],
    };
  }
}
