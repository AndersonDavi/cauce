// La hoja de la ficha para la familia: una página clara, legible en el celular e imprimible en una sola hoja.
// Se usa tal cual en la vista pública y en la vista previa del modal.

import type { CSSProperties } from "react";
import type { FichaFamilia } from "@cauce/contrato";
import { BotonEnlace, CodigoQR, COLOR_NIVEL, EscalaNivel, Esqueleto, ETIQUETA_AMENAZA, fechaLarga, IconoAmenaza, InsigniaIA, Marca } from "../ui";
import { FRASE_NIVEL, MENSAJE_SIN_PUNTO_ENCUENTRO, SI_PASA, textoMedida } from "./contenido";
import "./ficha.css";

const MOMENTOS = [
  { clave: "antes", titulo: "Antes" },
  { clave: "durante", titulo: "Durante" },
  { clave: "despues", titulo: "Después" },
] as const;

/** Ilustraciones monocromas de "Qué hacer", una por amenaza y momento (`inundacion-antes.webp`, ...). */
const ILUSTRACIONES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>("./ilustraciones/*.webp", { eager: true, query: "?url", import: "default" })).map(([ruta, url]) => [
    ruta.replace("./ilustraciones/", "").replace(".webp", ""),
    url,
  ]),
);

/** Una acción con su verbo en negrita: «**Sal** hacia…», «**No cruces** corrientes…». */
function Accion({ texto }: { texto: string }) {
  const palabras = texto.split(" ");
  const n = palabras[0] === "No" ? 2 : 1;
  return (
    <li>
      <strong>{palabras.slice(0, n).join(" ")}</strong> {palabras.slice(n).join(" ")}
    </li>
  );
}

/** Mientras llega la ficha: mismo marco que la hoja para que no salte al cargar. */
export function FichaEsqueleto() {
  return (
    <div className="ficha" data-tema="claro" aria-busy aria-label="Cargando la ficha">
      <Esqueleto ancho={140} alto={30} />
      <Esqueleto ancho="70%" alto={28} />
      <Esqueleto alto={88} />
      <Esqueleto alto={14} />
      <Esqueleto alto={14} ancho="80%" />
      <Esqueleto alto={160} />
      <Esqueleto alto={72} />
    </div>
  );
}

/**
 * `enlace` es la dirección pública de la ficha: con ella la hoja impresa lleva un QR para volver a la versión digital.
 * En la vista previa el QR queda oculto en pantalla (ya está en el modal) y solo sale al imprimir.
 */
export function FichaHoja({ ficha, enlace, vistaPrevia }: { ficha: FichaFamilia; enlace?: string; vistaPrevia?: boolean }) {
  const frase = FRASE_NIVEL[ficha.nivel];
  const siPasa = SI_PASA[ficha.tipo_amenaza];
  return (
    // Siempre en claro, aunque la app esté en oscuro: se lee mejor al sol y es como sale en papel.
    <article className={vistaPrevia ? "ficha ficha--previa" : "ficha"} data-tema="claro" aria-label={`Ficha para la familia de ${ficha.direccion_aprox}`}>
      <header className="ficha__marca">
        <Marca tamano={30} />
        <div>
          <strong>Cauce</strong>
          <span>Ficha para la familia</span>
        </div>
      </header>

      <div>
        <h1 className="ficha__titulo">{ficha.direccion_aprox}</h1>
        <p className="ficha__sub">
          {ficha.barrio} · {ficha.localidad}
        </p>
      </div>

      <section className="ficha__nivel" style={{ "--color-nivel": COLOR_NIVEL[ficha.nivel] } as CSSProperties} aria-label="Nivel de riesgo">
        <div className="ficha__nivel-texto">
          <h2 className="ficha__nivel-titulo">{frase.titulo}</h2>
          <p className="ficha__frase">{frase.detalle}</p>
          <EscalaNivel nivel={ficha.nivel} />
        </div>
        <div className="ficha__amenaza">
          <IconoAmenaza tipo={ficha.tipo_amenaza} tamano={44} />
          <span className="ficha__amenaza-texto">
            <small>Amenaza</small>
            <strong>{ETIQUETA_AMENAZA[ficha.tipo_amenaza]}</strong>
          </span>
        </div>
      </section>

      {/* Lo urgente, arriba: qué hacer ya, a dónde ir y a quién llamar con un toque. */}
      <section className="ficha__urgente" aria-label={siPasa.titulo}>
        <h2>{siPasa.titulo}</h2>
        <p className="ficha__urgente-accion">{siPasa.accion}</p>
        <div className="ficha__contactos">
          {ficha.contactos.map((c) => (
            <BotonEnlace key={c.telefono} href={`tel:${c.telefono}`} className="ficha__llamar" aria-label={`Llamar a ${c.nombre}, ${c.telefono}`}>
              <strong>{c.telefono}</strong>
              <span>{c.nombre}</span>
            </BotonEnlace>
          ))}
        </div>
        <p className="ficha__encuentro">
          <strong>Punto de encuentro:</strong> {ficha.punto_encuentro ?? MENSAJE_SIN_PUNTO_ENCUENTRO}
        </p>
      </section>

      {ficha.texto && <p className="ficha__texto">{ficha.texto.texto}</p>}

      <section className="ficha__bloque">
        <h2>Por qué</h2>
        {ficha.porque.length ? (
          <ul className="ficha__lista">
            {ficha.porque.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <p className="ficha__vacio">No hay datos suficientes para detallar las razones de este nivel.</p>
        )}
      </section>

      <section className="ficha__bloque">
        <h2>Qué hacer</h2>
        <div className="ficha__momentos">
          {MOMENTOS.map((m, i) => (
            <div key={m.clave} className="ficha__momento">
              {ILUSTRACIONES[`${ficha.tipo_amenaza}-${m.clave}`] && (
                <img className="ficha__ilus" src={ILUSTRACIONES[`${ficha.tipo_amenaza}-${m.clave}`]} alt="" loading="lazy" />
              )}
              <div className="ficha__momento-texto">
                <h3>
                  <span className="ficha__paso">{i + 1}</span>
                  {m.titulo}
                </h3>
                <ul className="ficha__lista">
                  {ficha.que_hacer[m.clave].map((t) => (
                    <Accion key={t} texto={t} />
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      {ficha.medida && (
        <section className="ficha__medida">
          <h2>Lo que viene</h2>
          <p>
            La Alcaldía tiene previsto: <strong>{textoMedida(ficha.medida, ficha.tipo_amenaza)}</strong>
          </p>
        </section>
      )}

      <footer className="ficha__pie">
        <div className="ficha__pie-texto">
          <span>Actualizada el {fechaLarga(ficha.actualizado)}</span>
          {ficha.texto && <InsigniaIA fuente={ficha.texto.fuente} />}
        </div>
        {enlace && (
          <div className="ficha__qr">
            <CodigoQR texto={enlace} tamano={84} etiqueta="Código QR de esta ficha" />
            <span>Ficha digital: escanea el código</span>
          </div>
        )}
      </footer>
    </article>
  );
}
