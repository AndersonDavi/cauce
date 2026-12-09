import type { Carga, ConjuntoDatos, ParametrosModelo } from "@cauce/contrato";
import type { Almacen, DatosConjunto, Version } from "./almacen.js";

/** Almacén en el proceso: para desarrollo y tests. Se pierde al reiniciar. */
export class AlmacenMemoria implements Almacen {
  private readonly versiones: Version[] = [];
  private parametrosModelo: ParametrosModelo | null = null;

  async guardarVersion(version: Version): Promise<void> {
    this.versiones.push(version);
  }

  async cargas(): Promise<Carga[]> {
    return this.versiones.map((v) => v.carga);
  }

  async version(id_carga: string): Promise<Version | null> {
    return this.versiones.find((v) => v.carga.id_carga === id_carga) ?? null;
  }

  async vigente<C extends ConjuntoDatos>(conjunto: C): Promise<{ carga: Carga; datos: DatosConjunto[C] } | null> {
    for (let i = this.versiones.length - 1; i >= 0; i--) {
      const v = this.versiones[i]!;
      if (v.conjunto === conjunto && v.carga.estado === "lista" && v.datos !== null) {
        return { carga: v.carga, datos: v.datos as DatosConjunto[C] };
      }
    }
    return null;
  }

  async totalCargas(): Promise<number> {
    return this.versiones.length;
  }

  async parametros(): Promise<ParametrosModelo | null> {
    return this.parametrosModelo;
  }

  async guardarParametros(parametros: ParametrosModelo): Promise<void> {
    this.parametrosModelo = structuredClone(parametros);
  }
}
