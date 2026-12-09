import { type DynamicModule, Module } from "@nestjs/common";
import { CONFIG, type Config } from "./config.js";
import { SaludController } from "./salud/salud.controller.js";
import { SaludService } from "./salud/salud.service.js";

// La inyección es explícita (@Inject) en todo el proyecto: el código corre sin compilar y sin metadatos de tipos.
@Module({})
export class AppModule {
  static con(config: Config): DynamicModule {
    return {
      module: AppModule,
      controllers: [SaludController],
      providers: [{ provide: CONFIG, useValue: config }, SaludService],
    };
  }
}
