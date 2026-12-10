// Estado de la bandeja de avisos: carga de notificaciones y alertas, y las tres acciones (crear, aprobar, descartar).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AlertaLluvia } from "@cauce/contrato";
import { aclararAviso, aprobarAviso, crearBorrador, descartarAviso, listarAlertas, listarNotificaciones, reiniciarAvisosMock, simularAlerta, type BorradorAviso } from "../api/avisos";
import type { DatosApp } from "../api/cliente";
import { agruparAvisos, type GrupoAviso, type NotificacionVista } from "../avisos/grupos";

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useAvisos(datos: DatosApp | null, usuario: string) {
  const [notificaciones, setNotificaciones] = useState<NotificacionVista[] | null>(null);
  const [alertas, setAlertas] = useState<AlertaLluvia[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Grupos que se están aprobando o descartando (por clave), para deshabilitar su botón.
  const [ocupados, setOcupados] = useState<Set<string>>(new Set());
  const ctx = useMemo(() => (datos ? { datos, usuario } : null), [datos, usuario]);
  const crudas = useRef<NotificacionVista[]>([]);
  crudas.current = notificaciones ?? [];

  const recargar = useCallback(async () => {
    if (!ctx) return;
    try {
      const [n, a] = await Promise.all([listarNotificaciones(ctx), listarAlertas(ctx).catch(() => [] as AlertaLluvia[])]);
      setNotificaciones(n);
      setAlertas(a);
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [ctx]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const grupos = useMemo(() => agruparAvisos(notificaciones ?? []), [notificaciones]);

  // Mientras haya un borrador que sale solo, la bandeja se relee cada 15 s: así se ve cuando sale.
  const esperando = grupos.some((g) => g.estado === "borrador" && g.sale_solo);
  useEffect(() => {
    if (!esperando) return;
    const t = setInterval(() => void recargar(), 15_000);
    return () => clearInterval(t);
  }, [esperando, recargar]);

  const ocupar = async (clave: string, accion: () => Promise<void>) => {
    setOcupados((o) => new Set(o).add(clave));
    try {
      await accion();
      await recargar();
    } finally {
      setOcupados((o) => {
        const n = new Set(o);
        n.delete(clave);
        return n;
      });
    }
  };

  return {
    cargando: notificaciones === null && !error,
    error,
    grupos,
    alertas,
    ocupados,
    recargar,
    crear: async (b: BorradorAviso) => {
      if (!ctx) throw new Error("Los datos todavía no cargan.");
      await crearBorrador(ctx, b);
      await recargar();
    },
    aprobar: (g: GrupoAviso, mensaje: string) => ocupar(g.clave, async () => void (ctx && (await aprobarAviso(ctx, g.ids, mensaje)))),
    descartar: (g: GrupoAviso) =>
      ocupar(g.clave, async () => {
        if (ctx) await descartarAviso(ctx, crudas.current.filter((n) => g.ids.includes(n.id_notificacion)));
      }),
    simular: async (id_zona: string) => {
      const alerta = await simularAlerta(id_zona);
      await recargar();
      return alerta;
    },
    aclarar: (g: GrupoAviso) => ocupar(g.clave, async () => void (await aclararAviso(g.ids))),
    reiniciarMock: async () => {
      reiniciarAvisosMock();
      setNotificaciones(null);
      await recargar();
    },
  };
}
