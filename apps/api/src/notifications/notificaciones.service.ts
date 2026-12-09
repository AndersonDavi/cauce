import { Inject, Injectable } from "@nestjs/common";
import type { AlertaLluvia, CanalNotificacion, ElementoZona, Notificacion, Usuario } from "@cauce/contrato";
import { AlertasService } from "../alerts/alertas.service.js";
import { asuntoCorreo, CANALES_HOGAR, type ContextoAviso, destinatariosHogares, isoDeLectura, mensajePara } from "../alerts/referencia.js";
import { AuditoriaService } from "../audit/auditoria.service.js";
import { SISTEMA } from "../audit/auditoria.tipos.js";
import { ErrorApi } from "../common/errores.filter.js";
import { CONFIG, type Config } from "../config.js";
import { ALMACEN, type Almacen, type RegistroNotificacion } from "../database/almacen.js";
import { LluviaService } from "../rain/lluvia.service.js";
import { Envios } from "./envios.js";
import { CANALES_ALERTA, DESTINO_ZONA, EsquemaAprobacion, EsquemaNuevaNotificacion } from "./notificaciones.tipos.js";

/**
 * Bandeja de avisos, semiautomática: el sistema detecta las alertas y deja borradores, y nada sale hasta que alguien de
 * planeación lo aprueba. Todo queda registrado: quién aprobó o descartó y cuándo, también en la auditoría.
 */
@Injectable()
export class NotificacionesService {
  private readonly envios: Envios;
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
  }

  /** La bandeja: borradores y avisos ya resueltos, sin los descartados. Antes se crean los borradores de las alertas nuevas. */
  async listar(): Promise<Notificacion[]> {
    await this.enTurno(() => this.sembrarAlertas());
    return (await this.almacen.notificaciones()).filter((r) => r.descarte === null).map((r) => r.notificacion);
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
      return enviada;
    });
  }

  /** Quita un borrador de la bandeja. No se borra: queda con quién y cuándo, y en la auditoría. */
  descartar(id_notificacion: string, usuario: Usuario): Promise<void> {
    return this.enTurno(async () => {
      const registro = await this.borrador(id_notificacion);
      await this.almacen.actualizarNotificacion({ ...registro, descarte: { por: usuario.nombre, fecha: new Date().toISOString() } });
      await this.auditoria.registrar(usuario.nombre, "notificacion", `${id_notificacion} descartada: ${this.descripcion(registro.notificacion)}`);
    });
  }

  /** Un borrador por canal para cada alerta de lluvia que todavía no tiene aviso. */
  private async sembrarAlertas(): Promise<void> {
    const [alertas, registros] = await Promise.all([this.alertas.alertas(), this.almacen.notificaciones()]);
    const conAviso = new Set(registros.map((r) => r.notificacion.id_alerta).filter((x): x is string => Boolean(x)));
    const nuevas = alertas.filter((a) => !conAviso.has(a.id_alerta));
    if (!nuevas.length) return;

    const canales: CanalNotificacion[] = [...CANALES_ALERTA, ...this.envios.canalesReales()];
    const estaciones = new Map((await this.lluvia.estaciones()).map((e) => [e.id_estacion, e.nombre]));
    const id = await this.ids();
    let k = 0;
    const borradores: RegistroNotificacion[] = [];
    for (const a of nuevas) {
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
          },
          descarte: null,
        });
      }
    }
    if (!borradores.length) return;
    await this.almacen.guardarNotificaciones(borradores);
    await this.auditoria.registrar(SISTEMA, "notificacion", `${borradores.length} borradores por ${nuevas.length} alertas de lluvia, por aprobar`);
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
