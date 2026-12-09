import { useState } from "react";
import { Boton, COLOR_AMENAZA, COLOR_NIVEL, ETIQUETA_NIVEL, Esqueleto, Leyenda, numero, Segmentado } from "./ui";
import { useCauce, type Rol } from "./estado/cauce";
import { MODO } from "./api/cliente";
import { Mapa } from "./mapa/Mapa";
import { Prioridad } from "./vistas/Prioridad";
import { Detalle } from "./vistas/Detalle";
import { Datos } from "./vistas/Datos";
import { Publico } from "./vistas/Publico";
import "./vistas/app.css";

type Pestana = "prioridad" | "datos";

function Cargando() {
  return (
    <div className="panel__contenido" aria-busy>
      <Esqueleto alto={34} />
      <Esqueleto alto={34} />
      <Esqueleto alto={84} style={{ marginTop: 12 }} />
      {Array.from({ length: 8 }, (_, i) => (
        <Esqueleto key={i} alto={44} />
      ))}
    </div>
  );
}

export function App() {
  const c = useCauce();
  const [pestana, setPestana] = useState<Pestana>("prioridad");
  const publico = c.rol === "publico";

  return (
    <div className="app">
      <header className="barra">
        <div className="barra__marca">
          <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="8" fill="var(--tinta)" />
            <path d="M6 20c4 0 4-6 8-6s4 6 8 6 4-4 4-4" fill="none" stroke="var(--sobre-tinta)" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <div>
            <strong>Cauce</strong>
            <span className="barra__sub">Plan de prevención del riesgo por zona</span>
          </div>
        </div>
        {c.datos && (
          <span className="barra__carga">
            {c.datos.carga.id_carga} · {numero(c.datos.carga.inmuebles)} inmuebles{MODO === "mock" ? " · datos de ejemplo" : ""}
          </span>
        )}
        <div className="barra__acciones">
          <Segmentado<Rol>
            etiqueta="Rol"
            valor={c.rol}
            onCambio={(r) => {
              c.setRol(r);
              c.seleccionar(null);
            }}
            opciones={[
              { valor: "planeacion", etiqueta: "Planeación" },
              { valor: "publico", etiqueta: "Consulta pública" },
            ]}
          />
          <Boton variante="fantasma" tamano="s" onClick={() => c.setTema(c.tema === "oscuro" ? "claro" : "oscuro")} aria-label="Cambiar tema">
            {c.tema === "oscuro" ? "☀" : "☾"}
          </Boton>
        </div>
      </header>

      <main className="cuerpo">
        <section className="panel" aria-label="Panel">
          {!publico && (
            <div className="panel__pestanas">
              <Segmentado<Pestana>
                lleno
                etiqueta="Sección"
                valor={pestana}
                onCambio={setPestana}
                opciones={[
                  { valor: "prioridad", etiqueta: "Prioridad" },
                  { valor: "datos", etiqueta: "Calidad de datos" },
                ]}
              />
            </div>
          )}
          {c.error ? (
            <p className="vacio">No se pudieron cargar los datos: {c.error}</p>
          ) : !c.datos ? (
            <Cargando />
          ) : (
            <div className="panel__contenido" key={publico ? "publico" : pestana}>
              {publico ? <Publico /> : pestana === "prioridad" ? <Prioridad /> : <Datos />}
            </div>
          )}
        </section>

        <section className="mapa" aria-label="Mapa">
          {c.datos ? (
            <Mapa
              zonas={c.datos.zonas}
              inmuebles={c.datos.inmuebles}
              resultadoPorId={c.resultadoPorId}
              visibles={c.visibles}
              seleccion={c.seleccion}
              onSeleccion={c.seleccionar}
              tema={c.tema}
              encuadre={c.filtros.id_zona || null}
              soloZonas={publico}
            />
          ) : (
            <Esqueleto ancho="100%" alto="100%" style={{ borderRadius: 0 }} />
          )}
          <div className="mapa__leyendas">
            {!publico && <Leyenda titulo="Riesgo" filas={(["critico", "alto", "medio", "bajo"] as const).map((n) => ({ color: COLOR_NIVEL[n], etiqueta: ETIQUETA_NIVEL[n] }))} />}
            <Leyenda
              titulo="Amenaza"
              filas={[
                { color: COLOR_AMENAZA.inundacion, etiqueta: "Inundación", forma: "area" },
                { color: COLOR_AMENAZA.deslizamiento, etiqueta: "Deslizamiento", forma: "area" },
                { color: COLOR_AMENAZA.incendio_forestal, etiqueta: "Incendio", forma: "area" },
                { color: COLOR_AMENAZA.inundacion, etiqueta: "Cauce", forma: "linea" },
              ]}
            />
          </div>
          {!publico && <Detalle />}
        </section>
      </main>
    </div>
  );
}
