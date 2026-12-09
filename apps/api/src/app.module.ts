import { type DynamicModule, Module } from "@nestjs/common";
import { CargasModule } from "./uploads/cargas.module.js";
import type { Config } from "./config.js";
import { DatosModule } from "./data/datos.module.js";
import { IaModule } from "./ai/ia.module.js";
import { LluviaModule } from "./rain/lluvia.module.js";
import { ModeloModule } from "./model/modelo.module.js";
import { NucleoModule } from "./core/nucleo.module.js";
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
      imports: [NucleoModule.con(config), SesionModule, CargasModule, DatosModule, ModeloModule, PublicoModule, IaModule, LluviaModule],
      controllers: [SaludController],
      providers: [SaludService],
    };
  }
}
