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
      res.status(estado).json({ error: propio ? excepcion.message : (POR_DEFECTO[estado] ?? "No se pudo completar la solicitud") });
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
