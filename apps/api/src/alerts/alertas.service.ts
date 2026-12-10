import { Inject, Injectable } from "@nestjs/common";
import type { AlertaLluvia, ZonasGeoJSON } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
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
  /** Simulacros de esta sesión del servidor (no se guardan: sus avisos, sí). */
  private simuladas: AlertaLluvia[] = [];

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(LluviaService) private readonly lluvia: LluviaService,
  ) {}

  /** Primero los simulacros (el más nuevo arriba); luego, de la que más pasó su umbral a la que menos. Sin zonas, nada. */
  async alertas(): Promise<AlertaLluvia[]> {
    const zonas = await this.almacen.vigente("zonas");
    if (!zonas) return [];
    return [...this.simuladas, ...(await this.delSample(zonas))];
  }

  /**
   * Simulacro: la estación que cubre la zona marca ahora 1,4 veces el umbral de la zona. Sirve para practicar (y para la
   * demo): la alerta es nueva, así que sus borradores salen solos si nadie los revisa a tiempo.
   */
  async simular(id_zona: string): Promise<AlertaLluvia> {
    const zonas = await this.almacen.vigente("zonas");
    const zona = zonas?.datos.features.find((f) => f.properties.elemento === "zona" && f.properties.id_zona === id_zona)?.properties;
    if (!zona) throw new ErrorApi(404, `No existe la zona ${id_zona}`);
    if (zona.umbral_lluvia_mm_h == null) throw new ErrorApi(409, `La zona ${id_zona} no tiene umbral de lluvia`);
    const estacion = (await this.lluvia.estaciones()).find((e) => e.zonas_cubiertas.includes(id_zona));
    if (!estacion) throw new ErrorApi(409, `Ninguna estación cubre la zona ${id_zona}`);
    const fecha_hora = horaColombia(new Date());
    const alerta: AlertaLluvia = {
      id_alerta: `SIM-${id_zona}-${fecha_hora.replace(/\D/g, "")}${String(this.simuladas.length + 1).padStart(2, "0")}`,
      id_zona,
      id_estacion: estacion.id_estacion,
      fecha_hora,
      lluvia_mm_h: Math.round(zona.umbral_lluvia_mm_h * 14) / 10,
      umbral_mm_h: zona.umbral_lluvia_mm_h,
      simulada: true,
    };
    this.simuladas = [alerta, ...this.simuladas];
    return alerta;
  }

  private async delSample(zonas: { carga: { id_carga: string }; datos: ZonasGeoJSON }): Promise<AlertaLluvia[]> {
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

/** "AAAA-MM-DD HH:mm" en hora de Colombia (UTC−5, sin horario de verano), como las lecturas del sample. */
export function horaColombia(d: Date): string {
  return new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
}

/** Instante de una lectura "AAAA-MM-DD HH:mm" (hora de Colombia). */
export function instanteLectura(fecha_hora: string): number {
  return Date.parse(`${fecha_hora.replace(" ", "T")}:00-05:00`);
}
