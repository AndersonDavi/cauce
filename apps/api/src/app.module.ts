import { type DynamicModule, Module } from "@nestjs/common";
import { CargasModule } from "./cargas/cargas.module.js";
import type { Config } from "./config.js";
import { DatosModule } from "./datos/datos.module.js";
import { IaModule } from "./ia/ia.module.js";
import { ModeloModule } from "./modelo/modelo.module.js";
import { NucleoModule } from "./nucleo/nucleo.module.js";
import { PublicoModule } from "./publico/publico.module.js";
import { SaludController } from "./salud/salud.controller.js";
import { SaludService } from "./salud/salud.service.js";
import { SesionModule } from "./sesion/sesion.module.js";

// La inyección es explícita (@Inject) en todo el proyecto: el código corre sin compilar y sin metadatos de tipos.
@Module({})
export class AppModule {
  static con(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [NucleoModule.con(config), SesionModule, CargasModule, DatosModule, ModeloModule, PublicoModule, IaModule],
      controllers: [SaludController],
      providers: [SaludService],
    };
  }
}
