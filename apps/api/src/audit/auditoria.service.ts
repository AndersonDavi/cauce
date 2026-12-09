import { Inject, Injectable } from "@nestjs/common";
import type { EntradaAuditoria } from "@cauce/contrato";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import type { AccionAuditoria } from "./auditoria.tipos.js";

/**
 * Rastro de quién hizo qué. Las entradas no se modifican ni se borran. El detalle nunca lleva datos de hogares
 * (Ley 1581): solo ids de cargas o planes, conjuntos, cifras agregadas y parámetros.
 */
@Injectable()
export class AuditoriaService {
  constructor(@Inject(ALMACEN) private readonly almacen: Almacen) {}

  async registrar(usuario: string, accion: AccionAuditoria, detalle: string): Promise<void> {
    await this.almacen.registrarAuditoria({ fecha: new Date().toISOString(), usuario, accion, detalle });
  }

  /** De la más reciente a la más antigua. */
  listar(): Promise<EntradaAuditoria[]> {
    return this.almacen.auditoria();
  }
}
