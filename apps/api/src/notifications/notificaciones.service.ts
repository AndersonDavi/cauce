import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { AlertaLluvia, CanalNotificacion, ElementoZona, Notificacion, Usuario } from "@cauce/contrato";
import { AlertasService, instanteLectura } from "../alerts/alertas.service.js";
import { asuntoCorreo, CANALES_HOGAR, type ContextoAviso, destinatariosHogares, isoDeLectura, mensajePara } from "../alerts/referencia.js";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { SISTEMA } from "../audit/auditoria.tipos.js";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { ALMACEN, type Almacen, type RegistroNotificacion } from "../database/almacen.js";
import { LluviaService } from "../rain/lluvia.service.js";
import { Envios } from "./envios.js";
import { CANALES_ALERTA, DESTINO_ZONA, EsquemaAclaracion, EsquemaAprobacion, EsquemaNuevaNotificacion, EsquemaSimulacro } from "./notificaciones.tipos.js";

/** Solo las alertas de lluvia de la última hora salen solas: las viejas (como las de septiembre del sample) esperan a una persona. */
const RECIENTE_MS = 60 * 60_000;
/** Cada cuánto se revisa si algún borrador ya debe salir solo. */
const REVISION_MS = 15_000;
/** Quién figura como aprobador cuando un aviso sale solo. */
export const SIN_REVISION = "Cauce (nadie lo revisó a tiempo)";

/**
 * Bandeja de avisos. El sistema detecta las alertas de lluvia y deja borradores; una persona de planeación los aprueba,
 * corrige o descarta. Si una alerta es reciente y nadie la revisa a tiempo (10 minutos por defecto), el aviso a toda la
 * zona sale solo: en una emergencia, esperar a alguien es peor que un falso positivo, y un falso positivo se corrige con
 * una aclaración. Los avisos a hogares y los escritos a mano siempre esperan a una persona. Todo queda en la auditoría.
 */
@Injectable()
export class NotificacionesService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("Notificaciones");
  private readonly envios: Envios;
  private readonly sinRevisionMs: number | null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  /** Crear, aprobar y descartar se hacen de a uno: los ids no se repiten y un aviso no se aprueba dos veces. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(AlertasService) private readonly alertas: AlertasService,
    @Inject(AuditoriaService) private readonly auditoria: AuditoriaService,
    @Inject(LluviaService) private readonly lluvia: LluviaService,
    @Inject(CONFIG) config: Config,
  ) {
    this.envios = new Envios(config);
    this.sinRevisionMs = config.envioSinRevisionMs;
  }

  onModuleInit(): void {
    if (this.sinRevisionMs === null) return;
    // Sin que nadie abra la bandeja: cada 15 s se crean los borradores de alertas nuevas y sale lo que ya venció.
    this.reloj = setInterval(() => {
      this.enTurno(async () => {
        await this.sembrarAlertas();
        await this.escalar();
      }).catch((e: unknown) => this.log.warn(`Revisión de avisos: ${e instanceof Error ? e.message : String(e)}`));
    }, REVISION_MS);
    this.reloj.unref();
  }

  onModuleDestroy(): void {
    if (this.reloj) clearInterval(this.reloj);
  }

  /** La bandeja: borradores y avisos ya resueltos, sin los descartados. Antes se crean los borradores nuevos y sale lo vencido. */
  async listar(): Promise<Notificacion[]> {
    await this.enTurno(async () => {
      await this.sembrarAlertas();
      await this.escalar();
    });
    return (await this.almacen.notificaciones()).filter((r) => r.descarte === null).map((r) => r.notificacion);
  }

  /** Simulacro: alerta de lluvia en la zona, ahora, con sus borradores (que salen solos si nadie los revisa). */
  simular(cuerpo: unknown, usuario: Usuario): Promise<AlertaLluvia> {
    return this.enTurno(async () => {
      const leido = EsquemaSimulacro.safeParse(cuerpo ?? {});
      if (!leido.success) throw new ErrorApi(400, "El simulacro necesita id_zona");
      const alerta = await this.alertas.simular(leido.data.id_zona);
      await this.auditoria.registrar(usuario.nombre, "notificacion", `simulacro de lluvia en ${alerta.id_zona}: ${alerta.lluvia_mm_h} mm/h (umbral ${alerta.umbral_mm_h})`);
      await this.sembrarAlertas();
      return alerta;
    });
  }

  /**
   * Un aviso ya enviado a la zona resultó falso: se manda por el mismo canal y a la misma zona un mensaje que levanta la
   * alerta, aprobado por quien lo pide. El aviso original queda marcado con su aclaración.
   */
  aclarar(id_notificacion: string, cuerpo: unknown, usuario: Usuario): Promise<Notificacion> {
    return this.enTurno(async () => {
      const leido = EsquemaAclaracion.safeParse(cuerpo ?? {});
      if (!leido.success) throw new ErrorApi(400, "El mensaje de la aclaración debe tener de 1 a 1.000 caracteres");
      const registro = (await this.almacen.notificaciones()).find((r) => r.notificacion.id_notificacion === id_notificacion);
      if (!registro || registro.descarte) throw new ErrorApi(404, `No existe el aviso ${id_notificacion}`);
      const original = registro.notificacion;
      if (original.tipo !== "alerta_zona" || !original.id_zona) throw new ErrorApi(409, "Solo se aclaran los avisos a toda una zona");
      if (original.estado === "borrador" || original.estado === "aprobada") throw new ErrorApi(409, `El aviso ${id_notificacion} todavía no salió: descártalo en vez de aclararlo`);
      if (original.aclarado_por) throw new ErrorApi(409, `El aviso ${id_notificacion} ya tiene su aclaración (${original.aclarado_por})`);
      const zona = await this.zonaDe(original.id_zona);
      const ahora = new Date().toISOString();
      const id = await this.ids();
      const aclaracion: Notificacion = {
        id_notificacion: id(1),
        tipo: "alerta_zona",
        canal: original.canal,
        id_zona: original.id_zona,
        id_hogar: null,
        destino_enmascarado: DESTINO_ZONA,
        mensaje: leido.data.mensaje ?? `Aclaración: se levanta la alerta en ${zona.nombre_zona}. El aviso anterior no se confirmó y no hace falta salir de casa por él. Si ve peligro, llame al 123.`,
        estado: "aprobada",
        fecha: ahora,
        origen: "aclaracion",
        id_alerta: original.id_alerta ?? null,
        aprobada_por: usuario.nombre,
        fecha_aprobacion: ahora,
        fuente_texto: "plantilla",
        aclara: original.id_notificacion,
      };
      const enviada: Notificacion = { ...aclaracion, estado: await this.envios.enviar(aclaracion, { asunto: `Se levanta la alerta en ${zona.nombre_zona}` }) };
      await this.almacen.guardarNotificaciones([{ notificacion: enviada, descarte: null }]);
      await this.almacen.actualizarNotificacion({ notificacion: { ...original, aclarado_por: enviada.id_notificacion }, descarte: null });
      await this.auditoria.registrar(usuario.nombre, "notificacion", `${id_notificacion} aclarado con ${enviada.id_notificacion}: ${this.descripcion(enviada)}, ${enviada.estado}`);
      return enviada;
    });
  }

  /**
   * Un borrador escrito por un funcionario. A la zona: una notificación para toda la zona. A hogares: una por cada hogar
   * de la zona que aceptó avisos y prefiere ese canal; el navegador nunca recibe la lista de hogares. Devuelve la primera.
   */
  crear(cuerpo: unknown): Promise<Notificacion> {
    return this.enTurno(async () => {
      const leido = EsquemaNuevaNotificacion.safeParse(cuerpo ?? {});
      if (!leido.success) throw new ErrorApi(400, "El aviso necesita tipo (alerta_zona u hogar), canal, id_zona y un mensaje de 1 a 1.000 caracteres");
      const { tipo, canal, id_zona, mensaje, fuente_texto, id_alerta } = leido.data;
      await this.zonaDe(id_zona);

      const base = { id_zona, mensaje, estado: "borrador" as const, fecha: new Date().toISOString(), origen: "manual" as const, id_alerta: id_alerta ?? null, aprobada_por: null, fecha_aprobacion: null, fuente_texto: fuente_texto ?? ("plantilla" as const) };
      const id = await this.ids();
      let nuevas: Notificacion[];
      if (tipo === "alerta_zona") {
        nuevas = [{ ...base, id_notificacion: id(1), tipo, canal, id_hogar: null, destino_enmascarado: DESTINO_ZONA }];
      } else {
        if (!CANALES_HOGAR.includes(canal)) throw new ErrorApi(400, "A los hogares solo se les avisa por SMS, WhatsApp o llamada");
        const [hogares, inmuebles] = await Promise.all([this.almacen.vigente("hogares"), this.almacen.vigente("inmuebles")]);
        const destinatarios = destinatariosHogares(id_zona, hogares?.datos ?? [], inmuebles?.datos ?? [], [canal]);
        if (!destinatarios.length) throw new ErrorApi(409, "Ningún hogar de la zona aceptó recibir avisos por ese canal");
        nuevas = destinatarios.map((d, i) => ({ ...base, id_notificacion: id(i + 1), tipo, canal: d.canal, id_hogar: d.hogar.id_hogar, destino_enmascarado: d.hogar.telefono_enmascarado }));
      }
      await this.almacen.guardarNotificaciones(nuevas.map((notificacion) => ({ notificacion, descarte: null })));
      return nuevas[0]!;
    });
  }

  /** Aprueba un borrador (con el texto corregido, si viene) y lo envía por su canal. */
  aprobar(id_notificacion: string, cuerpo: unknown, usuario: Usuario): Promise<Notificacion> {
    return this.enTurno(async () => {
      const leido = EsquemaAprobacion.safeParse(cuerpo ?? {});
      if (!leido.success) throw new ErrorApi(400, "El mensaje corregido debe tener de 1 a 1.000 caracteres");
      const registro = await this.borrador(id_notificacion);
      const n = registro.notificacion;
      const aprobada: Notificacion = { ...n, mensaje: leido.data.mensaje ?? n.mensaje, estado: "aprobada", aprobada_por: usuario.nombre, fecha_aprobacion: new Date().toISOString() };
      const zona = n.id_zona ? await this.zonaDe(n.id_zona).catch(() => null) : null;
      const asunto = zona ? asuntoCorreo(this.contexto(zona)) : "Aviso de Cauce";
      const enviada: Notificacion = { ...aprobada, estado: await this.envios.enviar(aprobada, { asunto }) };
      await this.almacen.actualizarNotificacion({ notificacion: enviada, descarte: null });
      await this.auditoria.registrar(usuario.nombre, "notificacion", `${id_notificacion} aprobada: ${this.descripcion(enviada)}, ${enviada.estado}`);
      await this.tomarControl(n.id_alerta);
      return enviada;
    });
  }

  /** Quita un borrador de la bandeja. No se borra: queda con quién y cuándo, y en la auditoría. */
  descartar(id_notificacion: string, usuario: Usuario): Promise<void> {
    return this.enTurno(async () => {
      const registro = await this.borrador(id_notificacion);
      await this.almacen.actualizarNotificacion({ ...registro, descarte: { por: usuario.nombre, fecha: new Date().toISOString() } });
      await this.auditoria.registrar(usuario.nombre, "notificacion", `${id_notificacion} descartada: ${this.descripcion(registro.notificacion)}`);
      await this.tomarControl(registro.notificacion.id_alerta);
    });
  }

  /** Un borrador por canal para cada alerta de lluvia que todavía no tiene aviso. */
  private async sembrarAlertas(): Promise<void> {
    const [alertas, registros] = await Promise.all([this.alertas.alertas(), this.almacen.notificaciones()]);
    const conAviso = new Set(registros.map((r) => r.notificacion.id_alerta).filter((x): x is string => Boolean(x)));
    const nuevas = alertas.filter((a) => !conAviso.has(a.id_alerta));
    if (!nuevas.length) return;

    // WhatsApp ya está entre los de la alerta: si además sale de verdad, no se repite el borrador.
    const canales: CanalNotificacion[] = [...new Set([...CANALES_ALERTA, ...this.envios.canalesReales()])];
    const estaciones = new Map((await this.lluvia.estaciones()).map((e) => [e.id_estacion, e.nombre]));
    const id = await this.ids();
    let k = 0;
    const borradores: RegistroNotificacion[] = [];
    const ahora = Date.now();
    for (const a of nuevas) {
      // Una alerta de la última hora sale sola si nadie la revisa a tiempo; una vieja espera a una persona.
      const reciente = this.sinRevisionMs !== null && ahora - instanteLectura(a.fecha_hora) < RECIENTE_MS;
      const sale_solo = reciente ? new Date(ahora + this.sinRevisionMs!).toISOString() : null;
      const zona = await this.zonaDe(a.id_zona).catch(() => null);
      if (!zona) continue;
      const mensaje = mensajePara(this.contexto(zona, a, estaciones.get(a.id_estacion)), canales);
      for (const canal of canales) {
        borradores.push({
          notificacion: {
            id_notificacion: id(++k),
            tipo: "alerta_zona",
            canal,
            id_zona: a.id_zona,
            id_hogar: null,
            destino_enmascarado: DESTINO_ZONA,
            mensaje,
            estado: "borrador",
            // El borrador nace cuando pasó la lluvia, como en el demo.
            fecha: isoDeLectura(a.fecha_hora),
            origen: "alerta_lluvia",
            id_alerta: a.id_alerta,
            aprobada_por: null,
            fecha_aprobacion: null,
            fuente_texto: "plantilla",
            sale_solo,
          },
          descarte: null,
        });
      }
    }
    if (!borradores.length) return;
    await this.almacen.guardarNotificaciones(borradores);
    await this.auditoria.registrar(SISTEMA, "notificacion", `${borradores.length} borradores por ${nuevas.length} alertas de lluvia, por aprobar`);
  }

  /** Envía los borradores cuya hora de salir sola ya pasó, como aprobados por el sistema y marcados «sin revisión». */
  private async escalar(): Promise<void> {
    if (this.sinRevisionMs === null) return;
    const ahora = Date.now();
    const vencidos = (await this.almacen.notificaciones()).filter(
      (r) => r.descarte === null && r.notificacion.estado === "borrador" && r.notificacion.sale_solo && Date.parse(r.notificacion.sale_solo) <= ahora,
    );
    for (const { notificacion: n } of vencidos) {
      const aprobada: Notificacion = { ...n, estado: "aprobada", aprobada_por: SIN_REVISION, fecha_aprobacion: new Date().toISOString(), sin_revision: true };
      const zona = n.id_zona ? await this.zonaDe(n.id_zona).catch(() => null) : null;
      const asunto = zona ? asuntoCorreo(this.contexto(zona)) : "Aviso de Cauce";
      const enviada: Notificacion = { ...aprobada, estado: await this.envios.enviar(aprobada, { asunto }) };
      await this.almacen.actualizarNotificacion({ notificacion: enviada, descarte: null });
      await this.auditoria.registrar(SISTEMA, "notificacion", `${n.id_notificacion} salió sin revisión (nadie la aprobó ni la descartó a tiempo): ${this.descripcion(enviada)}, ${enviada.estado}`);
    }
  }

  /** Una persona tomó una decisión sobre una alerta: sus demás borradores ya no salen solos, esperan a esa persona. */
  private async tomarControl(id_alerta: string | null | undefined): Promise<void> {
    if (!id_alerta) return;
    for (const r of await this.almacen.notificaciones()) {
      if (r.descarte !== null || r.notificacion.estado !== "borrador" || r.notificacion.id_alerta !== id_alerta || !r.notificacion.sale_solo) continue;
      await this.almacen.actualizarNotificacion({ ...r, notificacion: { ...r.notificacion, sale_solo: null } });
    }
  }

  private async borrador(id_notificacion: string): Promise<RegistroNotificacion> {
    const registro = (await this.almacen.notificaciones()).find((r) => r.notificacion.id_notificacion === id_notificacion);
    if (!registro) throw new ErrorApi(404, `No existe el aviso ${id_notificacion}`);
    if (registro.descarte) throw new ErrorApi(409, `El aviso ${id_notificacion} ya fue descartado`);
    if (registro.notificacion.estado !== "borrador") throw new ErrorApi(409, `El aviso ${id_notificacion} ya fue aprobado`);
    return registro;
  }

  /** Propiedades de la zona en la versión vigente: el nombre y la amenaza son los que usa la plantilla. */
  private async zonaDe(id_zona: string): Promise<ElementoZona> {
    const zonas = await this.almacen.vigente("zonas");
    const zona = zonas?.datos.features.find((f) => f.properties.id_zona === id_zona)?.properties;
    if (!zona) throw new ErrorApi(404, `No existe la zona ${id_zona}`);
    return zona;
  }

  private contexto(zona: ElementoZona, alerta?: AlertaLluvia, estacion?: string): ContextoAviso {
    return { amenaza: zona.tipo_amenaza, zona: zona.nombre_zona, destino: "zona", lluvia_mm_h: alerta?.lluvia_mm_h, umbral_mm_h: alerta?.umbral_mm_h, estacion: estacion ?? null };
  }

  /** Para la auditoría: qué aviso fue, sin teléfonos ni datos del hogar. */
  private descripcion(n: Notificacion): string {
    return `${n.tipo === "hogar" ? "a un hogar" : "a toda la zona"} ${n.id_zona ?? ""} por ${n.canal}`;
  }

  /** Ids consecutivos: NOT-00001, NOT-00002… contando también los descartados. */
  private async ids(): Promise<(k: number) => string> {
    const total = (await this.almacen.notificaciones()).length;
    return (k: number) => `NOT-${String(total + k).padStart(5, "0")}`;
  }

  private enTurno<T>(trabajo: () => Promise<T>): Promise<T> {
    const turno = this.cola.then(trabajo);
    this.cola = turno.catch(() => undefined);
    return turno;
  }
}
