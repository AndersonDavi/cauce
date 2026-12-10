import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { Carga, ConjuntoDatos, DiferenciaCargas, Hallazgo } from "@cauce/contrato";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { ALMACEN, type Almacen, type Version } from "../database/almacen.js";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { extensionDe, leerFilas, leerTexto } from "../cleaning/archivo.js";
import type { ArchivoSubido } from "../cleaning/archivo.tipos.js";
import type { Limpia, ModoCarga } from "./cargas.tipos.js";
import { asegurarHogares, asegurarZonas } from "../cleaning/resguardo.js";
import { CLAVE, diferenciaCargas, fusionarPor, limpiarCostos, limpiarEventos, limpiarHogares, limpiarInmuebles, limpiarZonas, revisarRetiro } from "../cleaning/referencia.js";

/** Sample del reto en el orden en que se puede cargar: los inmuebles necesitan zonas y los hogares, inmuebles. */
const CARGA_INICIAL: [ConjuntoDatos, string][] = [
  ["zonas", "zonas_amenaza.geojson"],
  ["inmuebles", "inmuebles.csv"],
  ["hogares", "hogares.csv"],
  ["eventos", "eventos_historicos.csv"],
  ["costos", "costos_referencia.csv"],
];

@Injectable()
export class CargasService implements OnApplicationBootstrap {
  private readonly log = new Logger("Cargas");
  /** Las cargas se procesan de a una: cada una parte de la versión vigente que dejó la anterior. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
  ) {}

  /** Si el almacén está vacío, carga el sample del reto con la misma limpieza que una carga subida. */
  async onApplicationBootstrap(): Promise<void> {
    if ((await this.almacen.totalCargas()) > 0) return;
    for (const [conjunto, nombre] of CARGA_INICIAL) {
      let contenido: Buffer;
      try {
        contenido = await readFile(join(this.config.carpetaSample, nombre));
      } catch {
        this.log.warn(`Carga inicial: no se encontró ${nombre} en ${this.config.carpetaSample}`);
        continue;
      }
      // Un conjunto que falla no tumba la API: arranca con lo que haya y el resto se sube por POST /cargas.
      try {
        const carga = await this.subir({ nombre, contenido }, conjunto, "completo", "sistema");
        this.log.log(`Carga inicial de ${conjunto}: ${carga.registros} registros (${carga.estado})`);
      } catch (error) {
        this.log.warn(`Carga inicial de ${conjunto}: no se pudo procesar (${error instanceof Error ? error.message : "error desconocido"})`);
      }
    }
  }

  /** Historial con la marca de la versión en uso de cada conjunto. */
  async listar(): Promise<Carga[]> {
    const [cargas, enUso] = await Promise.all([this.almacen.cargas(), this.idsEnUso()]);
    return cargas.map((c) => ({ ...c, vigente: enUso.has(c.id_carga) }));
  }

  async obtener(id_carga: string): Promise<Carga> {
    const [{ carga }, enUso] = await Promise.all([this.versionDe(id_carga), this.idsEnUso()]);
    return { ...carga, vigente: enUso.has(carga.id_carga) };
  }

  /**
   * Vuelve a usar una versión anterior de su conjunto. Los resultados y el plan se recalculan solos: el modelo guarda
   * sus cálculos por las versiones vigentes, y con otra versión en uso calcula de nuevo. Pasa por la misma fila que las
   * cargas, para que una carga en curso no parta de una versión que está cambiando.
   */
  usar(id_carga: string, usuario: string): Promise<Carga> {
    const turno = this.cola.then(() => this.cambiarVigente(id_carga, usuario));
    this.cola = turno.catch(() => undefined);
    return turno;
  }

  private async cambiarVigente(id_carga: string, usuario: string): Promise<Carga> {
    const { conjunto, carga, datos } = await this.versionDe(id_carga);
    if (carga.estado !== "lista" || datos === null) throw new ErrorApi(409, `La carga ${id_carga} quedó con errores: no tiene datos para usar`);
    const anterior = (await this.almacen.idsVigentes())[conjunto];
    if (anterior === id_carga) throw new ErrorApi(409, `La carga ${id_carga} ya es la versión en uso de ${conjunto}`);
    await this.almacen.usarVersion(conjunto, id_carga);
    await this.auditoria.registrar(usuario, "uso_carga", `${id_carga} queda en uso para ${conjunto}${anterior ? ` (antes ${anterior})` : ""}`);
    return { ...carga, vigente: true };
  }

  private async idsEnUso(): Promise<Set<string>> {
    return new Set(Object.values(await this.almacen.idsVigentes()));
  }

  /**
   * `confirmarRetiro`: en modo completo, quien sube confirma que el archivo es el conjunto entero aunque retire más del
   * 20 % de lo vigente. Sin esa confirmación una carga así queda con errores (ver revisarRetiro).
   */
  subir(archivo: ArchivoSubido, conjunto: ConjuntoDatos, modo: ModoCarga, usuario: string, confirmarRetiro = false): Promise<Carga> {
    const turno = this.cola.then(() => this.procesar(archivo, conjunto, modo, usuario, confirmarRetiro));
    this.cola = turno.catch(() => undefined);
    return turno;
  }

  /** Qué cambió entre dos versiones de inmuebles. */
  async diferencia(desde: string, hasta: string): Promise<DiferenciaCargas> {
    const [antes, despues] = await Promise.all([this.versionDe(desde), this.versionDe(hasta)]);
    if (antes.conjunto !== "inmuebles" || despues.conjunto !== "inmuebles") throw new ErrorApi(400, "La diferencia se calcula entre dos cargas de inmuebles");
    if (!antes.datos || !despues.datos) throw new ErrorApi(409, "Una de las cargas quedó con errores y no tiene datos para comparar");
    return diferenciaCargas(desde, antes.datos, hasta, despues.datos);
  }

  private async versionDe(id_carga: string): Promise<Version> {
    const version = await this.almacen.version(id_carga);
    if (!version) throw new ErrorApi(404, `No existe la carga ${id_carga}`);
    return version;
  }

  private async procesar(archivo: ArchivoSubido, conjunto: ConjuntoDatos, modo: ModoCarga, usuario: string, confirmarRetiro: boolean): Promise<Carga> {
    let limpia: Limpia;
    try {
      limpia = await this.limpiar(archivo, conjunto, modo);
    } catch (error) {
      if (error instanceof ErrorApi) throw error;
      // Un archivo con una forma que la limpieza no esperaba es un error de quien lo sube, no del servidor.
      // Se registra solo el tipo de error: el mensaje podría traer valores del archivo.
      this.log.warn(`Carga de ${conjunto} rechazada: ${error instanceof Error ? error.name : "error"} al limpiar el archivo`);
      throw new ErrorApi(400, `No se pudo leer el archivo de ${conjunto}: su contenido no tiene la forma esperada`);
    }
    const { version } = limpia;
    // Una carga completa que retiraría más del 20 % de lo vigente no queda lista: casi siempre es un archivo parcial.
    const legible = limpia.validos > 0 && limpia.columnasFaltantes.length === 0;
    const vigente = legible && modo === "completo" && !confirmarRetiro ? await this.almacen.vigente(conjunto) : null;
    const retiro = vigente ? revisarRetiro(conjunto, vigente.datos, version.datos) : null;
    const usable = legible && !retiro;

    // Totales de la carga: los inmuebles y hogares que quedan vigentes si esta versión se usa.
    const inmuebles = version.conjunto === "inmuebles" && usable ? version.datos : ((await this.almacen.vigente("inmuebles"))?.datos ?? []);
    const hogares = version.conjunto === "hogares" && usable ? version.datos : ((await this.almacen.vigente("hogares"))?.datos ?? []);
    const ids = new Set(inmuebles.map((i) => i.id_inmueble));

    const hallazgos: Hallazgo[] = limpia.columnasFaltantes.length
      ? [{ tipo: "fila_invalida", cantidad: limpia.filasLeidas, ids: [], accion: `Faltan columnas obligatorias: ${limpia.columnasFaltantes.join(", ")}. No se usó ninguna fila.` }]
      : [...limpia.hallazgos, ...(retiro ? [retiro] : [])];

    const carga: Carga = {
      id_carga: `carga-${String((await this.almacen.totalCargas()) + 1).padStart(3, "0")}`,
      fecha: new Date().toISOString(),
      usuario,
      conjunto,
      estado: usable ? "lista" : "con_errores",
      registros: !usable ? 0 : version.conjunto === "zonas" ? version.datos.features.length : version.datos.length,
      inmuebles: inmuebles.length,
      hogares: hogares.filter((h) => ids.has(h.id_inmueble)).length,
      reporte: { archivo: archivo.nombre, filas_leidas: limpia.filasLeidas, filas_validas: limpia.validos, hallazgos },
    };

    // Una carga con errores queda en el historial con su reporte, pero sin datos: la versión vigente no cambia.
    await this.almacen.guardarVersion({ ...version, carga, datos: usable ? version.datos : null } as Version);
    await this.auditoria.registrar(
      usuario,
      "carga",
      `${carga.id_carga} de ${conjunto} (${modo === "cambios" ? "solo cambios" : "completo"}, archivo ${archivo.nombre}): ${carga.estado === "lista" ? "lista" : "con errores"}, ${carga.registros} registros`,
    );
    return { ...carga, vigente: carga.estado === "lista" };
  }

  /** Limpia el archivo según su conjunto y, en modo "cambios", lo mezcla con la versión vigente. */
  private async limpiar(archivo: ArchivoSubido, conjunto: ConjuntoDatos, modo: ModoCarga): Promise<Limpia> {
    const mezclar = <T>(nuevos: T[], vigentes: T[] | undefined, clave: (x: T) => string) => (modo === "cambios" && nuevos.length && vigentes ? fusionarPor(vigentes, nuevos, clave) : nuevos);

    switch (conjunto) {
      case "zonas": {
        if (!["geojson", "json"].includes(extensionDe(archivo.nombre))) throw new ErrorApi(400, "Las zonas van en un archivo GeoJSON (.geojson o .json)");
        const l = limpiarZonas(leerTexto(archivo));
        const seguras = asegurarZonas(l.datos, l.hallazgos);
        const features = mezclar(seguras.zonas.features, (await this.almacen.vigente("zonas"))?.datos.features, CLAVE.zonas);
        return { ...l, hallazgos: seguras.hallazgos, validos: seguras.zonas.features.length, version: { conjunto, datos: { type: "FeatureCollection", features } } };
      }
      case "inmuebles": {
        const zonas = await this.vigenteRequerido("zonas", "las zonas de amenaza");
        const l = limpiarInmuebles(await leerFilas(archivo), zonas);
        return { ...l, validos: l.inmuebles.length, version: { conjunto, datos: mezclar(l.inmuebles, (await this.almacen.vigente("inmuebles"))?.datos, CLAVE.inmuebles) } };
      }
      case "hogares": {
        const inmuebles = await this.vigenteRequerido("inmuebles", "los inmuebles");
        const l = limpiarHogares(await leerFilas(archivo), inmuebles);
        const seguros = asegurarHogares(l.datos, l.hallazgos);
        return { ...l, hallazgos: seguros.hallazgos, version: { conjunto, datos: mezclar(seguros.hogares, (await this.almacen.vigente("hogares"))?.datos, CLAVE.hogares) } };
      }
      case "eventos": {
        const zonas = await this.vigenteRequerido("zonas", "las zonas de amenaza");
        const l = limpiarEventos(await leerFilas(archivo), zonas);
        return { ...l, version: { conjunto, datos: mezclar(l.datos, (await this.almacen.vigente("eventos"))?.datos, CLAVE.eventos) } };
      }
      case "costos": {
        const l = limpiarCostos(await leerFilas(archivo));
        return { ...l, version: { conjunto, datos: mezclar(l.datos, (await this.almacen.vigente("costos"))?.datos, CLAVE.costos) } };
      }
    }
  }

  private async vigenteRequerido<C extends "zonas" | "inmuebles">(conjunto: C, nombre: string) {
    const vigente = await this.almacen.vigente(conjunto);
    if (!vigente) throw new ErrorApi(409, `Primero hay que cargar ${nombre}`);
    return vigente.datos;
  }
}
