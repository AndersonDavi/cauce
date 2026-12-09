import { Inject, Injectable, Logger } from "@nestjs/common";
import { ErrorApi } from "../comun/errores.filter.js";
import { DatosService } from "../datos/datos.service.js";
import { ModeloService } from "../modelo/modelo.service.js";
import { hechosDeHogar, hechosDeZona } from "./hechos.js";
import { EsquemaRedactar, MAXIMO_EN_CACHE, type Encargo, type PeticionRedactar, type Redaccion } from "./ia.tipos.js";
import { encargoDeFicha, encargoDeMensaje, encargoDeZona } from "./plantillas.js";
import { QvacCliente } from "./qvac.cliente.js";
import { revisar } from "./revision.js";

/**
 * Redacción con QVAC. El modelo solo pone en palabras lo que ya calculó el motor: recibe una lista corta de hechos,
 * sin identificadores ni datos de contacto de los hogares, y su texto se revisa antes de mostrarlo. Sin servidor, o
 * si el texto no pasa la revisión, sale la plantilla con los mismos hechos.
 */
@Injectable()
export class IaService {
  /** Textos ya redactados por el modelo. La clave trae los hechos: si cambian los datos o los pesos, se redacta de nuevo. */
  private readonly cache = new Map<string, string>();
  private readonly log = new Logger("IA");

  constructor(
    @Inject(ModeloService) private readonly modelo: ModeloService,
    @Inject(DatosService) private readonly datos: DatosService,
    @Inject(QvacCliente) private readonly qvac: QvacCliente,
  ) {}

  async redactar(cuerpo: unknown): Promise<Redaccion> {
    const leida = EsquemaRedactar.safeParse(cuerpo);
    if (!leida.success) throw new ErrorApi(400, "Hay que enviar tipo (zona, ficha_familia o mensaje), id y, si es un mensaje, un canal válido (telegram, correo, sms, whatsapp o llamada)");
    const encargo = await this.encargoDe(leida.data);
    if (!this.qvac.configurado) return { texto: encargo.plantilla, fuente: "plantilla" };

    const clave = [leida.data.tipo, leida.data.canal ?? "-", ...encargo.lineas].join("\n");
    const previo = this.cache.get(clave);
    if (previo) return { texto: previo, fuente: "qvac" };

    const crudo = await this.qvac.completar(instruccionesPara(encargo), `${encargo.instruccion}\n\nDatos:\n${encargo.lineas.map((l) => `- ${l}`).join("\n")}`);
    const revision = crudo ? revisar(crudo, encargo) : null;
    if (!revision || "rechazo" in revision) {
      if (revision) this.log.warn(`Se descartó el texto del modelo (${leida.data.tipo}): ${revision.rechazo}`);
      return { texto: encargo.plantilla, fuente: "plantilla" };
    }

    const { texto } = revision;
    this.cache.set(clave, texto);
    if (this.cache.size > MAXIMO_EN_CACHE) this.cache.delete(this.cache.keys().next().value!);
    return { texto, fuente: "qvac" };
  }

  private async encargoDe({ tipo, id, canal }: PeticionRedactar): Promise<Encargo> {
    const calculo = await this.modelo.calculo();

    if (tipo === "ficha_familia") {
      const hogar = hechosDeHogar(calculo, id);
      if (!hogar) throw new ErrorApi(404, `No existe el hogar ${id}`);
      return encargoDeFicha(hogar);
    }

    const zona = hechosDeZona(calculo, await this.datos.eventos(), id);
    if (tipo === "zona") {
      if (!zona) throw new ErrorApi(404, `No existe la zona ${id}`);
      return encargoDeZona(zona);
    }

    // Mensaje: a toda una zona o a un hogar. A un hogar, solo si aceptó recibir notificaciones.
    if (zona) return encargoDeMensaje(zona, canal);
    const hogar = hechosDeHogar(calculo, id);
    if (!hogar) throw new ErrorApi(404, `No existe una zona ni un hogar con el identificador ${id}`);
    if (!hogar.acepta_notificaciones) throw new ErrorApi(409, "Este hogar no aceptó recibir notificaciones: el contacto es solo por visita");
    return encargoDeMensaje(hogar, canal, hogar.nivel);
  }
}

/** Reglas fijas para el modelo. */
function instruccionesPara(encargo: Encargo): string {
  return [
    `Redactas para la oficina de gestión del riesgo de Barranquilla. Escribes en español claro y sobrio para ${encargo.audiencia}.`,
    "Reglas:",
    "- Usa solo los datos de la lista. No agregues cifras, comparaciones, causas ni recomendaciones que no estén en ella.",
    "- Copia las cifras tal como aparecen. No calcules porcentajes, sumas ni totales nuevos, y no escribas ningún otro número.",
    "- Texto corrido: sin títulos, listas, negritas ni emojis.",
    `- Breve: no pases de ${encargo.frases} frases.`,
  ].join("\n");
}
