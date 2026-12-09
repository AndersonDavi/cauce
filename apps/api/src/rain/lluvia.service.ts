import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { EstacionLluvia, LecturaLluvia } from "@cauce/contrato";
import { leerCsv } from "../cleaning/referencia.js";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { ARCHIVO_ESTACIONES, ARCHIVO_LLUVIA, EsquemaLluvia, type DatosLluvia } from "./lluvia.tipos.js";

/**
 * Estaciones y lluvia horaria. Por ahora salen del sample del reto (`CARPETA_SAMPLE`): no son un conjunto que se
 * cargue por versiones, así que se leen una vez y quedan en memoria.
 */
@Injectable()
export class LluviaService {
  private readonly log = new Logger("Lluvia");
  private datos: Promise<DatosLluvia> | null = null;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async estaciones(): Promise<EstacionLluvia[]> {
    return (await this.leer()).estaciones;
  }

  /** Lecturas en orden de archivo. `desde` y `hasta` aceptan un día (AAAA-MM-DD) o un día con hora (AAAA-MM-DD HH:mm). */
  async lecturas(query: unknown): Promise<LecturaLluvia[]> {
    const filtros = EsquemaLluvia.safeParse(query ?? {});
    if (!filtros.success) throw new ErrorApi(400, "Los filtros «desde» y «hasta» deben ser AAAA-MM-DD o AAAA-MM-DD HH:mm");
    const { id_estacion, desde } = filtros.data;
    // Un día sin hora en «hasta» incluye el día completo. Las fechas del sample se comparan como texto.
    const hasta = filtros.data.hasta && filtros.data.hasta.length === 10 ? `${filtros.data.hasta} 23:59` : filtros.data.hasta;
    return (await this.leer()).lecturas.filter((l) => (!id_estacion || l.id_estacion === id_estacion) && (!desde || l.fecha_hora >= desde) && (!hasta || l.fecha_hora <= hasta));
  }

  private leer(): Promise<DatosLluvia> {
    this.datos ??= this.cargar();
    return this.datos;
  }

  private async cargar(): Promise<DatosLluvia> {
    const filas = async (archivo: string) => {
      try {
        return leerCsv(await readFile(join(this.config.carpetaSample, archivo), "utf8"));
      } catch {
        this.log.warn(`No se encontró ${archivo} en ${this.config.carpetaSample}: la lluvia sale vacía`);
        return [];
      }
    };
    const [estaciones, lecturas] = await Promise.all([filas(ARCHIVO_ESTACIONES), filas(ARCHIVO_LLUVIA)]);
    const texto = (valor: string | undefined) => (valor ?? "").trim();
    return {
      estaciones: estaciones.map((r) => ({
        id_estacion: texto(r.id_estacion),
        nombre: texto(r.nombre),
        latitud: Number(r.latitud) || 0,
        longitud: Number(r.longitud) || 0,
        zonas_cubiertas: texto(r.zonas_cubiertas)
          .split(",")
          .map((zona) => zona.trim())
          .filter(Boolean),
      })),
      lecturas: lecturas.map((r) => ({ id_estacion: texto(r.id_estacion), fecha_hora: texto(r.fecha_hora), lluvia_mm: Number(r.lluvia_mm) || 0 })),
    };
  }
}
