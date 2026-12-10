import { Inject, Injectable } from "@nestjs/common";
import { planSinPersonas, type ParametrosPlan, type Plan, type Simulacion, type Usuario } from "@cauce/contrato";
import { EFECTOS_POR_DEFECTO, PARAMETROS_PLAN_POR_DEFECTO, calcularIndicadores, generarPlan, reponderar } from "@cauce/motor";
import { hayFiltros, leerFiltros, pasaFiltros } from "../model/filtros.js";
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

  /**
   * Lo que el navegador mueve en vivo (pesos, cortes, presupuesto y filtros) calculado aquí, porque necesita las personas
   * de cada inmueble y esas no salen de la API. Devuelve solo agregados: indicadores por nivel, el plan por zona, el
   * después de cada inmueble (factores y nivel, sin personas) y el costo de atender todo.
   */
  async simulacion(cuerpo: unknown, usuario: Usuario): Promise<Simulacion> {
    const parametros = await this.parametrosDe(cuerpo);
    const filtros = leerFiltros((cuerpo as { filtros?: unknown } | null)?.filtros);
    const [calculo, costos] = await Promise.all([this.modelo.calculo(), this.almacen.vigente("costos")]);
    const antes = reponderar(calculo.resultados, parametros.modelo);
    const porId = new Map(calculo.inmuebles.map((i) => [i.id_inmueble, i]));
    const indicadores = calcularIndicadores(
      { inmuebles: calculo.inmuebles },
      antes.filter((r) => pasaFiltros(porId.get(r.id_inmueble)!, r.nivel, filtros)),
      { conFiltros: hayFiltros(filtros) },
    );
    const datos = { inmuebles: calculo.inmuebles, zonas: calculo.zonas, costos: costos?.datos ?? [] };
    const ids = { id_plan: ID_SIMULACION, id_carga: calculo.id_carga, autor: usuario.nombre, fecha: new Date().toISOString() };
    const { plan, despues } = generarPlan(datos, parametros, ids, antes);
    const costo_total_cop = generarPlan(datos, { ...parametros, presupuesto_cop: Number.MAX_SAFE_INTEGER }, ids, antes).plan.meta.costo_total_cop;
    return {
      indicadores,
      plan,
      despues: despues.map(({ id_inmueble, puntaje, nivel, posicion, A, Vf, Vs, E }) => ({ id_inmueble, puntaje, nivel, posicion, A, Vf, Vs, E })),
      costo_total_cop,
    };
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

  /** Del más antiguo al más reciente. Los guardados antes traían personas por intervención: salen sin ellas. */
  async listar(): Promise<Plan[]> {
    return (await this.almacen.planes()).map(planSinPersonas);
  }

  async obtener(id_plan: string): Promise<Plan> {
    const plan = await this.almacen.plan(id_plan);
    if (!plan) throw new ErrorApi(404, `No existe el plan ${id_plan}`);
    return planSinPersonas(plan);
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
    const antes = reponderar(calculo.resultados, parametros.modelo);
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
