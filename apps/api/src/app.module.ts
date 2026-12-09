import { type DynamicModule, Module } from "@nestjs/common";
import { CargasModule } from "./cargas/cargas.module.js";
import type { Config } from "./config.js";
import { NucleoModule } from "./nucleo/nucleo.module.js";
import { SaludController } from "./salud/salud.controller.js";
import { SaludService } from "./salud/salud.service.js";

// La inyección es explícita (@Inject) en todo el proyecto: el código corre sin compilar y sin metadatos de tipos.
@Module({})
export class AppModule {
  static con(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [NucleoModule.con(config), CargasModule],
      controllers: [SaludController],
      providers: [SaludService],
    };
  }
}
