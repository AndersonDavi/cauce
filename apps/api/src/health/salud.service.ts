import { Inject, Injectable } from "@nestjs/common";
import { PARAMETROS_POR_DEFECTO } from "@cauce/contrato";
import { puntajeDe } from "@cauce/motor";
import { CONFIG, type Config } from "../config.js";

@Injectable()
export class SaludService {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  estado() {
    // Comprueba de paso que el motor compartido carga y calcula.
    return { estado: "ok" as const, almacen: this.config.almacen, motor: puntajeDe(1, 1, 1, 1, PARAMETROS_POR_DEFECTO.pesos) === 100 };
  }
}
