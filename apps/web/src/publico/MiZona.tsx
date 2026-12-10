// «¿Tu casa está en una zona de riesgo?»: arriba de la consulta pública. Se escribe la dirección o el barrio, se usa la
// ubicación del teléfono o se toca el mapa; el punto queda en el mapa y aquí se dice en qué zona cae y cómo recibir sus
// alertas. La dirección se ubica en el navegador y no se manda a ningún lado (Ley 1581).

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Boton, BotonEnlace, CampoTexto, ChipNivel, COLOR_NIVEL, ETIQUETA_AMENAZA, IconoAmenaza, IconoCandado, IconoHecha, numero, type Sugerencia } from "../ui";
import type { NivelRiesgo } from "@cauce/contrato";
import { useCauce } from "../estado/cauce";
import { useResumenPublico } from "../vistas/Publico";
import { centrosZonas } from "../mapa/geometrias";
import { EVENTO_PIN_CENTRO } from "../mapa/Mapa";
import { ponerLugar, ponerPestanaPublica, useLugarPublico } from "./estado";
import { enlaceWhatsapp, hayCanalWhatsapp } from "./canal";
import { buscarBarrio, leerDireccion, sinTildes, ubicarDireccion, zonasDelPunto, type BarrioPunto, type Esquinas, type Lugar, type ZonaDelPunto } from "./ubicar";

// Los dos archivos se bajan la primera vez que alguien busca, no al abrir la página.
let esquinas: Promise<Esquinas> | null = null;
let barrios: Promise<BarrioPunto[]> | null = null;
const base = import.meta.env.BASE_URL;
const cargarEsquinas = () =>
  (esquinas ??= fetch(`${base}esquinas.json`).then((r) => {
    if (!r.ok) throw new Error("esquinas");
    return r.json() as Promise<Esquinas>;
  }));
const cargarBarrios = () =>
  (barrios ??= fetch(`${base}barrios.geojson`)
    .then((r) => r.json() as Promise<{ features: { properties: { nombre: string }; geometry: { coordinates: [number, number] } }[] }>)
    .then((g) => g.features.map((f) => ({ nombre: f.properties.nombre, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))));

/** Lugares conocidos de OpenStreetMap (scripts/lugares-osm.mjs): [nombre, tipo, lon, lat]. Si el archivo no está, no hay. */
type LugarConocido = [string, string, number, number];
let lugares: Promise<LugarConocido[]> | null = null;
const cargarLugares = () =>
  (lugares ??= fetch(`${base}lugares.json`)
    .then((r) => (r.ok ? (r.json() as Promise<LugarConocido[]>) : []))
    .catch(() => []));
const TIPO_LUGAR: Record<string, string> = { comercio: "Centro comercial o mercado", salud: "Salud", estudio: "Universidad", parque: "Parque o estadio", transporte: "Transporte", lugar: "Lugar conocido" };

/** Puntaje de una sugerencia: empieza igual (mejor), una palabra empieza igual, o lo contiene. -1 si no sirve. */
function parecido(nombre: string, q: string): number {
  const n = sinTildes(nombre);
  if (n.startsWith(q)) return 0;
  if (n.split(/[\s-]+/).some((p) => p.startsWith(q))) return 1;
  return n.includes(q) ? 2 : -1;
}

const NO_ENCONTRADA = "No encontramos esa dirección. Escríbela como «Calle 72 # 41C-64», prueba con el nombre de tu barrio o toca el mapa donde vives.";

/** La nota de privacidad de toda la consulta pública, sin palabras técnicas: una línea gris con un candado. */
export function NotaPrivacidad({ className }: { className?: string }) {
  return (
    <p className={className ?? "nota-privacidad"}>
      <IconoCandado tamano={14} />
      No guardamos tu dirección: se busca en tu teléfono.
    </p>
  );
}

/**
 * Buscar «mi casa»: por dirección o barrio, o con la ubicación del teléfono. Lo usan la tarjeta del panel y la bienvenida;
 * `alEncontrar` corre cuando el punto ya quedó en el mapa.
 */
export function useBuscador(alEncontrar?: () => void) {
  const { datos, publico } = useCauce();
  const zonasGeo = datos?.zonas ?? publico?.zonas ?? null;
  const resumen = useResumenPublico();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [buscando, setBuscando] = useState<"" | "texto" | "gps">("");
  const campo = useRef<HTMLDivElement>(null);
  // Lo que se sugiere mientras se escribe. Se carga al primer tecleo, no antes.
  const [listaBarrios, setListaBarrios] = useState<BarrioPunto[]>([]);
  const [listaLugares, setListaLugares] = useState<LugarConocido[]>([]);
  const [elegido, setElegido] = useState("");
  const sugerencias = useMemo<(Sugerencia & { punto?: [number, number] })[]>(() => {
    const q = sinTildes(texto.trim()).replace(/^barrio\s+/, "");
    if (q.length < 2 || texto === elegido || leerDireccion(texto)) return [];
    const centros = zonasGeo ? centrosZonas(zonasGeo).features : [];
    const todas = [
      ...resumen.map((z) => {
        const c = centros.find((f) => f.properties.id_zona === z.id_zona)?.geometry.coordinates;
        return { id: `z-${z.id_zona}`, texto: z.nombre_zona, detalle: `Zona de riesgo · ${ETIQUETA_AMENAZA[z.tipo_amenaza]}`, punto: c ? ([c[0]!, c[1]!] as [number, number]) : undefined, p: parecido(z.nombre_zona, q) };
      }),
      ...listaBarrios.map((b) => ({ id: `b-${b.nombre}`, texto: b.nombre, detalle: "Barrio", p: parecido(b.nombre, q) })),
      ...listaLugares.map(([nombre, tipo, lon, lat]) => ({ id: `l-${nombre}-${lon}`, texto: nombre, detalle: TIPO_LUGAR[tipo] ?? "Lugar conocido", punto: [lon, lat] as [number, number], p: parecido(nombre, q) })),
    ];
    return todas
      .filter((s) => s.p >= 0)
      .sort((a, b) => a.p - b.p || a.texto.length - b.texto.length)
      // Un mismo nombre una sola vez (el Malecón, por ejemplo, está mapeado en varios puntos).
      .filter((s, i, todas) => todas.findIndex((o) => sinTildes(o.texto) === sinTildes(s.texto)) === i)
      .slice(0, 6)
      .map(({ p: _p, ...s }) => s);
  }, [texto, elegido, resumen, zonasGeo, listaBarrios, listaLugares]);

  async function elegir(s: Sugerencia & { punto?: [number, number] }) {
    setTexto(s.texto);
    setElegido(s.texto);
    setError("");
    // Un barrio se ubica igual que si se buscara (los de una zona van a su zona); una zona o un lugar, en su punto.
    const encontrado = s.punto ? { lon: s.punto[0], lat: s.punto[1], descripcion: s.detalle === "Barrio" ? `barrio ${s.texto}` : s.texto, exacto: false } : await ubicar(s.texto);
    if (!encontrado) return setError(NO_ENCONTRADA);
    ponerLugar({ ...encontrado, volar: true });
    alEncontrar?.();
  }

  const enfocarCampo = () => campo.current?.querySelector("input")?.focus();

  async function buscar(e: FormEvent) {
    e.preventDefault();
    const q = texto.trim();
    if (!q) {
      setError("Escribe tu dirección o el nombre de tu barrio.");
      enfocarCampo();
      return;
    }
    setError("");
    setBuscando("texto");
    try {
      const encontrado = await ubicar(q);
      if (encontrado) {
        ponerLugar({ ...encontrado, volar: true });
        alEncontrar?.();
      }
      else {
        setError(NO_ENCONTRADA);
        enfocarCampo();
      }
    } catch {
      setError("No pudimos cargar el mapa de calles. Revisa la conexión e inténtalo de nuevo, o toca el mapa donde vives.");
    } finally {
      setBuscando("");
    }
  }

  /** Dirección; si no tiene esa forma, un barrio de las zonas (los del sample) y luego uno de los 181 del POT. */
  async function ubicar(q: string): Promise<Lugar | null> {
    const d = leerDireccion(q);
    if (d) return ubicarDireccion(d, await cargarEsquinas());
    const nq = sinTildes(q).replace(/^barrio\s+/, "");
    const deZona = resumen.find((z) => z.barrios.some((b) => sinTildes(b) === nq || (nq.length >= 4 && sinTildes(b).startsWith(nq))));
    if (deZona && zonasGeo) {
      const centro = centrosZonas(zonasGeo).features.find((f) => f.properties.id_zona === deZona.id_zona);
      const nombre = deZona.barrios.find((b) => sinTildes(b).startsWith(nq)) ?? q;
      if (centro) return { lon: centro.geometry.coordinates[0]!, lat: centro.geometry.coordinates[1]!, descripcion: `barrio ${nombre}`, exacto: false };
    }
    const b = buscarBarrio(q, await cargarBarrios());
    return b ? { lon: b.lon, lat: b.lat, descripcion: `barrio ${b.nombre}`, exacto: false } : null;
  }

  function miUbicacion() {
    if (!("geolocation" in navigator)) return setError("Este navegador no comparte la ubicación. Escribe tu dirección o toca el mapa.");
    setError("");
    setBuscando("gps");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBuscando("");
        ponerLugar({ lon: p.coords.longitude, lat: p.coords.latitude, descripcion: "tu ubicación", exacto: p.coords.accuracy < 60, volar: true });
        alEncontrar?.();
      },
      () => {
        setBuscando("");
        setError("No pudimos leer tu ubicación (quizá falta el permiso). Escribe tu dirección o toca el mapa donde vives.");
      },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  }

  const cambiar = (v: string) => {
    setTexto(v);
    if (error) setError("");
    if (!listaBarrios.length) cargarBarrios().then(setListaBarrios, () => {});
    if (!listaLugares.length) cargarLugares().then(setListaLugares);
  };
  return { texto, cambiar, error, buscando, campo, buscar, miUbicacion, sugerencias, elegir };
}

export function MiZona() {
  const { datos, publico } = useCauce();
  const zonasGeo = datos?.zonas ?? publico?.zonas ?? null;
  const lugar = useLugarPublico();
  const { texto, cambiar, error, buscando, campo, buscar, miUbicacion, sugerencias, elegir } = useBuscador();

  return (
    <section className="mi-zona" aria-label="¿Tu casa está en una zona de riesgo?">
      <h3 className="mi-zona__titulo">¿Tu casa está en una zona de riesgo?</h3>
      <form className="mi-zona__buscar" onSubmit={buscar} noValidate>
        <div ref={campo} className="mi-zona__campo">
          <CampoTexto
            etiqueta="Tu dirección o tu barrio"
            valor={texto}
            onCambio={cambiar}
            placeholder="Calle 72 # 41C-64, tu barrio o un lugar"
            autoComplete="street-address"
            obligatorio
            error={error}
            ayuda="O toca el mapa donde vives."
            sugerencias={sugerencias}
            onElegir={elegir}
          />
        </div>
        <div className="mi-zona__acciones">
          <Boton type="submit" variante="primario" tamano="s" disabled={!!buscando}>
            {buscando === "texto" ? "Buscando…" : "Buscar"}
          </Boton>
          <Boton tamano="s" onClick={miUbicacion} disabled={!!buscando}>
            {buscando === "gps" ? "Ubicando…" : "Usar mi ubicación"}
          </Boton>
          <Boton tamano="s" variante="fantasma" className="mi-zona__marcar" onClick={() => dispatchEvent(new Event(EVENTO_PIN_CENTRO))}>
            Marcar en el mapa
          </Boton>
        </div>
      </form>
      <NotaPrivacidad />
      {lugar && zonasGeo && <Resultado lugar={lugar} zonas={zonasDelPunto(zonasGeo, lugar.lon, lugar.lat)} />}
    </section>
  );
}

const TEXTO_RELACION: Record<ZonaDelPunto["relacion"], string> = {
  alta: "Está en el área de amenaza alta de",
  media: "Está en el área de amenaza media de",
  cerca: "Está cerca de",
};
/** El nivel va en el chip (punto de color sobre fondo neutro) y en el borde, no en el texto: el carmesí del nivel crítico
 * casi no se lee sobre el fondo oscuro. */
export const NIVEL_RELACION: Record<ZonaDelPunto["relacion"], NivelRiesgo> = { alta: "critico", media: "alto", cerca: "medio" };
export const CHIP_RELACION: Record<ZonaDelPunto["relacion"], string> = { alta: "Amenaza alta", media: "Amenaza media", cerca: "Cerca de la zona" };

/** «Qué hacer si vives aquí»: la pestaña de zonas con esa zona abierta (y el mapa encuadrado en ella). */
export function useVerQueHacer() {
  const { filtros, setFiltros } = useCauce();
  return (id_zona: string) => {
    setFiltros({ ...filtros, id_zona });
    ponerPestanaPublica("zonas");
  };
}

/** Las zonas que tocan el punto de «mi casa», de la más seria a la menos. */
export function useZonasDelLugar(lugar: Lugar | null): ZonaDelPunto[] {
  const { datos, publico } = useCauce();
  const zonasGeo = datos?.zonas ?? publico?.zonas ?? null;
  return useMemo(() => (lugar && zonasGeo ? zonasDelPunto(zonasGeo, lugar.lon, lugar.lat) : []), [lugar, zonasGeo]);
}

function Resultado({ lugar, zonas }: { lugar: Lugar; zonas: ZonaDelPunto[] }) {
  const { filtros } = useCauce();
  const verQueHacer = useVerQueHacer();
  const resumen = useResumenPublico();
  const alerta = useMemo(() => new Set(resumen.filter((z) => z.alerta_activa).map((z) => z.id_zona)), [resumen]);
  const principal = zonas[0] ?? null;
  // Al llegar a un punto nuevo, el panel baja hasta la respuesta: en el celular quedaba debajo del formulario.
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    caja.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [lugar]);

  return (
    // Una tarjeta limpia: el veredicto con su ícono, los botones a todo el ancho y, al final, el punto y la nota.
    <div ref={caja} className="mi-zona__resultado ui-aparecer" role="status">
      {zonas.length === 0 ? (
        <p className="mi-zona__veredicto">
          <span className="mi-zona__bien" aria-hidden>
            <IconoHecha tamano={22} />
          </span>
          <span>
            <strong>Este punto no está en ninguna zona de amenaza mapeada.</strong>
            <span className="publico__sub mi-zona__detalle">Igual puedes recibir las alertas de la ciudad.</span>
          </span>
        </p>
      ) : (
        zonas.map((z) => (
          <p key={z.id_zona} className="mi-zona__veredicto">
            <IconoAmenaza tipo={z.tipo_amenaza} tamano={28} />
            <span>
              <strong>
                {TEXTO_RELACION[z.relacion]} {z.nombre_zona}
                {z.relacion === "cerca" && ` (a ${numero(z.distancia)} m)`}
              </strong>
              <span className="mi-zona__detalle">
                <ChipNivel nivel={NIVEL_RELACION[z.relacion]}>{CHIP_RELACION[z.relacion]}</ChipNivel>
                <span className="publico__sub">
                  {ETIQUETA_AMENAZA[z.tipo_amenaza]}
                  {alerta.has(z.id_zona) && " · hay alerta por lluvia ahora"}
                </span>
              </span>
            </span>
          </p>
        ))
      )}
      <div className="mi-zona__botones">
        {hayCanalWhatsapp && (
          <BotonEnlace variante="primario" bloque href={enlaceWhatsapp(principal)} target="_blank" rel="noopener noreferrer">
            Recibir alertas por WhatsApp
          </BotonEnlace>
        )}
        {principal && filtros.id_zona !== principal.id_zona && (
          <Boton bloque onClick={() => verQueHacer(principal.id_zona)}>
            Qué hacer si vives aquí
          </Boton>
        )}
      </div>
      <p className="publico__sub">
        {lugar.descripcion}
        {!lugar.exacto && " (aproximado)"} ·{" "}
        <button type="button" className="mi-zona__quitar" onClick={() => ponerLugar(null)}>
          Quitar
        </button>
        {hayCanalWhatsapp && <> · WhatsApp abre con el mensaje listo; para salir de las alertas, escribe «salir».</>}
      </p>
    </div>
  );
}
