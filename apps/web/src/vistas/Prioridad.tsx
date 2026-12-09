import { useEffect, useMemo, useRef, useState } from "react";
import { NIVELES } from "@cauce/contrato";
import { Boton, ChipNivel, descargarArchivo, Esqueleto, Cifra, COLOR_NIVEL, ETIQUETA_AMENAZA, ETIQUETA_NIVEL, IconoAmenaza, numero, Punto, Tarjeta, unDecimal } from "../ui";
import { useCauce } from "../estado/cauce";
import { Filtros } from "./Filtros";
import { resultadosCsv } from "../api/resultados";

const PAGINA = 50;

export function Indicadores() {
  const { indicadores } = useCauce();
  if (!indicadores) return null;
  const c = indicadores.critico;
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
          <Cifra compacta valor={numero(c.personas)} etiqueta="personas" color={COLOR_NIVEL.critico} />
          <Cifra compacta valor={numero(c.menores_5)} etiqueta="menores de 5" />
          <Cifra compacta valor={numero(c.adultos_mayores)} etiqueta="adultos mayores" />
          <Cifra compacta valor={numero(c.personas_discapacidad)} etiqueta="con discapacidad" />
        </div>
      </Tarjeta>
    </div>
  );
}

export function Prioridad() {
  const { resultados, visibles, inmueblePorId, seleccion, seleccionar, filtros } = useCauce();
  const [mostrar, setMostrar] = useState(PAGINA);
  const lista = useMemo(() => resultados.filter((r) => visibles.has(r.id_inmueble)), [resultados, visibles]);
  useEffect(() => setMostrar(PAGINA), [filtros]);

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
      <div className="lista" role="list" aria-label="Inmuebles en orden de prioridad">
        <div className="lista__cabecera">
          <span>{numero(lista.length)} inmuebles, del más urgente al menos urgente</span>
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
        {lista.length === 0 && <p className="vacio">Ningún inmueble cumple los filtros.</p>}
      </div>
    </div>
  );
}
