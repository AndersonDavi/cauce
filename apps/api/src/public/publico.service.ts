import { Inject, Injectable } from "@nestjs/common";
import { CONFIG, type Config } from "../config.js";
import { protegerResumenZona, type NivelRiesgo, type ResumenZonaPublico, type ZonasGeoJSON } from "@cauce/contrato";
import { AlertasService } from "../alerts/alertas.service.js";
import { DatosService } from "../data/datos.service.js";
import { ModeloService } from "../model/modelo.service.js";

/**
 * Vista pública (Ley 1581): solo agregados por zona. De aquí no sale ningún inmueble ni hogar: ni identificadores,
 * ni direcciones, ni coordenadas, ni teléfonos.
 *
 * Es la parte de Cauce abierta a cualquiera, así que se cuida el costo: cada respuesta se guarda CACHE_PUBLICO_S
 * segundos (30) y las visitas que llegan mientras se calcula esperan ese mismo cálculo. Así el motor corre a lo sumo
 * una vez cada medio minuto, vengan 10 o 10.000 visitas; nginx y la cabecera Cache-Control hacen lo mismo delante.
 */
@Injectable()
export class PublicoService {
  private readonly guardadas = new Map<string, { hasta: number; valor: Promise<unknown> }>();

  constructor(
    @Inject(ModeloService) private readonly modelo: ModeloService,
    @Inject(DatosService) private readonly datos: DatosService,
    @Inject(AlertasService) private readonly alertas: AlertasService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Por zona: cuántos inmuebles hay en cada nivel de riesgo y cuántas personas viven en ellos. */
  zonas(): Promise<ResumenZonaPublico[]> {
    return this.guardada("zonas", () => this.calcularZonas());
  }

  /** Polígonos de amenaza y cauces; nunca inmuebles. */
  zonasGeo(): Promise<ZonasGeoJSON> {
    return this.guardada("geo", () => this.datos.zonas());
  }

  /** La respuesta guardada mientras no venza; si el cálculo falla, no se guarda. */
  private guardada<T>(clave: string, calcular: () => Promise<T>): Promise<T> {
    const vida = this.config.cachePublicoMs;
    if (!vida) return calcular();
    const ahora = Date.now();
    const previa = this.guardadas.get(clave);
    if (previa && previa.hasta > ahora) return previa.valor as Promise<T>;
    const valor = calcular();
    this.guardadas.set(clave, { hasta: ahora + vida, valor });
    valor.catch(() => this.guardadas.delete(clave));
    return valor;
  }

  private async calcularZonas(): Promise<ResumenZonaPublico[]> {
    const [{ zonas, inmuebles, porId }, conAlerta] = await Promise.all([this.modelo.calculo(), this.alertas.zonasConAlerta()]);
    // Cifras exactas mientras se cuenta; protegerResumenZona las deja como se publican.
    const porZona = new Map<string, Omit<ResumenZonaPublico, "inmuebles_por_nivel"> & { inmuebles_por_nivel: Record<NivelRiesgo, number> }>();
    // Cada zona viene en varios elementos (polígono alta, polígono media y cauce): se toma una vez.
    for (const { properties: p } of zonas.features) {
      if (porZona.has(p.id_zona)) continue;
      porZona.set(p.id_zona, {
        id_zona: p.id_zona,
        nombre_zona: p.nombre_zona,
        tipo_amenaza: p.tipo_amenaza,
        localidad: p.localidad,
        barrios: p.barrios,
        inmuebles_por_nivel: { bajo: 0, medio: 0, alto: 0, critico: 0 },
        personas_expuestas: 0,
        // La lluvia de la zona pasó su umbral (GET /alertas).
        alerta_activa: conAlerta.has(p.id_zona),
      });
    }
    for (const inmueble of inmuebles) {
      const zona = porZona.get(inmueble.id_zona);
      const resultado = porId.get(inmueble.id_inmueble);
      if (!zona || !resultado) continue;
      zona.inmuebles_por_nivel[resultado.nivel]++;
      zona.personas_expuestas += inmueble.num_personas;
    }
    // Antes de salir: sin conteos de 1 a 4 y con las personas redondeadas.
    return [...porZona.values()].map(protegerResumenZona);
  }
}
