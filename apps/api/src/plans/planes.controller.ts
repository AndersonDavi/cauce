import { Body, Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { PlanesService } from "./planes.service.js";

const CUERPO_PLAN = {
  schema: {
    type: "object",
    description: "Todo es opcional: sin presupuesto se usa el de por defecto; sin modelo, los pesos guardados; sin efectos, los del motor",
    properties: {
      presupuesto_cop: { type: "number", example: 10_000_000_000 },
      modelo: {
        type: "object",
        properties: {
          pesos: { type: "object", properties: { wf: { type: "number" }, ws: { type: "number" } } },
          cortes: { type: "object", properties: { medio: { type: "number" }, alto: { type: "number" }, critico: { type: "number" } } },
        },
      },
      efectos: { type: "object", description: "Factor entre 0 y 1 por medida: reubicar.E, mitigar_obra.factorA, mitigar_mejoramiento.factorVf, vigilar.factorVf, comunicar.factorVs" },
    },
  },
} as const;

/**
 * POST /simulacion: lo que la app mueve en vivo (pesos, cortes, presupuesto, filtros). La calcula el servidor porque
 * necesita las personas de cada inmueble, que no salen de la API; responde solo con agregados.
 */
@ApiTags("Planes")
@ApiBearerAuth()
@Controller()
export class SimulacionController {
  constructor(@Inject(PlanesService) private readonly planes: PlanesService) {}

  @Post("simulacion")
  @HttpCode(200)
  @ApiOperation({ summary: "Indicadores por nivel, plan y después por inmueble con los parámetros que se estén probando (solo agregados)" })
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        ...CUERPO_PLAN.schema.properties,
        filtros: { type: "object", description: "Filtros de la lista (localidad, barrio, id_zona, tipo_amenaza, nivel): solo cambian los indicadores" },
      },
    },
  })
  simular(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.planes.simulacion(cuerpo, usuario);
  }
}

// Quién puede cada ruta lo decide el contrato (RUTAS): simular, guardar y aprobar, planeación; consultar, los funcionarios.
@ApiTags("Planes")
@ApiBearerAuth()
@Controller("planes")
export class PlanesController {
  constructor(@Inject(PlanesService) private readonly planes: PlanesService) {}

  // Va antes de ":id" para que "simular" no se tome como un id.
  @Post("simular")
  @HttpCode(200)
  @ApiOperation({ summary: "Calcula el plan por zona (medida, orden, costo y meta de reducción) sin guardarlo" })
  @ApiBody(CUERPO_PLAN)
  simular(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.planes.simular(cuerpo, usuario);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: "Calcula el plan y lo guarda como borrador" })
  @ApiBody(CUERPO_PLAN)
  guardar(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.planes.guardar(cuerpo, usuario);
  }

  @Get()
  @ApiOperation({ summary: "Planes guardados, del más antiguo al más reciente" })
  listar() {
    return this.planes.listar();
  }

  @Get(":id")
  @ApiOperation({ summary: "Un plan guardado" })
  obtener(@Param("id") id: string) {
    return this.planes.obtener(id);
  }

  @Post(":id/aprobar")
  @HttpCode(200)
  @ApiOperation({ summary: "Aprueba un borrador tal como quedó guardado" })
  aprobar(@Param("id") id: string, @UsuarioActual() usuario: Usuario) {
    return this.planes.aprobar(id, usuario);
  }
}
