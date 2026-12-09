import { Inject, Injectable } from "@nestjs/common";
import type { Usuario, Visita } from "@cauce/contrato";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { ErrorApi } from "../common/errores.filter.js";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { EsquemaFiltroVisitas, EsquemaVisita, MAXIMO_OBSERVACIONES } from "./visitas.tipos.js";

/**
 * Visitas de campo. Quedan como registro: el estado estructural observado no cambia el puntaje hasta que entre en una
 * nueva carga de inmuebles, para que el riesgo siempre salga de una versión de datos con su reporte de calidad.
 */
@Injectable()
export class VisitasService {
  /** Registrar se hace de a uno: los ids no se repiten. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
  ) {}

  /** En el orden en que se registraron; con `funcionario`, solo las suyas (sin importar mayúsculas). */
  async listar(query: unknown): Promise<Visita[]> {
    const leido = EsquemaFiltroVisitas.safeParse(query ?? {});
    if (!leido.success) throw new ErrorApi(400, "El filtro «funcionario» debe ser un texto de hasta 100 caracteres");
    const funcionario = leido.data.funcionario?.toLowerCase();
    const visitas = await this.almacen.visitas();
    return funcionario ? visitas.filter((v) => v.funcionario.toLowerCase() === funcionario) : visitas;
  }

  registrar(cuerpo: unknown, usuario: Usuario): Promise<Visita> {
    const turno = this.cola.then(async () => {
      const leido = EsquemaVisita.safeParse(cuerpo ?? {});
      if (!leido.success) {
        throw new ErrorApi(400, `La visita necesita id_inmueble, un estado estructural (Bueno, Regular, Malo o vacío) y observaciones de hasta ${MAXIMO_OBSERVACIONES} caracteres`);
      }
      const { id_inmueble, estado_estructural, observaciones } = leido.data;
      const inmuebles = await this.almacen.vigente("inmuebles");
      if (!inmuebles?.datos.some((i) => i.id_inmueble === id_inmueble)) throw new ErrorApi(404, `No existe la vivienda ${id_inmueble} en los datos vigentes`);

      const visita: Visita = {
        id_visita: `VIS-${String((await this.almacen.visitas()).length + 1).padStart(5, "0")}`,
        id_inmueble,
        funcionario: usuario.nombre,
        fecha: new Date().toISOString(),
        estado_estructural,
        observaciones,
      };
      await this.almacen.guardarVisita(visita);
      // En la auditoría no van las observaciones: son texto libre y podrían traer datos de las personas.
      await this.auditoria.registrar(usuario.nombre, "visita", `${visita.id_visita} a ${id_inmueble}: estado observado ${estado_estructural ?? "sin dato"}`);
      return visita;
    });
    this.cola = turno.catch(() => undefined);
    return turno;
  }
}
