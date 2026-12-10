import { useEffect, useMemo, useRef, useState } from "react";
import { NIVELES } from "@cauce/contrato";
import { Boton, BotonSubir, ChipNivel, descargarArchivo, Esqueleto, Cifra, COLOR_NIVEL, ETIQUETA_AMENAZA, ETIQUETA_NIVEL, IconoAmenaza, IconoDiscapacidad, IconoMayores, IconoMenores, IconoPersonas, numero, Punto, Selector, Tarjeta, unDecimal } from "../ui";
import { useCauce } from "../estado/cauce";
import { Filtros } from "./Filtros";
import { resultadosCsv } from "../api/resultados";

const PAGINA = 50;

// Solo totales agregados: dónde viven menores, adultos mayores o personas con discapacidad no se muestra en ninguna
// parte (ni por zona, ni por barrio, ni por inmueble), tampoco a funcionarios. Con filtros, o si el nivel tiene muy pocos
// inmuebles, el servidor no los da (vienen en null) y aquí se ve «—».
export function Indicadores() {
  const { indicadores } = useCauce();
  if (!indicadores) return null;
  const c = indicadores.critico;
  const vulnerable = (n: number | null) => (n === null ? "—" : numero(n));
  const ocultos = c.menores_5 === null;
  return (
    <div className="indicadores">
      <div className="indicadores__niveles">
        {[...NIVELES].reverse().map((n) => (
          <div key={n} className="indicadores__nivel">
            <span className="indicadores__titulo">
              <Punto color={COLOR_NIVEL[n]} /> {ETIQUETA_NIVEL[n]}
            </span>
            <strong>{numero(indicadores[n].inmuebles)}</strong>
            <span className="indicadores__sub">{numero(indicadores[n].personas)} pers.</span>
          </div>
        ))}
      </div>
      <Tarjeta className="indicadores__criticos">
        <span className="indicadores__titulo">En riesgo crítico</span>
        <div className="indicadores__fila">
          <Cifra compacta icono={<IconoPersonas />} valor={numero(c.personas)} etiqueta="personas" color={COLOR_NIVEL.critico} />
          <Cifra compacta icono={<IconoMenores />} valor={vulnerable(c.menores_5)} etiqueta="menores de 5" />
          <Cifra compacta icono={<IconoMayores />} valor={vulnerable(c.adultos_mayores)} etiqueta="adultos mayores" />
          <Cifra compacta icono={<IconoDiscapacidad />} valor={vulnerable(c.personas_discapacidad)} etiqueta="con discapacidad" />
        </div>
        {ocultos && <p className="indicadores__nota">Menores, adultos mayores y personas con discapacidad solo se cuentan para toda la ciudad, sin filtros.</p>}
      </Tarjeta>
    </div>
  );
}

// Sin orden por personas: cuántas viven en cada inmueble no sale de la API.
type Orden = "urgente" | "menos_urgente" | "barrio" | "barrio_desc";

const OPCIONES_ORDEN: { valor: Orden; etiqueta: string }[] = [
  { valor: "urgente", etiqueta: "Más urgente primero" },
  { valor: "menos_urgente", etiqueta: "Menos urgente primero" },
  { valor: "barrio", etiqueta: "Barrio (A–Z)" },
  { valor: "barrio_desc", etiqueta: "Barrio (Z–A)" },
];

export function Prioridad() {
  const { resultados, visibles, inmueblePorId, seleccion, seleccionar, filtros } = useCauce();
  const [mostrar, setMostrar] = useState(PAGINA);
  const [orden, setOrden] = useState<Orden>("urgente");
  const lista = useMemo(() => {
    const filtrada = resultados.filter((r) => visibles.has(r.id_inmueble));
    const inm = (r: (typeof filtrada)[number]) => inmueblePorId.get(r.id_inmueble)!;
    // Los empates se resuelven por la posición de prioridad (el sort es estable y parte de ese orden).
    const porPosicion = [...filtrada].sort((a, b) => a.posicion - b.posicion);
    switch (orden) {
      case "menos_urgente":
        return porPosicion.reverse();
      case "barrio":
        return porPosicion.sort((a, b) => inm(a).barrio.localeCompare(inm(b).barrio, "es"));
      case "barrio_desc":
        return porPosicion.sort((a, b) => inm(b).barrio.localeCompare(inm(a).barrio, "es"));
      default:
        return porPosicion;
    }
  }, [resultados, visibles, inmueblePorId, orden]);
  useEffect(() => setMostrar(PAGINA), [filtros, orden]);

  // Scroll infinito: solo cuando la persona llega al borde inferior de la lista se muestran los esqueletos y,
  // tras una breve pausa (feedback de que está cargando), se suman otros 50. Si sale del borde antes, se cancela.
  const final = useRef<HTMLDivElement>(null);
  const hayMas = lista.length > mostrar;
  useEffect(() => {
    const el = final.current;
    if (!el || !hayMas) return;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver((e) => {
      clearTimeout(espera);
      if (e[0]?.isIntersecting) espera = setTimeout(() => setMostrar((m) => m + PAGINA), 150);
    });
    io.observe(el);
    return () => {
      clearTimeout(espera);
      io.disconnect();
    };
  }, [hayMas, mostrar]);

  return (
    <div className="prioridad ui-aparecer">
      <Filtros />
      <Indicadores />
      <div className="lista__orden">
        <Selector etiqueta="Ordenar por" valor={orden} opciones={OPCIONES_ORDEN} onCambio={(v) => setOrden(v as Orden)} todas={null} />
      </div>
      <div className="lista" role="list" aria-label="Inmuebles ordenados">        <div className="lista__cabecera">
          <span>{numero(lista.length)} inmuebles{orden === "urgente" ? ", del más urgente al menos urgente" : ""}</span>
          {/* Entregable 2: todos los inmuebles (no solo los filtrados) con los pesos que se están usando. */}
          <Boton
            variante="fantasma"
            tamano="s"
            title={`Resultados: los ${numero(resultados.length)} inmuebles con puntaje, nivel y posición`}
            aria-label="Descargar resultados en CSV"
            onClick={() => descargarArchivo(resultadosCsv(resultados), "resultados.csv")}
            data-guia="descargar-resultados"
          >
            Descargar CSV
          </Boton>
        </div>
        {lista.slice(0, mostrar).map((r) => {
          const inm = inmueblePorId.get(r.id_inmueble)!;
          return (
            <button key={r.id_inmueble} role="listitem" className="lista__fila" aria-current={seleccion === r.id_inmueble} onClick={() => seleccionar(r.id_inmueble)}>
              <span className="lista__posicion">{r.posicion}</span>
              <span className="lista__cuerpo">
                <span className="lista__titulo">
                  {inm.barrio} · <span className="lista__id">{inm.id_inmueble}</span>
                </span>
                <span className="lista__detalle">
                  <IconoAmenaza tipo={inm.tipo_amenaza} tamano={13} /> {ETIQUETA_AMENAZA[inm.tipo_amenaza]} {inm.nivel_amenaza}
                </span>
              </span>
              <span className="lista__puntaje">{unDecimal(r.puntaje)}</span>
              <ChipNivel nivel={r.nivel} />
            </button>
          );
        })}
        {hayMas && (
          <div ref={final} className="lista__mas" aria-hidden>
            <Esqueleto alto={48} />
            <Esqueleto alto={48} />
          </div>
        )}
        {!hayMas && lista.length > PAGINA && <p className="lista__fin">Fin de la lista · {numero(lista.length)} inmuebles</p>}
        {lista.length === 0 && <p className="vacio">Ningún inmueble cumple los filtros.</p>}
      </div>
      <BotonSubir />
    </div>
  );
}
