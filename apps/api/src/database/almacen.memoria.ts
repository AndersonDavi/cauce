import type { Carga, ConjuntoDatos, EntradaAuditoria, ParametrosModelo, Plan, Visita } from "@cauce/contrato";
import type { ProgramadaGuardada } from "./almacen.js";
import type { Almacen, DatosConjunto, RegistroFicha, RegistroNotificacion, Version } from "./almacen.js";

/** Almacén en el proceso: para desarrollo y tests. Se pierde al reiniciar. */
export class AlmacenMemoria implements Almacen {
  private readonly versiones: Version[] = [];
  /** Versión en uso de cada conjunto. */
  private readonly enUso = new Map<ConjuntoDatos, string>();
  private parametrosModelo: ParametrosModelo | null = null;
  private readonly listaPlanes: Plan[] = [];
  private readonly entradas: EntradaAuditoria[] = [];
  private readonly registros: RegistroNotificacion[] = [];
  private readonly fichas: RegistroFicha[] = [];
  private readonly listaVisitas: Visita[] = [];
  private listaProgramadas: ProgramadaGuardada[] = [];

  async guardarVersion(version: Version): Promise<void> {
    this.versiones.push(version);
    if (version.carga.estado === "lista" && version.datos !== null) this.enUso.set(version.conjunto, version.carga.id_carga);
  }

  async cargas(): Promise<Carga[]> {
    return this.versiones.map((v) => v.carga);
  }

  async version(id_carga: string): Promise<Version | null> {
    return this.versiones.find((v) => v.carga.id_carga === id_carga) ?? null;
  }

  async vigente<C extends ConjuntoDatos>(conjunto: C): Promise<{ carga: Carga; datos: DatosConjunto[C] } | null> {
    const id = this.enUso.get(conjunto);
    const v = id ? this.versiones.find((x) => x.carga.id_carga === id) : undefined;
    return v && v.datos !== null ? { carga: v.carga, datos: v.datos as DatosConjunto[C] } : null;
  }

  async idsVigentes(): Promise<Partial<Record<ConjuntoDatos, string>>> {
    return Object.fromEntries(this.enUso);
  }

  async usarVersion(conjunto: ConjuntoDatos, id_carga: string): Promise<void> {
    this.enUso.set(conjunto, id_carga);
  }

  async totalCargas(): Promise<number> {
    return this.versiones.length;
  }

  async parametros(): Promise<ParametrosModelo | null> {
    return this.parametrosModelo;
  }

  async guardarParametros(parametros: ParametrosModelo): Promise<void> {
    this.parametrosModelo = structuredClone(parametros);
  }

  async guardarPlan(plan: Plan): Promise<void> {
    if (this.listaPlanes.some((p) => p.id_plan === plan.id_plan)) throw new Error(`Ya existe el plan ${plan.id_plan}`);
    this.listaPlanes.push(structuredClone(plan));
  }

  async actualizarPlan(plan: Plan): Promise<void> {
    const i = this.listaPlanes.findIndex((p) => p.id_plan === plan.id_plan);
    if (i === -1) throw new Error(`No existe el plan ${plan.id_plan}`);
    this.listaPlanes[i] = structuredClone(plan);
  }

  async planes(): Promise<Plan[]> {
    return structuredClone(this.listaPlanes);
  }

  async plan(id_plan: string): Promise<Plan | null> {
    const plan = this.listaPlanes.find((p) => p.id_plan === id_plan);
    return plan ? structuredClone(plan) : null;
  }

  async registrarAuditoria(entrada: EntradaAuditoria): Promise<void> {
    this.entradas.push({ ...entrada });
  }

  async auditoria(): Promise<EntradaAuditoria[]> {
    return [...this.entradas].reverse();
  }

  async guardarNotificaciones(registros: RegistroNotificacion[]): Promise<void> {
    const ids = new Set(this.registros.map((r) => r.notificacion.id_notificacion));
    for (const r of registros) {
      if (ids.has(r.notificacion.id_notificacion)) throw new Error(`Ya existe la notificación ${r.notificacion.id_notificacion}`);
      ids.add(r.notificacion.id_notificacion);
    }
    this.registros.push(...structuredClone(registros));
  }

  async actualizarNotificacion(registro: RegistroNotificacion): Promise<void> {
    const i = this.registros.findIndex((r) => r.notificacion.id_notificacion === registro.notificacion.id_notificacion);
    if (i === -1) throw new Error(`No existe la notificación ${registro.notificacion.id_notificacion}`);
    this.registros[i] = structuredClone(registro);
  }

  async notificaciones(): Promise<RegistroNotificacion[]> {
    return structuredClone(this.registros);
  }

  async guardarFicha(ficha: RegistroFicha): Promise<void> {
    if (this.fichas.some((f) => f.codigo === ficha.codigo || f.id_inmueble === ficha.id_inmueble)) throw new Error(`Ya existe una ficha con ese código o para ${ficha.id_inmueble}`);
    this.fichas.push({ ...ficha });
  }

  async fichaPorCodigo(codigo: string): Promise<RegistroFicha | null> {
    const f = this.fichas.find((x) => x.codigo === codigo);
    return f ? { ...f } : null;
  }

  async fichaPorInmueble(id_inmueble: string): Promise<RegistroFicha | null> {
    const f = this.fichas.find((x) => x.id_inmueble === id_inmueble);
    return f ? { ...f } : null;
  }

  async guardarVisita(visita: Visita): Promise<void> {
    if (this.listaVisitas.some((v) => v.id_visita === visita.id_visita)) throw new Error(`Ya existe la visita ${visita.id_visita}`);
    this.listaVisitas.push({ ...visita });
  }

  async visitas(): Promise<Visita[]> {
    return this.listaVisitas.map((v) => ({ ...v }));
  }

  async guardarProgramada(p: ProgramadaGuardada): Promise<void> {
    if (this.listaProgramadas.some((x) => x.id_programada === p.id_programada)) throw new Error(`Ya existe ${p.id_programada}`);
    this.listaProgramadas.push({ ...p });
  }

  async programadas(): Promise<ProgramadaGuardada[]> {
    return this.listaProgramadas.map((p) => ({ ...p }));
  }

  async quitarProgramada(id_programada: string): Promise<void> {
    this.listaProgramadas = this.listaProgramadas.filter((p) => p.id_programada !== id_programada);
  }
}
