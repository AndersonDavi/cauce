import { Inject, Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import type { FuncionarioCampo, Usuario, Visita, VisitaProgramada } from "@cauce/contrato";
import { SesionService } from "../auth/sesion.service.js";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { ErrorApi } from "../common/errores.filter.js";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { DIAS_AGENDA, EsquemaFiltroVisitas, EsquemaProgramar, EsquemaVisita, MAXIMO_OBSERVACIONES, hoyColombia } from "./visitas.tipos.js";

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
    @Inject(SesionService) private readonly sesion: SesionService,
  ) {}

  /** A quién se le puede agendar: cuentas de campo con acceso y con su clave ya elegida. Solo nombre y foto. */
  funcionarios(): FuncionarioCampo[] {
    return this.sesion
      .todas()
      .filter((c) => c.rol === "campo" && !c.desactivada && c.clave)
      .map(({ id_usuario, nombre, foto_url }) => ({ id_usuario, nombre, foto_url }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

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

  // ---------- Agenda ----------

  /**
   * La agenda, por día. Una programada queda cumplida con la primera visita de ese funcionario a ese inmueble registrada
   * después de programarla. Con `funcionario`, solo la suya.
   */
  async agenda(query: unknown): Promise<VisitaProgramada[]> {
    const leido = EsquemaFiltroVisitas.safeParse(query ?? {});
    if (!leido.success) throw new ErrorApi(400, "El filtro «funcionario» debe ser un texto de hasta 100 caracteres");
    const funcionario = leido.data.funcionario?.toLowerCase();
    const [programadas, visitas] = await Promise.all([this.almacen.programadas(), this.almacen.visitas()]);
    const usadas = new Set<string>();
    return programadas
      .filter((p) => !funcionario || p.funcionario.toLowerCase() === funcionario)
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creada.localeCompare(b.creada))
      .map((p) => {
        const hecha = visitas.find(
          (v) => !usadas.has(v.id_visita) && v.id_inmueble === p.id_inmueble && v.funcionario.toLowerCase() === p.funcionario.toLowerCase() && v.fecha >= p.creada,
        );
        if (hecha) usadas.add(hecha.id_visita);
        return { ...p, id_visita: hecha?.id_visita ?? null };
      });
  }

  async programar(cuerpo: unknown, usuario: Usuario): Promise<VisitaProgramada> {
    const leido = EsquemaProgramar.safeParse(cuerpo ?? {});
    if (!leido.success) throw new ErrorApi(400, "Para programar hace falta id_inmueble y la fecha (AAAA-MM-DD)");
    const { id_inmueble, fecha } = leido.data;
    // El funcionario de campo programa su propia agenda; planeación (o el superadministrador) dice para quién.
    const funcionario = usuario.rol === "campo" ? usuario.nombre : leido.data.funcionario;
    if (!funcionario) throw new ErrorApi(400, "Indica el funcionario de campo que hará la visita");
    if (usuario.rol !== "campo" && !this.funcionarios().some((f) => f.nombre.toLowerCase() === funcionario.toLowerCase())) {
      throw new ErrorApi(400, `${funcionario} no es un funcionario de campo con acceso`);
    }
    const hoy = hoyColombia();
    const limite = hoyColombia(new Date(Date.now() + DIAS_AGENDA * 86_400_000));
    if (fecha < hoy) throw new ErrorApi(400, "La fecha ya pasó: programa para hoy o un día siguiente");
    if (fecha > limite) throw new ErrorApi(400, `Se programa hasta ${DIAS_AGENDA} días adelante`);
    const inmuebles = await this.almacen.vigente("inmuebles");
    if (!inmuebles?.datos.some((i) => i.id_inmueble === id_inmueble)) throw new ErrorApi(404, `No existe la vivienda ${id_inmueble} en los datos vigentes`);
    const pendiente = (await this.agenda({ funcionario })).find((p) => p.id_inmueble === id_inmueble && !p.id_visita);
    if (pendiente) throw new ErrorApi(409, `${id_inmueble} ya está en la agenda de ${funcionario} para el ${pendiente.fecha}`);
    const programada = { id_programada: `AGE-${randomBytes(6).toString("hex")}`, id_inmueble, funcionario, fecha, programada_por: usuario.nombre, creada: new Date().toISOString() };
    await this.almacen.guardarProgramada(programada);
    await this.auditoria.registrar(usuario.nombre, "visita", `Programó ${id_inmueble} para ${funcionario} el ${fecha}`);
    return { ...programada, id_visita: null };
  }

  /** Quita una visita pendiente. El funcionario de campo, solo de su agenda; una ya hecha queda. */
  async quitar(id: string, usuario: Usuario): Promise<void> {
    const p = (await this.agenda({})).find((x) => x.id_programada === id);
    if (!p) throw new ErrorApi(404, "Esa visita no está en la agenda");
    if (usuario.rol === "campo" && p.funcionario.toLowerCase() !== usuario.nombre.toLowerCase()) throw new ErrorApi(403, "Solo puedes quitar visitas de tu agenda");
    if (p.id_visita) throw new ErrorApi(409, "Esa visita ya se hizo: queda en el registro");
    await this.almacen.quitarProgramada(id);
    await this.auditoria.registrar(usuario.nombre, "visita", `Quitó de la agenda ${p.id_inmueble} (${p.funcionario}, ${p.fecha})`);
  }
}
