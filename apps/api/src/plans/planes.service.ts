import { Inject, Injectable } from "@nestjs/common";
import type { ParametrosPlan, Plan, Usuario } from "@cauce/contrato";
import { EFECTOS_POR_DEFECTO, PARAMETROS_PLAN_POR_DEFECTO, generarPlan, reponderar } from "@cauce/motor";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { ErrorApi } from "../common/errores.filter.js";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { ModeloService } from "../model/modelo.service.js";
import { validarParametros } from "../model/parametros.js";
import { EsquemaParametrosPlan, ID_SIMULACION } from "./planes.tipos.js";

const millones = (cop: number) => `$${Math.round(cop / 1_000_000).toLocaleString("es-CO")} M`;

/**
 * Planes de prevención. El plan (medidas, orden, costo y meta) lo calcula `generarPlan` de `@cauce/motor` sobre los
 * resultados vigentes; aquí solo se arman los parámetros, se guarda, se aprueba y se deja rastro en la auditoría.
 */
@Injectable()
export class PlanesService {
  /** Guardar y aprobar se hacen de a uno: así no se repite un id ni se aprueba dos veces el mismo plan. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(ModeloService) private readonly modelo: ModeloService,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
  ) {}

  /** Calcula un plan sin guardarlo: para mover presupuesto, pesos o efectos y ver qué pasa. */
  async simular(cuerpo: unknown, usuario: Usuario): Promise<Plan> {
    return this.generar(await this.parametrosDe(cuerpo), ID_SIMULACION, usuario);
  }

  /** Calcula y guarda un plan como borrador. */
  guardar(cuerpo: unknown, usuario: Usuario): Promise<Plan> {
    return this.enTurno(async () => {
      const parametros = await this.parametrosDe(cuerpo);
      const id_plan = `plan-${String((await this.almacen.planes()).length + 1).padStart(3, "0")}`;
      const plan = await this.generar(parametros, id_plan, usuario);
      await this.almacen.guardarPlan(plan);
      const { meta } = plan;
      await this.auditoria.registrar(
        usuario.nombre,
        "plan_guardado",
        `${id_plan} sobre ${plan.id_carga}: presupuesto ${millones(parametros.presupuesto_cop)}, ${meta.zonas_atendidas} zonas atendidas, ` +
          `${meta.inmuebles_bajan} de ${meta.criticos_antes} inmuebles críticos bajan de nivel, costo ${millones(meta.costo_total_cop)}`,
      );
      return plan;
    });
  }

  /** Del más antiguo al más reciente. */
  listar(): Promise<Plan[]> {
    return this.almacen.planes();
  }

  async obtener(id_plan: string): Promise<Plan> {
    const plan = await this.almacen.plan(id_plan);
    if (!plan) throw new ErrorApi(404, `No existe el plan ${id_plan}`);
    return plan;
  }

  /** Un borrador pasa a aprobado. El plan no se recalcula: se aprueba tal como quedó guardado. */
  aprobar(id_plan: string, usuario: Usuario): Promise<Plan> {
    return this.enTurno(async () => {
      const plan = await this.obtener(id_plan);
      if (plan.estado === "aprobado") throw new ErrorApi(409, `El plan ${id_plan} ya fue aprobado por ${plan.aprobado_por ?? "otra persona"}`);
      const aprobado: Plan = { ...plan, estado: "aprobado", aprobado_por: usuario.nombre };
      await this.almacen.actualizarPlan(aprobado);
      await this.auditoria.registrar(usuario.nombre, "plan_aprobado", `${id_plan} (autor: ${plan.autor}), costo ${millones(plan.meta.costo_total_cop)}`);
      return aprobado;
    });
  }

  /** Completa lo que no venga con el presupuesto por defecto, los pesos guardados y los efectos por defecto. */
  private async parametrosDe(cuerpo: unknown): Promise<ParametrosPlan> {
    const leidos = EsquemaParametrosPlan.safeParse(cuerpo ?? {});
    if (!leidos.success) {
      throw new ErrorApi(400, "Parámetros del plan no válidos: presupuesto_cop debe ser un número de 0 o más y cada efecto, un factor entre 0 y 1");
    }
    const { presupuesto_cop, modelo, efectos } = leidos.data;
    return {
      presupuesto_cop: presupuesto_cop ?? PARAMETROS_PLAN_POR_DEFECTO.presupuesto_cop,
      modelo: modelo === undefined ? await this.modelo.parametros() : validarParametros(modelo),
      efectos: { ...EFECTOS_POR_DEFECTO, ...efectos },
    };
  }

  /**
   * El plan sale de los resultados vigentes. Si los pesos o cortes del plan no son los guardados, los resultados se
   * reponderan con los mismos factores (no hace falta volver a calcular con los hogares).
   */
  private async generar(parametros: ParametrosPlan, id_plan: string, usuario: Usuario): Promise<Plan> {
    const [calculo, costos] = await Promise.all([this.modelo.calculo(), this.almacen.vigente("costos")]);
    const antes = reponderar(calculo.resultados, calculo.inmuebles, parametros.modelo);
    const { plan } = generarPlan(
      { inmuebles: calculo.inmuebles, zonas: calculo.zonas, costos: costos?.datos ?? [] },
      parametros,
      { id_plan, id_carga: calculo.id_carga, autor: usuario.nombre, fecha: new Date().toISOString() },
      antes,
    );
    return plan;
  }

  private enTurno<T>(trabajo: () => Promise<T>): Promise<T> {
    const turno = this.cola.then(trabajo);
    this.cola = turno.catch(() => undefined);
    return turno;
  }
}
