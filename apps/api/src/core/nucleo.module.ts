import { type DynamicModule, Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { AlmacenMemoria } from "../database/almacen.memoria.js";
import { AlmacenPostgres } from "../database/postgres/almacen.postgres.js";
import { CONFIG, type Config } from "../config.js";

/** Con Postgres espera a que la base responda y deja el esquema creado antes de que arranque el resto. */
async function crearAlmacen(config: Config): Promise<Almacen> {
  if (config.almacen !== "postgres") return new AlmacenMemoria();
  if (!config.urlBaseDatos) throw new Error("ALMACEN=postgres necesita DATABASE_URL");
  const almacen = new AlmacenPostgres(config.urlBaseDatos);
  await almacen.iniciar();
  return almacen;
}

/** Lo que usan todos los módulos: la configuración y el almacén. */
@Global()
@Module({})
export class NucleoModule implements OnApplicationShutdown {
  constructor(@Inject(ALMACEN) private readonly almacen: Almacen) {}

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

  /** Al apagar, cuando ya no entran peticiones, se cierran las conexiones con la base. */
  async onApplicationShutdown(): Promise<void> {
    if (this.almacen instanceof AlmacenPostgres) await this.almacen.cerrar();
  }
}
