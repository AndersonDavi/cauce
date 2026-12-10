import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  Boton,
  BotonRiel,
  COLOR_AMENAZA,
  COLOR_NIVEL,
  ETIQUETA_NIVEL,
  Esqueleto,
  IconoAmenaza,
  IconoAvisos,
  IconoCargar,
  IconoLuna,
  IconoMapa,
  IconoPublico,
  IconoSalir,
  IconoVisitas,
  IconoGestores,
  IconoSistema,
  IconoSol,
  Leyenda,
  MenuOpciones,
  IconoFiltro,
  IconoPanel,
  IconoAjustes,
  IconoGuia,
  Marca,
  MenuUsuario,
  fechaHora,
  numero,
  RielNavegacion,
  Segmentado, BotonEnlace, IconoRuta, useCelular, Calendario, TiradorAncho } from "./ui";
import { useCauce } from "./estado/cauce";
import { useRuta, type Ruta } from "./estado/ruta";
import { MODO } from "./api/cliente";
import { GUIAS } from "./guias";
import { mostrarGuia, repetirGuia } from "./ui";
import { ALTURAS, CAPAS_POR_DEFECTO, Mapa, TODAS_LAS_CAPAS, type CapasMapa, type ModoMapa } from "./mapa/Mapa";
import { enlaceRuta, MAXIMO_PARADAS, tituloRuta, useAgendaMapa } from "./mapa/agenda";
import { hoyLocal } from "./api/visitas";
import { Prioridad } from "./vistas/Prioridad";
import { Detalle } from "./vistas/Detalle";
import { Perfil } from "./vistas/Perfil";
import { Asistente } from "./vistas/Asistente";
import { Datos } from "./vistas/Datos";
import { Publico, useResumenPublico } from "./vistas/Publico";
import { ponerLugar, ponerPestanaPublica, useLugarPublico, usePestanaPublica, type PestanaPublica } from "./publico/estado";

/** Vista pública: un toque o un arrastre en el mapa, o su botón de ubicación, ponen ahí el punto de «mi casa» y el panel
 * pasa a «Mi casa», donde está la respuesta. */
const marcarLugar = (lon: number, lat: number, origen: "mapa" | "gps") => {
  ponerLugar({ lon, lat, descripcion: origen === "gps" ? "tu ubicación" : "marcado en el mapa", exacto: true });
  ponerPestanaPublica("casa");
};
import { TRAMOS_ZONA, tramoZona } from "./api/publico";
import { Plan } from "./vistas/Plan";
import { Login } from "./vistas/Login";
import { SistemaDiseno } from "./vistas/SistemaDiseno";
import { Cargas } from "./vistas/Cargas";
import { FichaPublica } from "./ficha/FichaPublica";
import { useCodigoFicha } from "./ficha/estado";
import { Avisos } from "./vistas/Avisos";
import { Visitas } from "./vistas/Visitas";
import { Gestores } from "./vistas/Gestores";
import { tokenDeInvitacion } from "./api/gestores";
import "./vistas/app.css";

type Pestana = "prioridad" | "plan" | "datos";

/** Ancho del panel en escritorio: el inicial (al que vuelve con doble clic en el tirador) y el mínimo. */
const ANCHO_PANEL = 440;
const ANCHO_PANEL_MIN = 320;

const ROL: Record<string, string> = { planeacion: "Planeación", campo: "Funcionario de campo", admin_datos: "Administrador de datos", superadmin: "Superadministrador" };

const TITULO: Record<Ruta, string> = {
  territorio: "Territorio",
  publico: "Consulta pública",
  cargas: "Cargar datos",
  avisos: "Avisos",
  visitas: "Visitas de campo",
  gestores: "Gestores",
  sistema: "Design system",
  perfil: "Mi perfil",
};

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

/** Mapa + panel lateral. En la vista pública solo hay agregados por zona. */
function Territorio({ publico }: { publico: boolean }) {
  const c = useCauce();
  const [pestana, setPestana] = useState<Pestana>("prioridad");
  // El asistente puede abrir una pestaña del panel (p. ej. "Ver el plan").
  useEffect(() => {
    const abrir = (e: Event) => {
      const p = (e as CustomEvent<string>).detail;
      if (p === "prioridad" || p === "plan" || p === "datos") {
        setPestana(p);
        setAbierto(true);
      }
    };
    addEventListener("cauce:pestana", abrir);
    return () => removeEventListener("cauce:pestana", abrir);
  }, []);
  const [modo, setModo] = useState<ModoMapa>(() => (localStorage.getItem("cauce.modoMapa") as ModoMapa | null) ?? "plano");
  // El panel recuerda si se plegó. La primera vez, al funcionario de campo en el celular se le abre plegado: en terreno
  // lo que usa es el mapa (su ruta), y con la lista abierta el mapa queda muy bajo.
  const [abierto, setAbierto] = useState(() => {
    const guardado = localStorage.getItem("cauce.panel");
    if (guardado) return guardado !== "cerrado";
    return !(c.sesion?.rol === "campo" && matchMedia("(max-width: 900px)").matches);
  });
  const [animar, setAnimar] = useState(() => localStorage.getItem("cauce.animar") !== "no");
  // Capas visibles: al entrar, todo menos relieve y edificios; lo que se cambie se recuerda entre visitas.
  const [capas, setCapasEstado] = useState<CapasMapa>(() => {
    try {
      return { ...CAPAS_POR_DEFECTO, ...(JSON.parse(localStorage.getItem("cauce.capas") ?? "{}") as Partial<CapasMapa>) };
    } catch {
      return CAPAS_POR_DEFECTO;
    }
  });
  const setCapas = (c: CapasMapa) => {
    localStorage.setItem("cauce.capas", JSON.stringify(c));
    setCapasEstado(c);
  };
  const conPlan = !publico && c.vistaMapa === "despues";
  // Agenda de visitas en el mapa: el funcionario de campo, la suya; planeación y superadministrador, la de todos.
  const rol = c.sesion?.rol;
  const conAgenda = !publico && (rol === "campo" || rol === "planeacion" || rol === "superadmin");
  const puesto = useCallback((id: string) => c.resultadoPorId.get(id)?.posicion ?? Infinity, [c.resultadoPorId]);
  // Día de la ruta que se ve en el mapa; sin elegir, el primero con visitas (hoy, o el próximo si hoy no hay).
  const [diaRuta, setDiaRuta] = useState<string | null>(null);
  const celular = useCelular();
  // En el celular la ruta se abre en un globo desde su botón.
  const [verRuta, setVerRuta] = useState(false);
  const agendaMapa = useAgendaMapa(conAgenda, rol === "campo" ? (c.perfil?.nombre ?? c.sesion?.usuario ?? null) : null, c.inmueblePorId, puesto, diaRuta);
  const posDia = agendaMapa.dia ? agendaMapa.dias.indexOf(agendaMapa.dia) : -1;
  const [calendarioRuta, setCalendarioRuta] = useState(false);
  // «Solo mi agenda»: el mapa se acerca a las visitas agendadas y atenúa los demás inmuebles (como una intervención del
  // plan abierta). Sin visitas agendadas no hay nada que mostrar y vuelve a todo.
  const [soloAgenda, setSoloAgenda] = useState(false);
  // «Solo mi agenda» enfoca la ruta del día elegido: al cambiar de día, la cámara va a esas visitas.
  const idsAgenda = useMemo(() => new Set(agendaMapa.ruta.map((p) => p.id_inmueble)), [agendaMapa.ruta]);
  const verSoloAgenda = soloAgenda && conAgenda && idsAgenda.size > 0;
  const nombreSoloAgenda = rol === "campo" ? "Solo mi agenda" : "Solo la agenda";
  const { localidad, barrio, id_zona } = c.filtros;
  // Con una intervención del plan abierta, el contorno marca su zona: los puntos se leen dentro de ella.
  const zonaIntervencion = publico ? "" : (c.intervencion?.id_zona ?? "");
  const seleccionZona = useMemo(
    () => (zonaIntervencion ? { localidad: "", barrio: "", id_zona: zonaIntervencion } : { localidad, barrio, id_zona }),
    [localidad, barrio, id_zona, zonaIntervencion],
  );
  // Consulta pública: cada zona en el color de su riesgo agregado (en vez del mapa de calor por inmueble).
  const resumenPublico = useResumenPublico();
  const lugarPublico = useLugarPublico();
  const pestanaPublica = usePestanaPublica();
  // Cambiar de pestaña desde fuera del panel (la bienvenida: «Ver las zonas de riesgo») abre el panel si estaba plegado;
  // si no, solo cambiaba la pestaña escondida y quedaba el mapa solo. Al entrar no se toca lo que el panel recuerda.
  const primeraPestana = useRef(true);
  useEffect(() => {
    if (primeraPestana.current) {
      primeraPestana.current = false;
      return;
    }
    if (publico) setAbierto(true);
  }, [pestanaPublica, publico]);
  const riesgoZona = useMemo(() => Object.fromEntries(resumenPublico.map((z) => [z.id_zona, COLOR_NIVEL[tramoZona(z).nivel]])), [resumenPublico]);

  const cambiarModo = (m: ModoMapa) => {
    localStorage.setItem("cauce.modoMapa", m);
    setModo(m);
  };
  const plegar = (a: boolean) => {
    localStorage.setItem("cauce.panel", a ? "abierto" : "cerrado");
    setAbierto(a);
  };
  // Ancho del panel en escritorio: se ajusta con el tirador de su borde y se recuerda entre visitas.
  const [anchoPanel, setAnchoPanel] = useState(() => Number(localStorage.getItem("cauce.anchoPanel")) || ANCHO_PANEL);
  const cambiarAnchoPanel = (ancho: number) => {
    localStorage.setItem("cauce.anchoPanel", String(ancho));
    setAnchoPanel(ancho);
  };

  // Ruta del día: en escritorio, tarjeta en el pie del mapa; en el celular, un botón redondo bajo el de info que la
  // abre en un globo (la tarjeta fija le quitaba medio mapa y empujaba los controles).
  // Capas: en escritorio va con los controles; en el celular, en la columna derecha bajo la ruta (abajo no cabía y su
  // menú se salía de la pantalla).
  // Abre el panel plegado (filtros y lista; zonas en la consulta pública).
  const botonPanel = !abierto && (
    <Boton variante="secundario" tamano="s" className="mapa__abrir-panel" onClick={() => plegar(true)} title={publico ? "Zonas" : "Filtros y lista"}>
      {publico ? <IconoPanel /> : <IconoFiltro />} <span className="mapa__texto-control">{publico ? "Zonas" : "Filtros y lista"}</span>
    </Boton>
  );
  const menuCapas = (
    <MenuOpciones
      etiqueta={<span className="mapa__texto-control">Capas</span>}
      // Una tuerca: se entiende como «ajustes del mapa» sin leer; la montaña se confundía con el relieve.
      icono={<IconoAjustes tamano={18} />}
      titulo="Qué se ve en el mapa"
      opciones={[
        { id: "relieve", etiqueta: "Relieve (altura del terreno)", activa: capas.relieve },
        { id: "edificios", etiqueta: "Edificios", activa: capas.edificios },
        ...(!publico ? [{ id: "calor", etiqueta: "Mapa de calor del riesgo", activa: capas.calor }] : []),
        { id: "zonas", etiqueta: "Zonas de amenaza", activa: capas.zonas },
        { id: "cauces", etiqueta: "Cauces", activa: capas.cauces },
        { id: "nombres", etiqueta: "Nombres de las zonas", activa: capas.nombres },
        { id: "barrios", etiqueta: "Nombres de los barrios", activa: capas.barrios },
        { id: "calles", etiqueta: "Nombres de las calles", activa: capas.calles },
        { id: "leyendas", etiqueta: "Leyendas del mapa", activa: capas.leyendas },
        ...(conAgenda ? [{ id: "agenda", etiqueta: "Visitas agendadas y ruta del día", activa: capas.agenda }] : []),
      ]}
      onCambio={(id, activa) => setCapas({ ...capas, [id]: activa })}
      atajos={[
        ...(!publico
          ? [{ etiqueta: "Solo inmuebles", onClick: () => setCapas({ zonas: false, calor: false, cauces: false, nombres: false, relieve: false, edificios: false, calles: false, barrios: false, leyendas: capas.leyendas, agenda: capas.agenda }) }]
          : []),
        ...(conAgenda && idsAgenda.size > 0 ? [{ etiqueta: nombreSoloAgenda, onClick: () => { setCapas({ ...capas, agenda: true }); setSoloAgenda(true); } }] : []),
        { etiqueta: "Mostrar todo", onClick: () => { setCapas(TODAS_LAS_CAPAS); setSoloAgenda(false); } },
      ]}
    />
  );
  const hayRuta = conAgenda && capas.agenda && agendaMapa.ruta.length > 0;
  const tarjetaRuta = hayRuta ? (
  <div className="mapa__ruta" role="region" aria-label="Ruta del día">
                {/* El título abre un calendario con los días que tienen visitas; se elige uno y la ruta pasa a ese día. */}
                <button type="button" className="mapa__ruta-cabeza" aria-expanded={calendarioRuta} onClick={() => setCalendarioRuta(!calendarioRuta)}>
                  <span className="mapa__ruta-titulo">
                    {tituloRuta(agendaMapa.dia!)} · {agendaMapa.ruta.length} visita{agendaMapa.ruta.length === 1 ? "" : "s"}
                    {agendaMapa.ruta.some((p) => p.atrasada) && <span className="mapa__ruta-nota"> · incluye atrasadas</span>}
                  </span>
                  <span className="mapa__ruta-cambiar">{calendarioRuta ? "Cerrar" : "Otro día"}</span>
                </button>
                {calendarioRuta && (
                  <Calendario
                    etiqueta="Día de la ruta"
                    valor={agendaMapa.dia}
                    soloMarcados
                    marcas={Object.fromEntries(agendaMapa.dias.map((d) => [d, agendaMapa.todos.filter((p) => p.dia === d).length]))}
                    onCambio={(d) => {
                      // Elegir un día es ver solo esa ruta: el mapa se acerca a sus visitas y el globo se cierra.
                      setDiaRuta(d);
                      setCalendarioRuta(false);
                      setCapas({ ...capas, agenda: true });
                      setSoloAgenda(true);
                      setVerRuta(false);
                    }}
                  />
                )}
                {agendaMapa.dia !== hoyLocal() && !agendaMapa.dias.includes(hoyLocal()) && posDia === 0 && (
                  <span className="mapa__ruta-nota">{rol === "campo" ? "Hoy no tienes visitas agendadas: esta es la próxima." : "Hoy no hay visitas agendadas: esta es la próxima."}</span>
                )}
                <span className="mapa__ruta-nota mapa__ruta-explica">
                  {rol === "campo" ? "En orden: la más urgente primero y luego la más cercana." : "De todos los funcionarios, en orden: la más urgente y luego la más cercana."}
                  {agendaMapa.ruta.length > MAXIMO_PARADAS ? ` Google Maps abre las primeras ${MAXIMO_PARADAS}.` : ""}
                </span>
                <div className="mapa__ruta-acciones">
                  <BotonEnlace tamano="s" variante="primario" href={enlaceRuta(agendaMapa.ruta)} target="_blank" rel="noopener noreferrer" onClick={() => setVerRuta(false)}>
                    Abrir en Google Maps
                  </BotonEnlace>
                  <Boton tamano="s" aria-pressed={verSoloAgenda} onClick={() => { setCapas({ ...capas, agenda: true }); setSoloAgenda(!verSoloAgenda); setVerRuta(false); }}>
                    {verSoloAgenda ? "Ver todo" : nombreSoloAgenda}
                  </Boton>
                  <BotonEnlace tamano="s" variante="fantasma" href="#/visitas" className="mapa__ruta-ver">
                    Ver agenda
                  </BotonEnlace>
                </div>
              </div>
  ) : null;

  return (
    <main className={abierto ? "cuerpo" : "cuerpo cuerpo--plegado"} style={{ "--ancho-panel": `${anchoPanel}px` } as CSSProperties}>
      <section className="panel" aria-label="Panel" aria-hidden={!abierto} inert={!abierto}>
        <div className="panel__pestanas">
          {!publico ? (
            <Segmentado<Pestana>
              lleno
              etiqueta="Sección"
              valor={pestana}
              onCambio={setPestana}
              opciones={[
                { valor: "prioridad", etiqueta: "Prioridad" },
                { valor: "plan", etiqueta: "Plan" },
                { valor: "datos", etiqueta: "Datos" },
              ]}
            />
          ) : (
            // Consulta pública: lo que la persona vino a saber (su casa) y, aparte, el listado de zonas. En el celular,
            // todo junto en una sola columna era demasiado.
            <Segmentado<PestanaPublica>
              lleno
              etiqueta="Sección"
              valor={pestanaPublica}
              onCambio={ponerPestanaPublica}
              opciones={[
                { valor: "casa", etiqueta: "Mi casa" },
                { valor: "zonas", etiqueta: "Zonas de riesgo" },
              ]}
            />
          )}
          <Boton variante="fantasma" tamano="s" onClick={() => plegar(false)} aria-label="Ocultar el panel" title="Ocultar el panel">
            <IconoPanel />
          </Boton>
        </div>
        {c.error ? (
          <p className="vacio">No se pudieron cargar los datos: {c.error}</p>
        ) : !(c.datos || (publico && c.publico)) ? (
          <Cargando />
        ) : (
          <div className="panel__contenido" key={publico ? `publico-${pestanaPublica}` : pestana}>
            {publico ? <Publico /> : pestana === "prioridad" ? <Prioridad /> : pestana === "plan" ? <Plan /> : <Datos />}
          </div>
        )}
        {abierto && (
          <TiradorAncho
            className="panel__tirador"
            etiqueta="Ancho del panel"
            valor={anchoPanel}
            min={ANCHO_PANEL_MIN}
            max={Math.max(ANCHO_PANEL_MIN, Math.round(innerWidth * 0.6))}
            inicial={ANCHO_PANEL}
            onCambio={cambiarAnchoPanel}
          />
        )}
      </section>

      <section className="mapa" aria-label="Mapa">
        {c.datos || (publico && c.publico) ? (
          <Mapa
            // Con otra versión de zonas el mapa se vuelve a montar: sus capas y efectos se arman con las zonas.
            key={c.vigentes.zonas}
            // La consulta pública con la API solo tiene los polígonos públicos: sin inmuebles.
            zonas={c.datos?.zonas ?? c.publico!.zonas}
            inmuebles={c.datos?.inmuebles ?? []}
            resultadoPorId={conPlan ? c.despuesPorId : c.resultadoPorId}
            // Con una intervención del plan abierta, solo sus inmuebles se ven con fuerza; el resto queda tenue.
            visibles={!publico && c.intervencion ? c.intervencion.inmuebles : verSoloAgenda ? idsAgenda : c.visibles}
            enfoque={publico ? null : (c.intervencion?.inmuebles ?? (verSoloAgenda ? idsAgenda : null))}
            zonasVisibles={publico ? null : c.zonasVisibles}
            seleccion={c.seleccion}
            onSeleccion={c.seleccionar}
            tema={c.tema}
            modo={modo}
            animar={animar}
            capas={capas}
            seleccionZona={seleccionZona}
            encuadre={c.filtros.id_zona || null}
            soloZonas={publico}
            riesgoZona={publico ? riesgoZona : null}
            agenda={conAgenda ? agendaMapa.todos : []}
            lugar={publico ? lugarPublico : null}
            onLugar={publico ? marcarLugar : undefined}
          />
        ) : (
          <Esqueleto ancho="100%" alto="100%" style={{ borderRadius: 0 }} />
        )}
        <div className="mapa__controles">
          {!celular && botonPanel}
          <Segmentado<ModoMapa>
            etiqueta="Vista del mapa"
            valor={modo}
            onCambio={cambiarModo}
            opciones={[
              { valor: "plano", etiqueta: "Plano" },
              { valor: "3d", etiqueta: "3D" },
              { valor: "satelite", etiqueta: "Satélite" },
            ]}
          />
          {!celular && menuCapas}
          {verSoloAgenda && (
            <Boton variante="primario" tamano="s" aria-pressed className="mapa__solo-pill" onClick={() => setSoloAgenda(false)} title="Volver a ver todos los inmuebles">
              <span className="mapa__solo-nombre">{nombreSoloAgenda} · </span>Ver todo
            </Boton>
          )}
          {modo === "3d" && (
            <Boton
              variante={animar ? "primario" : "secundario"}
              tamano="s"
              className="mapa__efectos"
              aria-pressed={animar}
              aria-label={animar ? "Desactivar efectos" : "Activar efectos"}
              title="Simulación ilustrativa, no un modelo físico: el agua sube desde el cauce, la tierra se desliza en la ladera y el fuego arde en la cobertura vegetal"
              onClick={() => {
                localStorage.setItem("cauce.animar", animar ? "no" : "si");
                setAnimar(!animar);
              }}
            >
              <IconoAmenaza tipo="inundacion" tamano={14} />
              <IconoAmenaza tipo="deslizamiento" tamano={14} />
              <IconoAmenaza tipo="incendio_forestal" tamano={14} />
              {/* En el celular cabe en la fila del selector de vista: «Efectos», y el relleno dice si están activos. */}
              {celular ? "Efectos" : animar ? "Desactivar efectos" : "Activar efectos"}
            </Boton>
          )}
        </div>
        {celular && (
          <div className="mapa__columna">
            {hayRuta && (
          <div className="mapa__ruta-flotante">
            <button
              type="button"
              // Resaltado si el globo está abierto o si «Solo mi agenda» está activo (desde aquí se vuelve a ver todo).
              className={verRuta || verSoloAgenda ? "mapa__ruta-boton mapa__ruta-boton--abierto" : "mapa__ruta-boton"}
              aria-expanded={verRuta}
              aria-label={`${tituloRuta(agendaMapa.dia!)}: ${agendaMapa.ruta.length} visita${agendaMapa.ruta.length === 1 ? "" : "s"}`}
              title="Ruta del día"
              onClick={() => setVerRuta(!verRuta)}
            >
              <IconoRuta />
              <span className="mapa__ruta-cuenta" aria-hidden>
                {agendaMapa.ruta.length}
              </span>
            </button>
            {verRuta && <div className="mapa__ruta-globo">{tarjetaRuta}</div>}
          </div>
            )}
            {menuCapas}
            {/* En el celular el botón del panel va redondo aquí arriba: abajo ocupaba una fila entera. */}
            {botonPanel}
          </div>
        )}
        {/* Pie izquierdo del mapa: las leyendas arriba (todas de la misma altura) y la ruta de hoy abajo. */}
        <div className="mapa__pie">
        {/* Una sola tarjeta baja en todo tamaño: riesgo y altura como barra de colores, amenaza en fila. */}
        {capas.leyendas && (
        <div className="mapa__leyendas ui-leyendas-compactas">
          {capas.relieve && (
            <Leyenda escala="asc" className="leyenda-altura" titulo="Altura" filas={ALTURAS.slice(0, 5).map((a, i) => ({ color: a.color, etiqueta: i === 4 ? `${a.m}+ m` : `${a.m} m`, forma: "area" as const }))} />
          )}
          {conAgenda && capas.agenda && agendaMapa.todos.length > 0 && (
            <Leyenda
              titulo="Agenda"
              filas={[
                { color: "var(--tinta)", etiqueta: "Visitas de la ruta (en orden)" },
                ...(agendaMapa.otros.length ? [{ color: "#a1a1aa", etiqueta: "Agendada otro día" }] : []),
                ...(agendaMapa.todos.some((p) => p.atrasada) ? [{ color: "#e5484d", etiqueta: "Atrasada" }] : []),
              ]}
            />
          )}
          {!publico && <Leyenda escala="desc" titulo="Riesgo" filas={(["critico", "alto", "medio", "bajo"] as const).map((n) => ({ color: COLOR_NIVEL[n], etiqueta: ETIQUETA_NIVEL[n] }))} />}
          {publico && capas.zonas && <Leyenda escala="desc" className="leyenda-zona" titulo="Riesgo de la zona" filas={TRAMOS_ZONA.map((t) => ({ color: COLOR_NIVEL[t.nivel], etiqueta: t.etiqueta }))} />}
          {(capas.zonas || capas.cauces) && (
            <Leyenda
              className="leyenda-zona"
              titulo="Amenaza"
            filas={[
              { color: COLOR_AMENAZA.inundacion, etiqueta: "Inundación", icono: <IconoAmenaza tipo="inundacion" tamano={16} /> },
              { color: COLOR_AMENAZA.deslizamiento, etiqueta: "Deslizamiento", icono: <IconoAmenaza tipo="deslizamiento" tamano={16} /> },
              { color: COLOR_AMENAZA.incendio_forestal, etiqueta: "Incendio", icono: <IconoAmenaza tipo="incendio_forestal" tamano={16} /> },
              { color: COLOR_AMENAZA.inundacion, etiqueta: "Cauce", forma: "linea" },
              ]}
            />
          )}
        </div>
        )}
          {!celular && tarjetaRuta}
        </div>
        {conPlan && (
          <button className="mapa__aviso" onClick={() => c.setVistaMapa("antes")}>
            Mapa con el plan ejecutado · ver hoy
          </button>
        )}
        {!publico && <Detalle />}
      </section>
    </main>
  );
}

/** Guía de uso de la pantalla: sale sola la primera vez y se repite con "Ver la guía" del menú del usuario. */
function GuiaDeUso({ vista, usuario }: { vista: string; usuario: string }) {
  useEffect(() => {
    const pasos = GUIAS[vista];
    if (!pasos) return;
    // Espera a que la pantalla termine de armarse (datos, mapa) antes de señalar sus partes.
    const t = window.setTimeout(() => mostrarGuia(vista, pasos, usuario), 1200);
    const repetir = () => mostrarGuia(vista, pasos, usuario, true);
    window.addEventListener("cauce:guia", repetir);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("cauce:guia", repetir);
    };
  }, [vista, usuario]);
  return null;
}

/** Token de `#/invitacion/<token>`, atento a cambios del hash. */
function useInvitacion(): string | null {
  const [token, setToken] = useState(() => tokenDeInvitacion());
  useEffect(() => {
    const cambio = () => setToken(tokenDeInvitacion());
    addEventListener("hashchange", cambio);
    return () => removeEventListener("hashchange", cambio);
  }, []);
  return token;
}

export function App() {
  const c = useCauce();
  const [ruta, ir] = useRuta();
  const codigoFicha = useCodigoFicha();

  const tokenInvitacion = useInvitacion();

  // Enlace directo a la consulta pública (un QR, un afiche): #/publico entra sin cuenta, sin pasar por el ingreso.
  const directoPublico = !c.sesion && ruta === "publico" && !codigoFicha && !tokenInvitacion;
  const { iniciarSesion } = c;
  useEffect(() => {
    if (directoPublico) iniciarSesion({ usuario: "", rol: "publico" });
  }, [directoPublico, iniciarSesion]);

  // La ficha para la familia es pública: se abre sin cuenta y sin el marco de la app.
  if (codigoFicha) return <FichaPublica codigo={codigoFicha} />;
  // El enlace del correo de invitación: el gestor nuevo elige su clave en la pantalla del ingreso.
  if (tokenInvitacion) return <Login invitacion={tokenInvitacion} />;
  if (!c.sesion) return directoPublico ? null : <Login />;

  const soloPublico = c.sesion.rol === "publico";
  const conVisitas = c.sesion.rol === "campo" || c.sesion.rol === "planeacion" || c.sesion.rol === "superadmin";
  // Cuentas de gestores: solo el superadministrador, y solo con la API (las cuentas viven en el servidor).
  const conGestores = c.sesion.rol === "superadmin" && MODO === "real";
  // Cada conjunto (inmuebles, hogares, zonas, eventos, costos) tiene su carga: la barra muestra la más reciente de las
  // que están en uso, con fecha y hora, en vez de un id que no dice cuál de todas es.
  const ultimaCarga =
    c.historial
      .filter((v) => c.vigentes[v.conjunto] === v.carga.id_carga)
      .map((v) => v.carga)
      .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))[0] ?? c.datos?.carga;
  // El funcionario de campo no sube cargas ni aprueba avisos (lo dice el contrato): esas pantallas no van en su menú y,
  // si llega por la dirección, va a Territorio.
  const esCampo = c.sesion.rol === "campo";
  const sinPermiso = esCampo && (ruta === "cargas" || ruta === "avisos");
  const vista: Ruta = soloPublico && ruta !== "sistema" && ruta !== "perfil" ? "publico" : sinPermiso ? "territorio" : ruta;

  return (
    // Sin cuenta solo hay una vista: sin riel (el mapa gana el ancho); logo, tema e Ingresar van en la barra de arriba.
    <div className={soloPublico ? "app app--publico" : "app"}>
      {!soloPublico && <GuiaDeUso vista={vista} usuario={c.sesion.usuario} />}
      {!soloPublico && (
      <RielNavegacion
        marca={<Marca tamano={32} />}
        activo={vista}
        onIr={(id) => {
          c.seleccionar(null);
          ir(id as Ruta);
        }}
        items={[
          ...(soloPublico ? [] : [{ id: "territorio", etiqueta: "Territorio", icono: <IconoMapa /> }]),
          // El funcionario de campo trabaja en Visitas: va de segunda, a la vista en la barra del celular.
          ...(c.sesion.rol === "campo" ? [{ id: "visitas", etiqueta: "Visitas", icono: <IconoVisitas /> }] : []),
          { id: "publico", etiqueta: "Consulta pública", corta: "Consulta", icono: <IconoPublico /> },
          ...(soloPublico || esCampo ? [] : [{ id: "cargas", etiqueta: "Cargar datos", corta: "Cargar", icono: <IconoCargar /> }]),
          ...(soloPublico || esCampo ? [] : [{ id: "avisos", etiqueta: "Avisos", icono: <IconoAvisos /> }]),
          // Visitas de campo: las registra el funcionario de campo y las consulta planeación (como en la API).
          ...(conVisitas && c.sesion.rol !== "campo" ? [{ id: "visitas", etiqueta: "Visitas", icono: <IconoVisitas /> }] : []),
          ...(conGestores ? [{ id: "gestores", etiqueta: "Gestores", icono: <IconoGestores /> }] : []),
          // Solo en desarrollo local (vite dev): nunca en el build de producción.
          ...(import.meta.env.DEV ? [{ id: "sistema", etiqueta: "Design system", icono: <IconoSistema /> }] : []),
        ]}
        pie={
          <>
            <BotonRiel etiqueta={c.tema === "oscuro" ? "Claro" : "Oscuro"} icono={c.tema === "oscuro" ? <IconoSol /> : <IconoLuna />} onClick={() => c.setTema(c.tema === "oscuro" ? "claro" : "oscuro")} />
            {/* Sin cuenta no hay sesión que cerrar: el botón lleva al ingreso. */}
            <BotonRiel etiqueta="Salir" icono={<IconoSalir />} onClick={c.cerrarSesion} />
          </>
        }
      />
      )}
      <div className="app__vista">
        <header className="barra">
          <div className="barra__marca">
            {soloPublico && <Marca tamano={32} />}
            <div>
              <strong>{TITULO[vista]}</strong>
              <span className="barra__sub">Cauce · plan de prevención del riesgo por zona</span>
            </div>
          </div>
          {c.datos && vista !== "sistema" && ultimaCarga && (
            <span className="barra__carga" title={`Última carga: ${ultimaCarga.conjunto} (${ultimaCarga.reporte.archivo}), de ${ultimaCarga.usuario}`}>
              Datos al {fechaHora(ultimaCarga.fecha)} · {numero(c.datos.carga.inmuebles)} inmuebles{MODO === "mock" ? " · datos de ejemplo" : ""}
            </span>
          )}
          {/* La consulta pública no es una cuenta: en vez del menú de usuario, un botón directo al ingreso. */}
          {soloPublico ? (
            <div className="barra__publico">
              <Boton
                tamano="s"
                className="barra__tema"
                onClick={() => c.setTema(c.tema === "oscuro" ? "claro" : "oscuro")}
                aria-label={c.tema === "oscuro" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
                title={c.tema === "oscuro" ? "Tema claro" : "Tema oscuro"}
              >
                {c.tema === "oscuro" ? <IconoSol /> : <IconoLuna />}
              </Boton>
              {/* Primero se sale de #/publico: esa dirección vuelve a abrir la consulta sin cuenta y el botón no hacía nada. */}
              <Boton
                variante="primario"
                tamano="s"
                onClick={() => {
                  ir("territorio");
                  c.cerrarSesion();
                }}
              >
                Ingresar
              </Boton>
            </div>
          ) : (
          <MenuUsuario
            nombre={c.perfil?.nombre ?? (c.sesion.usuario || "Usuario de prueba")}
            correo={c.perfil?.correo}
            foto={c.perfil?.foto_url ?? null}
            rol={ROL[c.sesion.rol] ?? c.sesion.rol}
            onPerfil={() => ir("perfil")}
            onSalir={c.cerrarSesion}
            extra={
              GUIAS[vista] ? (
                <button type="button" role="menuitem" className="ui-usuario__opcion" onClick={repetirGuia}>
                  <IconoGuia />
                  Ver la guía de esta pantalla
                </button>
              ) : undefined
            }
          />
          )}
        </header>
        {vista === "sistema" ? (
          <SistemaDiseno />
        ) : vista === "perfil" ? (
          <div className="ui-pagina">
            <Perfil />
          </div>
        ) : vista === "cargas" ? (
          <div className="ui-pagina">
            <Cargas />
          </div>
        ) : vista === "avisos" ? (
          <div className="ui-pagina">
            <Avisos />
          </div>
        ) : vista === "gestores" && conGestores ? (
          <div className="ui-pagina">
            <Gestores />
          </div>
        ) : vista === "visitas" && conVisitas ? (
          <div className="ui-pagina">
            <Visitas />
          </div>
        ) : (
          <Territorio publico={vista === "publico"} />
        )}
      </div>
      <Asistente />
    </div>
  );
}
