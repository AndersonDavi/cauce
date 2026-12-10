import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { CargasService } from "./cargas.service.js";
import { type ArchivoMultipart, CONJUNTOS, MODOS } from "./cargas.tipos.js";

/** Un poco menos que el límite de nginx (infra/nginx.conf), que cuenta el formulario entero. */
const TAMANO_MAXIMO = 20 * 1024 * 1024;

/**
 * multer entrega el nombre leído como latin1, pero los navegadores lo mandan en UTF-8 ("año.csv" llega como "aÃ±o.csv").
 * Se relee como UTF-8; si no lo era (un cliente que sí manda latin1), se deja como llegó.
 */
function nombreDe(archivo: ArchivoMultipart): string {
  const utf8 = Buffer.from(archivo.originalname, "latin1").toString("utf8");
  return utf8.includes("�") ? archivo.originalname : utf8;
}

const CuerpoCarga = z.object({
  // Las primeras versiones del front no mandaban conjunto ni modo: inmuebles y completo.
  conjunto: z.enum(CONJUNTOS).default("inmuebles"),
  modo: z.enum(MODOS).default("completo"),
  // Un formulario manda texto: "true" confirma que una carga completa retire más del 20 % de lo vigente.
  confirmar_retiro: z.enum(["true", "false"]).default("false"),
});

// Quién puede cada ruta lo decide el contrato (RUTAS): suben admin_datos y planeacion; consultan los funcionarios.
@ApiTags("Cargas")
@ApiBearerAuth()
@Controller("cargas")
export class CargasController {
  constructor(@Inject(CargasService) private readonly cargas: CargasService) {}

  @Post()
  @HttpCode(201)
  @UseInterceptors(FileInterceptor("archivo", { limits: { fileSize: TAMANO_MAXIMO, files: 1 } }))
  @ApiOperation({ summary: "Sube un archivo de un conjunto, lo limpia y deja una versión nueva con su reporte de calidad" })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["archivo"],
      properties: {
        archivo: { type: "string", format: "binary", description: "CSV o XLSX; las zonas, en GeoJSON" },
        conjunto: { type: "string", enum: [...CONJUNTOS], default: "inmuebles" },
        modo: { type: "string", enum: [...MODOS], default: "completo", description: "completo: lo que no venga queda retirado. cambios: se mezcla con la versión vigente" },
        confirmar_retiro: {
          type: "string",
          enum: ["true", "false"],
          default: "false",
          description: "Solo en modo completo: si el archivo retira más del 20 % de los registros vigentes, la carga queda con errores salvo que esto venga en true",
        },
      },
    },
  })
  subir(@UploadedFile() archivo: ArchivoMultipart | undefined, @Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    if (!archivo) throw new ErrorApi(400, "Falta el archivo (campo «archivo»)");
    const datos = CuerpoCarga.safeParse(cuerpo ?? {});
    if (!datos.success) throw new ErrorApi(400, `El conjunto debe ser ${CONJUNTOS.join(", ")}; el modo, ${MODOS.join(" o ")}; y confirmar_retiro, true o false`);
    const { conjunto, modo, confirmar_retiro } = datos.data;
    return this.cargas.subir({ nombre: nombreDe(archivo), contenido: archivo.buffer }, conjunto, modo, usuario.nombre, confirmar_retiro === "true");
  }

  @Get()
  @ApiOperation({ summary: "Historial de cargas de todos los conjuntos, de la más antigua a la más reciente" })
  listar() {
    return this.cargas.listar();
  }

  // Va antes de ":id" para que "diferencia" no se tome como un id.
  @Get("diferencia")
  @ApiOperation({ summary: "Qué cambió entre dos cargas de inmuebles" })
  @ApiQuery({ name: "desde", description: "id_carga de la versión anterior" })
  @ApiQuery({ name: "hasta", description: "id_carga de la versión nueva" })
  diferencia(@Query("desde") desde: string | undefined, @Query("hasta") hasta: string | undefined) {
    if (!desde || !hasta) throw new ErrorApi(400, "Faltan los parámetros «desde» y «hasta» (id de carga)");
    return this.cargas.diferencia(desde, hasta);
  }

  @Get(":id")
  @ApiOperation({ summary: "Una carga con su reporte de calidad" })
  obtener(@Param("id") id: string) {
    return this.cargas.obtener(id);
  }

  @Post(":id/usar")
  @HttpCode(200)
  @ApiOperation({ summary: "Vuelve a usar una versión anterior (lista) de su conjunto; los resultados se recalculan con ella" })
  usar(@Param("id") id: string, @UsuarioActual() usuario: Usuario) {
    return this.cargas.usar(id, usuario.nombre);
  }
}
