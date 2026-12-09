import { Inject, Injectable } from "@nestjs/common";
import type { CostoReferencia, EventoHistorico, Inmueble, InmueblesGeoJSON, ZonasGeoJSON } from "@cauce/contrato";
import { ALMACEN, type Almacen } from "../almacen/almacen.js";
import { ErrorApi } from "../comun/errores.filter.js";
import { pasaFiltros } from "../modelo/filtros.js";
import { ModeloService } from "../modelo/modelo.service.js";
import type { Filtros } from "../modelo/modelo.tipos.js";
import type { FichaInmueble } from "./datos.tipos.js";

/** Datos vigentes para el funcionario: zonas, inmuebles, eventos y costos. */
@Injectable()
export class DatosService {
  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(ModeloService) private readonly modelo: ModeloService,
  ) {}

  /** Polígonos de amenaza y cauces de la versión vigente. No trae inmuebles. */
  async zonas(): Promise<ZonasGeoJSON> {
    const vigente = await this.almacen.vigente("zonas");
    if (!vigente) throw new ErrorApi(409, "Todavía no hay zonas de amenaza cargadas: súbelas en Cargas");
    return vigente.datos;
  }

  /** Inmuebles como puntos. Solo el filtro por nivel de riesgo necesita los resultados del modelo. */
  async inmuebles(filtros: Filtros): Promise<InmueblesGeoJSON> {
    const inmuebles: Inmueble[] = filtros.nivel
      ? (await this.modelo.consultar(filtros)).inmuebles
      : (await this.modelo.inmueblesDe(filtros.id_carga)).inmuebles.filter((i) => pasaFiltros(i, undefined, filtros));
    return {
      type: "FeatureCollection",
      features: inmuebles.map((i) => ({ type: "Feature", id: i.id_inmueble, geometry: { type: "Point", coordinates: [i.longitud, i.latitud] }, properties: i })),
    };
  }

  /** Un inmueble vigente con su resultado y sus hogares. */
  async inmueble(id_inmueble: string): Promise<FichaInmueble> {
    const calculo = await this.modelo.calculo();
    const inmueble = calculo.inmuebles.find((i) => i.id_inmueble === id_inmueble);
    const resultado = calculo.porId.get(id_inmueble);
    if (!inmueble || !resultado) throw new ErrorApi(404, `No existe el inmueble ${id_inmueble}`);
    return { inmueble, resultado, hogares: calculo.hogares.filter((h) => h.id_inmueble === id_inmueble) };
  }

  /** Sin eventos cargados la lista sale vacía: el modelo calcula igual, sin historial de la zona. */
  async eventos(): Promise<EventoHistorico[]> {
    return (await this.almacen.vigente("eventos"))?.datos ?? [];
  }

  async costos(): Promise<CostoReferencia[]> {
    return (await this.almacen.vigente("costos"))?.datos ?? [];
  }
}
