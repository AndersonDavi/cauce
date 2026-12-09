// Piezas de la bandeja de avisos: vista previa por canal, confirmación en línea, cajón lateral y estado vacío.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { CanalNotificacion } from "@cauce/contrato";
import { asuntoCorreo, ETIQUETA_CANAL, guionLlamada, largoSms, tituloWhatsapp, type ContextoAviso } from "../avisos/plantillas";
import { Boton } from "./componentes";
import "./notificaciones.css";

const clases = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");

// ---------- Vista previa por canal ----------

/**
 * Cómo se vería un mismo aviso en cada canal: SMS con su contador de 160, burbuja de WhatsApp o Telegram, correo con
 * asunto y guion de llamada. El texto es uno solo; cada canal lo viste a su manera.
 */
export function VistaPreviaCanal({ canal, texto, contexto }: { canal: CanalNotificacion; texto: string; contexto: ContextoAviso }) {
  const limpio = texto.trim();
  const sms = canal === "sms" ? largoSms(texto) : null;
  return (
    <figure className={clases("ui-previa", `ui-previa--${canal}`)} aria-label={`Vista previa en ${ETIQUETA_CANAL[canal]}`}>
      <figcaption className="ui-previa__canal">
        <span>{ETIQUETA_CANAL[canal]}</span>
        {sms && (
          <span className={clases("ui-previa__contador", sms.excede && "ui-previa__contador--excede")} aria-live="polite">
            {sms.caracteres} / {sms.limite}
            {sms.excede && <> · se enviaría en {sms.mensajes} mensajes</>}
          </span>
        )}
      </figcaption>
      <div className="ui-previa__pantalla">
        {!limpio ? (
          <p className="ui-previa__vacio">El mensaje aparecerá aquí.</p>
        ) : canal === "correo" ? (
          <>
            <p className="ui-previa__asunto">
              <span>Asunto</span>
              {asuntoCorreo(contexto)}
            </p>
            <p className="ui-previa__cuerpo">{limpio}</p>
          </>
        ) : canal === "llamada" ? (
          <ol className="ui-previa__guion" aria-label="Guion de la llamada">
            {guionLlamada(limpio).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        ) : (
          <p className="ui-previa__burbuja">
            {canal === "whatsapp" && <strong>{tituloWhatsapp(contexto)}</strong>}
            {limpio}
          </p>
        )}
      </div>
    </figure>
  );
}

// ---------- Confirmación en línea ----------

/**
 * Botón que pide confirmar en el mismo lugar (sin ventana del navegador): al pulsarlo se reemplaza por la pregunta con
 * "confirmar" y "cancelar". Escape cancela.
 */
export function BotonConfirmar({ etiqueta, pregunta, confirmar = "Sí, continuar", cancelar = "Cancelar", onConfirmar, variante = "primario", ocupado, deshabilitado }: {
  etiqueta: string;
  pregunta: ReactNode;
  confirmar?: string;
  cancelar?: string;
  onConfirmar: () => void;
  variante?: "primario" | "secundario";
  ocupado?: boolean;
  deshabilitado?: boolean;
}) {
  const [pidiendo, setPidiendo] = useState(false);
  const si = useRef<HTMLButtonElement>(null);
  const abrir = useRef<HTMLButtonElement>(null);
  const venia = useRef(false);
  useEffect(() => {
    if (pidiendo) {
      si.current?.focus();
      venia.current = true;
    } else if (venia.current) {
      // Al cancelar el foco vuelve al botón de origen.
      venia.current = false;
      abrir.current?.focus();
    }
  }, [pidiendo]);
  if (!pidiendo)
    return (
      <Boton ref={abrir} variante={variante} disabled={deshabilitado || ocupado} onClick={() => setPidiendo(true)}>
        {ocupado ? "Enviando…" : etiqueta}
      </Boton>
    );
  const tecla = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setPidiendo(false);
    }
  };
  return (
    <div className="ui-confirmar ui-aparecer" role="group" aria-label="Confirmar" onKeyDown={tecla}>
      <p className="ui-confirmar__pregunta">{pregunta}</p>
      <div className="ui-confirmar__botones">
        <Boton
          ref={si}
          variante="primario"
          onClick={() => {
            setPidiendo(false);
            onConfirmar();
          }}
        >
          {confirmar}
        </Boton>
        <Boton variante="fantasma" onClick={() => setPidiendo(false)}>
          {cancelar}
        </Boton>
      </div>
    </div>
  );
}

// ---------- Cajón lateral ----------

const ENFOCABLES = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [role="combobox"], [tabindex]:not([tabindex="-1"])';

/**
 * Panel que entra desde la derecha (a todo el ancho en el celular) para un formulario corto sin salir de la vista.
 * Escape o el fondo lo cierran; el foco queda dentro y vuelve al botón que lo abrió.
 */
export function Cajon({ abierto, titulo, onCerrar, children }: { abierto: boolean; titulo: string; onCerrar: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const antes = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      antes?.focus?.({ preventScroll: true });
    };
  }, [abierto]);
  if (!abierto) return null;
  const tecla = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      // Las listas de los desplegables viven fuera del cajón: si hay una abierta, Escape es de ella.
      if (document.querySelector(".ui-lista")) return;
      onCerrar();
    } else if (e.key === "Tab" && panel.current) {
      const f = [...panel.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const primero = f[0]!;
      const ultimo = f[f.length - 1]!;
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === panel.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    }
  };
  return createPortal(
    <div className="ui-cajon" onKeyDown={tecla}>
      <div className="ui-cajon__fondo" onClick={onCerrar} aria-hidden />
      <aside ref={panel} className="ui-cajon__panel" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}>
        <header className="ui-cajon__cabecera">
          <h2>{titulo}</h2>
          <Boton variante="fantasma" tamano="s" onClick={onCerrar} aria-label="Cerrar">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </Boton>
        </header>
        <div className="ui-cajon__cuerpo">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

// ---------- Estado vacío ----------

/** Lo que se ve cuando no hay nada que mostrar: qué pasa, por qué y, si se puede, qué hacer. */
export function EstadoVacio({ icono, titulo, detalle, accion }: { icono?: ReactNode; titulo: string; detalle?: ReactNode; accion?: ReactNode }) {
  return (
    <div className="ui-vacio ui-aparecer">
      {icono && <span className="ui-vacio__icono">{icono}</span>}
      <strong>{titulo}</strong>
      {detalle && <p>{detalle}</p>}
      {accion}
    </div>
  );
}

// ---------- Foco en el primer error ----------

/**
 * Tras enviar un formulario con errores: lleva la vista y el foco al primer campo inválido (los campos de src/ui marcan
 * `aria-invalid`). Dentro de un cajón o panel, el scroll es el del contenedor que lo tenga.
 */
export function enfocarPrimerError(raiz: ParentNode | null): void {
  const campo = raiz?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!campo) return;
  campo.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  campo.focus({ preventScroll: true });
}
