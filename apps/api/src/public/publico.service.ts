import { Inject, Injectable } from "@nestjs/common";
import type { ResumenZonaPublico, ZonasGeoJSON } from "@cauce/contrato";
import { AlertasService } from "../alerts/alertas.service.js";
import { DatosService } from "../data/datos.service.js";
import { ModeloService } from "../model/modelo.service.js";

/**
 * Vista pública (Ley 1581): solo agregados por zona. De aquí no sale ningún inmueble ni hogar: ni identificadores,
 * ni direcciones, ni coordenadas, ni teléfonos.
 */
@Injectable()
export class PublicoService {
  constructor(
    @Inject(ModeloService) private readonly modelo: ModeloService,
    @Inject(DatosService) private readonly datos: DatosService,
    @Inject(AlertasService) private readonly alertas: AlertasService,
  ) {}

  /** Por zona: cuántos inmuebles hay en cada nivel de riesgo y cuántas personas viven en ellos. */
  async zonas(): Promise<ResumenZonaPublico[]> {
    const [{ zonas, inmuebles, porId }, conAlerta] = await Promise.all([this.modelo.calculo(), this.alertas.zonasConAlerta()]);
    const porZona = new Map<string, ResumenZonaPublico>();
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
    return [...porZona.values()];
  }

  /** Polígonos de amenaza y cauces; nunca inmuebles. */
  zonasGeo(): Promise<ZonasGeoJSON> {
    return this.datos.zonas();
  }
}
