import { Inject, Injectable } from "@nestjs/common";
import { PARAMETROS_POR_DEFECTO, type Indicadores, type Inmueble, type ParametrosModelo, type Usuario } from "@cauce/contrato";
import { calcularIndicadores, calcularRiesgo } from "@cauce/motor";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { ErrorApi } from "../common/errores.filter.js";
import { hayFiltros, pasaFiltros } from "./filtros.js";
import { COLUMNAS_CSV, MAXIMO_EN_CACHE, type Calculo, type Consulta, type Filtros } from "./modelo.tipos.js";
import { validarParametros } from "./parametros.js";

/** Una celda de CSV: entre comillas si trae coma, comillas o salto de línea. */
const celda = (valor: string | number) => (/[",\r\n]/.test(String(valor)) ? `"${String(valor).replaceAll('"', '""')}"` : String(valor));

/**
 * Resultados oficiales del modelo. El cálculo es el de `@cauce/motor`, con las versiones vigentes de cada conjunto y
 * los parámetros guardados; aquí solo se eligen los datos, se guarda el resultado y se filtra.
 */
@Injectable()
export class ModeloService {
  /** Cálculos ya hechos. La clave trae las cargas usadas y los parámetros: una carga nueva o un cambio de pesos recalcula. */
  private readonly cache = new Map<string, Calculo>();

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
  ) {}

  async parametros(): Promise<ParametrosModelo> {
    return (await this.almacen.parametros()) ?? PARAMETROS_POR_DEFECTO;
  }

  /** Valida y guarda pesos y cortes, y lo deja en la auditoría. Devuelve lo que quedó guardado. */
  async guardarParametros(cuerpo: unknown, usuario: Usuario): Promise<ParametrosModelo> {
    const { pesos, cortes } = validarParametros(cuerpo);
    await this.almacen.guardarParametros({ pesos, cortes });
    await this.auditoria.registrar(usuario.nombre, "cambio_pesos", `Pesos wf ${pesos.wf} y ws ${pesos.ws}; cortes medio ${cortes.medio}, alto ${cortes.alto} y crítico ${cortes.critico}`);
    return this.parametros();
  }

  /** Inmuebles de una carga; sin `id_carga`, los de la versión vigente. */
  async inmueblesDe(id_carga?: string): Promise<{ id_carga: string; inmuebles: Inmueble[] }> {
    if (!id_carga) {
      const vigente = await this.almacen.vigente("inmuebles");
      if (!vigente) throw new ErrorApi(409, "Todavía no hay una carga de inmuebles lista: súbela en Cargas");
      return { id_carga: vigente.carga.id_carga, inmuebles: vigente.datos };
    }
    const version = await this.almacen.version(id_carga);
    if (!version) throw new ErrorApi(404, `No existe la carga ${id_carga}`);
    if (version.conjunto !== "inmuebles") throw new ErrorApi(400, `La carga ${id_carga} es de ${version.conjunto}, no de inmuebles`);
    if (version.carga.estado !== "lista" || !version.datos) throw new ErrorApi(400, `La carga ${id_carga} quedó con errores y no tiene datos`);
    return { id_carga, inmuebles: version.datos };
  }

  /**
   * Riesgo de todos los inmuebles de una carga (por defecto, la vigente). Hogares, zonas, eventos y costos son siempre
   * los vigentes. Zonas, inmuebles y hogares son obligatorios; sin eventos o costos el motor calcula igual.
   */
  async calculo(id_carga?: string): Promise<Calculo> {
    const base = await this.inmueblesDe(id_carga);
    const [hogares, zonas, eventos, costos, parametros] = await Promise.all([
      this.almacen.vigente("hogares"),
      this.almacen.vigente("zonas"),
      this.almacen.vigente("eventos"),
      this.almacen.vigente("costos"),
      this.parametros(),
    ]);
    if (!zonas || !hogares) {
      const faltan = [zonas ? null : "las zonas de amenaza", hogares ? null : "los hogares"].filter((x) => x !== null);
      throw new ErrorApi(409, `No se puede calcular el riesgo: falta cargar ${faltan.join(" y ")}`);
    }

    const { pesos, cortes } = parametros;
    const clave = [
      base.id_carga,
      hogares.carga.id_carga,
      zonas.carga.id_carga,
      eventos?.carga.id_carga ?? "-",
      costos?.carga.id_carga ?? "-",
      pesos.wf,
      pesos.ws,
      cortes.medio,
      cortes.alto,
      cortes.critico,
    ].join("|");
    const previo = this.cache.get(clave);
    if (previo) {
      // Se vuelve a poner al final para que el que más se usa (el vigente) sea el último en descartarse.
      this.cache.delete(clave);
      this.cache.set(clave, previo);
      return previo;
    }

    const resultados = calcularRiesgo({ inmuebles: base.inmuebles, hogares: hogares.datos, zonas: zonas.datos, eventos: eventos?.datos ?? [], costos: costos?.datos ?? [] }, parametros);
    const calculo: Calculo = {
      id_carga: base.id_carga,
      inmuebles: base.inmuebles,
      hogares: hogares.datos,
      zonas: zonas.datos,
      resultados,
      porId: new Map(resultados.map((r) => [r.id_inmueble, r])),
    };
    this.cache.set(clave, calculo);
    // Se descarta el que lleva más tiempo sin usarse: las claves viejas (otra carga, otros pesos) no se vuelven a pedir.
    if (this.cache.size > MAXIMO_EN_CACHE) this.cache.delete(this.cache.keys().next().value!);
    return calculo;
  }

  /** Inmuebles que pasan los filtros y sus resultados. La posición es la global: no se renumera al filtrar. */
  async consultar(filtros: Filtros): Promise<Consulta> {
    const calculo = await this.calculo(filtros.id_carga);
    const inmuebles = calculo.inmuebles.filter((i) => pasaFiltros(i, calculo.porId.get(i.id_inmueble)?.nivel, filtros));
    const ids = new Set(inmuebles.map((i) => i.id_inmueble));
    return { inmuebles, resultados: calculo.resultados.filter((r) => ids.has(r.id_inmueble)) };
  }

  /** Con filtros no van menores, adultos mayores ni discapacidad: un barrio y un nivel pueden dejar una sola casa. */
  async indicadores(filtros: Filtros): Promise<Indicadores> {
    const { inmuebles, resultados } = await this.consultar(filtros);
    return calcularIndicadores({ inmuebles }, resultados, { conFiltros: hayFiltros(filtros) });
  }

  /** Entregable 2 del reto: id_inmueble, puntaje, nivel y posición, ordenado por posición. */
  async csv(filtros: Filtros): Promise<string> {
    const { resultados } = await this.consultar(filtros);
    const filas = resultados.map((r) => COLUMNAS_CSV.map((columna) => celda(r[columna])).join(","));
    return [COLUMNAS_CSV.join(","), ...filas].join("\n") + "\n";
  }
}
