import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from "@nestjs/common";
import type { Response } from "express";

const POR_DEFECTO: Record<number, string> = {
  400: "La solicitud no es válida",
  401: "Hay que iniciar sesión",
  403: "Tu rol no tiene permiso para esto",
  404: "No existe lo que se pidió",
  413: "El archivo es demasiado grande",
  500: "Error interno del servidor",
};

/** Errores de la subida de archivos (multer) que merecen un mensaje más claro que el genérico. */
const DE_SUBIDA: Record<string, string> = {
  "Unexpected file field": "El archivo debe ir en el campo «archivo» del formulario, y solo uno",
  "Unexpected field": "El archivo debe ir en el campo «archivo» del formulario, y solo uno",
  "Too many files": "Solo se puede subir un archivo a la vez",
};

/** Todas las respuestas de error salen como { error: "mensaje en español" } (docs/contrato.md). */
@Catch()
export class ErroresFilter implements ExceptionFilter {
  private readonly log = new Logger("Errores");

  catch(excepcion: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (excepcion instanceof HttpException) {
      const estado = excepcion.getStatus();
      // Los mensajes propios llegan en español; los que genera Nest ("Cannot GET /x") se reemplazan.
      const propio = (excepcion as { mensajePropio?: boolean }).mensajePropio === true;
      // multer agrega el nombre del campo al mensaje ("Unexpected field - file"): se compara por el inicio.
      const deSubida = Object.entries(DE_SUBIDA).find(([inicio]) => excepcion.message.startsWith(inicio))?.[1];
      const mensaje = propio ? excepcion.message : (deSubida ?? POR_DEFECTO[estado] ?? "No se pudo completar la solicitud");
      res.status(estado).json({ error: mensaje });
      return;
    }
    this.log.error(excepcion instanceof Error ? (excepcion.stack ?? excepcion.message) : String(excepcion));
    res.status(500).json({ error: POR_DEFECTO[500] });
  }
}

/** Error con mensaje en español para quien usa la API. */
export class ErrorApi extends HttpException {
  readonly mensajePropio = true;
  constructor(estado: number, mensaje: string) {
    super(mensaje, estado);
  }
}
