// "Ficha para la familia" desde el detalle de un inmueble: vista previa de la hoja, QR del enlace público, copiar, abrir e imprimir.

import { useEffect, useState } from "react";
import type { FichaFamilia } from "@cauce/contrato";
import { Aviso, Boton, BotonEnlace, CodigoQR, Dialogo, Esqueleto } from "../ui";
import { crearFicha, enlaceFicha, leerFicha } from "../api/ficha";
import { FichaEsqueleto, FichaHoja } from "./FichaHoja";
import { useContextoFicha } from "./estado";

/** Copia al portapapeles; si el navegador no deja (página sin https, permisos), cae a seleccionar y copiar. */
async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.append(campo);
    campo.select();
    const ok = document.execCommand("copy");
    campo.remove();
    return ok;
  }
}

export function ModalFicha({ id_inmueble, onCerrar }: { id_inmueble: string; onCerrar: () => void }) {
  const { listo, mock } = useContextoFicha();
  const [ficha, setFicha] = useState<FichaFamilia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<"si" | "no" | null>(null);
  // «Imprimir» muestra primero la hoja sola, como saldrá en el papel (algunos diálogos de impresión no traen vista previa).
  const [previa, setPrevia] = useState(false);

  useEffect(() => {
    if (!listo) return;
    let vigente = true;
    setError(null);
    crearFicha(id_inmueble, mock)
      .then(({ codigo }) => leerFicha(codigo, mock))
      .then(
        (f) => {
          if (!vigente) return;
          if (f) setFicha(f);
          else setError("La ficha se creó, pero todavía no se puede leer. Intenta de nuevo en un momento.");
        },
        (e: unknown) => vigente && setError(e instanceof Error ? e.message : String(e)),
      );
    return () => {
      vigente = false;
    };
  }, [id_inmueble, listo, mock]);

  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(null), 2500);
    return () => clearTimeout(t);
  }, [copiado]);

  const enlace = ficha ? enlaceFicha(ficha.codigo) : null;

  return (
    <Dialogo abierto onCerrar={onCerrar} titulo={previa ? "Vista previa de impresión" : "Ficha para la familia"} imprimible>
      {previa && ficha ? (
        <div className="ficha-previa">
          <div className="ficha-previa__acciones ui-no-imprimir">
            <span className="ficha-previa__nota">Así sale en el papel (tamaño carta).</span>
            <Boton onClick={() => setPrevia(false)}>Volver</Boton>
            <Boton variante="primario" onClick={() => window.print()}>
              Imprimir ahora
            </Boton>
          </div>
          <div className="ficha-previa__papel">
            <FichaHoja ficha={ficha} enlace={enlace ?? undefined} vistaPrevia />
          </div>
        </div>
      ) : (
      <div className="ficha-modal">
        <aside className="ficha-modal__acciones ui-no-imprimir" aria-label="Compartir la ficha">
          {enlace ? (
            <>
              <div className="ficha-modal__qr">
                <CodigoQR texto={enlace} tamano={200} etiqueta="Código QR del enlace público de la ficha" />
              </div>
              <p className="ficha-modal__ayuda">Con la cámara del celular se abre la ficha, sin cuenta ni clave.</p>
              <p className="ficha-modal__enlace" title={enlace}>
                {enlace}
              </p>
              <Boton variante="primario" bloque onClick={async () => setCopiado((await copiar(enlace)) ? "si" : "no")}>
                Copiar enlace
              </Boton>
              <div className="ficha-modal__fila">
                <BotonEnlace bloque href={enlace} target="_blank" rel="noopener noreferrer">
                  Abrir
                </BotonEnlace>
                <Boton bloque onClick={() => setPrevia(true)}>
                  Imprimir
                </Boton>
              </div>
              {copiado === "si" && <Aviso tipo="ok">Enlace copiado.</Aviso>}
              {copiado === "no" && <Aviso tipo="error">No se pudo copiar: selecciona el enlace y cópialo a mano.</Aviso>}
            </>
          ) : error ? (
            <Aviso tipo="error">{error}</Aviso>
          ) : (
            <>
              <Esqueleto ancho={200} alto={200} style={{ alignSelf: "center" }} />
              <Esqueleto alto={14} />
              <Esqueleto alto={42} />
            </>
          )}
          <Aviso>La ficha no lleva nombres, teléfonos ni datos del hogar: solo la vivienda y su riesgo.</Aviso>
        </aside>

        <div className="ficha-modal__vista">{ficha ? <FichaHoja ficha={ficha} enlace={enlace ?? undefined} vistaPrevia /> : error ? null : <FichaEsqueleto />}</div>
      </div>
      )}
    </Dialogo>
  );
}
