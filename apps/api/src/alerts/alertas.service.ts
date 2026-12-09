import { Inject, Injectable } from "@nestjs/common";
import type { AlertaLluvia } from "@cauce/contrato";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { LluviaService } from "../rain/lluvia.service.js";
import { alertasDeLluvia } from "./referencia.js";

/**
 * Alertas por lluvia: se reproduce la lluvia horaria y, por cada zona cuya estación pasó el umbral de la zona, queda
 * una alerta con la lectura más alta. Los umbrales salen de la versión vigente de las zonas.
 */
@Injectable()
export class AlertasService {
  /** Las alertas solo cambian si cambian las zonas (la lluvia del sample se lee una vez). */
  private calculadas: { id_carga: string; alertas: AlertaLluvia[] } | null = null;

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(LluviaService) private readonly lluvia: LluviaService,
  ) {}

  /** De la que más pasó su umbral a la que menos. Sin zonas cargadas no hay alertas. */
  async alertas(): Promise<AlertaLluvia[]> {
    const zonas = await this.almacen.vigente("zonas");
    if (!zonas) return [];
    if (this.calculadas?.id_carga === zonas.carga.id_carga) return this.calculadas.alertas;
    const [estaciones, lecturas] = await Promise.all([this.lluvia.estaciones(), this.lluvia.lecturas({})]);
    // Sin tope: el servidor reporta todas las zonas que pasaron su umbral (el demo del front muestra solo seis).
    const alertas = alertasDeLluvia(zonas.datos, estaciones, lecturas, Number.POSITIVE_INFINITY);
    this.calculadas = { id_carga: zonas.carga.id_carga, alertas };
    return alertas;
  }

  /** Zonas con alerta, para la vista pública. */
  async zonasConAlerta(): Promise<Set<string>> {
    return new Set((await this.alertas()).map((a) => a.id_zona));
  }
}
