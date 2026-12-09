import { type DynamicModule, Global, Module } from "@nestjs/common";
import { ALMACEN, type Almacen } from "../almacen/almacen.js";
import { AlmacenMemoria } from "../almacen/almacen.memoria.js";
import { CONFIG, type Config } from "../config.js";

function crearAlmacen(config: Config): Almacen {
  if (config.almacen === "postgres") throw new Error("El almacén en Postgres todavía no está disponible: usa ALMACEN=memoria");
  return new AlmacenMemoria();
}

/** Lo que usan todos los módulos: la configuración y el almacén. */
@Global()
@Module({})
export class NucleoModule {
  static con(config: Config): DynamicModule {
    return {
      module: NucleoModule,
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: ALMACEN, useFactory: () => crearAlmacen(config) },
      ],
      exports: [CONFIG, ALMACEN],
    };
  }
}
