// Catálogo vivo del design system (src/ui): cada componente con sus variantes, para revisarlos y corregirlos.

import { useEffect, useState, type ReactNode } from "react";
import { ETIQUETA_MEDIDA } from "@cauce/motor";
import {
  AreaTexto,
  Avatar,
  Aviso,
  Barra,
  Boton,
  BotonEnlace,
  BotonConfirmar,
  Cajon,
  CampoCasillas,
  CampoFoto,
  CampoTexto,
  Chip,
  ChipNivel,
  Cifra,
  CodigoQR,
  COLOR_AMENAZA,
  COLOR_FACTOR,
  COLOR_MEDIDA,
  COLOR_NIVEL,
  CampoDinero,
  Deslizador,
  Dialogo,
  Esqueleto,
  ETIQUETA_AMENAZA,
  ETIQUETA_FACTOR,
  ETIQUETA_NIVEL,
  EstadoVacio,
  Flujo,
  IconoAmenaza,
  IconoAvisos,
  IconoCargar,
  IconoLuna,
  IconoMapa,
  IconoMas,
  IconoFiltro,
  IconoPanel,
  IconoPerfil,
  IconoPublico,
  IconoSalir,
  IconoSistema,
  IconoSol,
  InsigniaIA,
  Leyenda,
  Marca,
  Mascota,
  GESTOS_MASCOTA,
  type GestoMascota,
  PensandoIA,
  EntradaMensaje,
  TextoEnVivo,
  Formula,
  Latex,
  EscalaCortes,
  BarraPesos,
  MenuUsuario,
  millones,
  numero,
  NumeroAnimado,
  Segmentado,
  Pasos,
  ElegirPersona,
  Selector,
  Tarjeta,
  VistaPreviaCanal,
  ZonaArchivo,
  type Paso,
} from "../ui";
import type { CanalNotificacion } from "@cauce/contrato";
import "./sistema.css";

function Seccion({ titulo, nombre, children }: { titulo: string; nombre: string; children: ReactNode }) {
  return (
    <section className="sd__seccion" id={nombre}>
      <header className="sd__cabecera">
        <h2>{titulo}</h2>
        <code>{nombre}</code>
      </header>
      <div className="sd__muestra">{children}</div>
    </section>
  );
}

function Muestra({ color, nombre, valor }: { color: string; nombre: string; valor?: string }) {
  return (
    <div className="sd__color">
      <span className="sd__swatch" style={{ background: color }} />
      <strong>{nombre}</strong>
      <code>{valor ?? color}</code>
    </div>
  );
}

/** Foto de ejemplo (dibujada aquí, sin archivos externos) para el avatar con foto. */
const FOTO_EJEMPLO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b8def"/><stop offset="1" stop-color="#2f9e6b"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/><circle cx="48" cy="38" r="17" fill="#f3d9c4"/><path d="M14 96c4-22 18-32 34-32s30 10 34 32z" fill="#f7f7f7"/></svg>',
  );

/** Barrios del reto para probar el buscador del desplegable (más de 7 opciones). */
const BARRIOS = ["San Isidro", "La Esperanza", "Villa del Sol", "El Carmen", "El Centro", "Santa Inés", "San Rafael", "Los Almendros", "Brisas del Sur", "Villa Paraíso", "El Porvenir", "Puerto Nuevo", "Las Garzas", "Alto Bonito", "Loma Verde", "Los Pinos", "La Colina"];

const PASOS_EJEMPLO: Omit<Paso, "hecho">[] = [
  { id: "leer", titulo: "Leyendo inmuebles.csv", detalle: "filas leídas", cifra: 915 },
  { id: "dup", titulo: "Filas repetidas", detalle: "Corregido · se conserva la más completa", cifra: 5 },
  { id: "coord", titulo: "Coordenadas invertidas", detalle: "Corregido · latitud y longitud intercambiadas", cifra: 3 },
  { id: "guardar", titulo: "Guardando carga-002", detalle: "inmuebles válidos", cifra: 910 },
];

/** Reproduce los pasos uno tras otro, como el proceso de limpieza de una carga. */
function PasosEjemplo() {
  const [hechos, setHechos] = useState(PASOS_EJEMPLO.length);
  useEffect(() => {
    if (hechos >= PASOS_EJEMPLO.length) return;
    const t = setTimeout(() => setHechos((n) => n + 1), 600);
    return () => clearTimeout(t);
  }, [hechos]);
  const pasos = PASOS_EJEMPLO.slice(0, Math.min(PASOS_EJEMPLO.length, hechos + 1)).map((p, i) => ({ ...p, hecho: i < hechos }));
  return (
    <>
      <div style={{ maxWidth: 520 }}>
        <Pasos pasos={pasos} etiqueta="Pasos de ejemplo" />
      </div>
      <div className="sd__fila">
        <Boton tamano="s" onClick={() => setHechos(0)}>
          Reproducir
        </Boton>
      </div>
    </>
  );
}

const ICONOS: [string, ReactNode][] = [
  ["IconoMapa", <IconoMapa />],
  ["IconoPublico", <IconoPublico />],
  ["IconoCargar", <IconoCargar />],
  ["IconoAvisos", <IconoAvisos />],
  ["IconoSistema", <IconoSistema />],
  ["IconoPanel", <IconoPanel />],
  ["IconoFiltro", <IconoFiltro />],
  ["IconoPerfil", <IconoPerfil />],
  ["IconoMas", <IconoMas />],
  ["IconoSol", <IconoSol />],
  ["IconoLuna", <IconoLuna />],
  ["IconoSalir", <IconoSalir />],
];

const TOKENS = ["fondo", "superficie", "elevada", "texto", "apagado", "tenue", "borde", "tinta", "sobre-tinta"];

export function SistemaDiseno() {
  const [seg, setSeg] = useState("a");
  const [sel, setSel] = useState("");
  const [texto, setTexto] = useState("");
  const [errores, setErrores] = useState(false);
  const [presupuesto, setPresupuesto] = useState(10_000_000_000);
  const [cifra, setCifra] = useState(59);
  const [demoChat, setDemoChat] = useState(0);
  const [conjunto, setConjunto] = useState("inmuebles");
  const [amenaza, setAmenaza] = useState("");
  const [barrio, setBarrio] = useState("");
  const [persona, setPersona] = useState("Laura Gómez");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [errorArchivo, setErrorArchivo] = useState<string | undefined>();
  const [foto, setFoto] = useState<string | null>(FOTO_EJEMPLO);
  const [dialogo, setDialogo] = useState(false);
  const [canales, setCanales] = useState<CanalNotificacion[]>(["sms", "whatsapp"]);
  const [mensaje, setMensaje] = useState("Alerta en Puerto Nuevo: lluvia intensa y riesgo de inundación. Aléjese del cauce y suba a un lugar alto. Emergencias: 123.");
  const [cajon, setCajon] = useState(false);
  const [aprobado, setAprobado] = useState(false);

  return (
    <div className="sd">
      <p className="sd__intro">
        Todo lo reutilizable vive en <code>apps/web/src/ui/</code>. Las páginas importan de ahí y no reestilizan los componentes: si algo necesita otra
        forma, se agrega una variante aquí. Cambia el tema con el botón del riel para revisar claro y oscuro.
      </p>

      <Seccion titulo="Superficies y texto" nombre="tokens.css">
        <div className="sd__colores">
          {TOKENS.map((t) => (
            <Muestra key={t} color={`var(--${t})`} nombre={t} valor={`--${t}`} />
          ))}
        </div>
      </Seccion>

      <Seccion titulo="Riesgo, amenaza, medidas y factores" nombre="colores.ts">
        <div className="sd__colores">
          {(["critico", "alto", "medio", "bajo"] as const).map((n) => (
            <Muestra key={n} color={COLOR_NIVEL[n]} nombre={ETIQUETA_NIVEL[n]} />
          ))}
        </div>
        <div className="sd__colores">
          {(Object.keys(COLOR_AMENAZA) as (keyof typeof COLOR_AMENAZA)[]).map((a) => (
            <Muestra key={a} color={COLOR_AMENAZA[a]} nombre={ETIQUETA_AMENAZA[a]} />
          ))}
          {(Object.keys(COLOR_FACTOR) as (keyof typeof COLOR_FACTOR)[]).map((f) => (
            <Muestra key={f} color={COLOR_FACTOR[f]} nombre={ETIQUETA_FACTOR[f]} />
          ))}
        </div>
        <div className="sd__colores">
          {(Object.keys(COLOR_MEDIDA) as (keyof typeof COLOR_MEDIDA)[]).map((m) => (
            <Muestra key={m} color={COLOR_MEDIDA[m]} nombre={ETIQUETA_MEDIDA[m]} />
          ))}
        </div>
      </Seccion>

      <Seccion titulo="Tipografía" nombre="--texto-*">
        <div className="sd__tipos">
          <span style={{ fontSize: "var(--texto-xl)", fontWeight: 700, letterSpacing: "-0.02em" }}>Cifra grande 28</span>
          <span style={{ fontSize: "var(--texto-l)", fontWeight: 600 }}>Título 18</span>
          <span style={{ fontSize: "var(--texto-m)" }}>Cuerpo 15: el plan baja 59 inmuebles críticos de nivel.</span>
          <span style={{ fontSize: "var(--texto-s)" }}>Secundario 13</span>
          <span style={{ fontSize: "var(--texto-xs)", color: "var(--apagado)" }}>Etiqueta 12</span>
        </div>
      </Seccion>

      <Seccion titulo="Botones" nombre="<Boton>">
        <div className="sd__fila">
          <Boton variante="primario">Primario</Boton>
          <Boton variante="secundario">Secundario</Boton>
          <Boton variante="fantasma">Fantasma</Boton>
          <Boton variante="primario" tamano="s">
            Pequeño
          </Boton>
          <Boton disabled>Deshabilitado</Boton>
        </div>
        <div style={{ maxWidth: 320 }}>
          <Boton variante="primario" bloque>
            Bloque (formularios)
          </Boton>
        </div>
      </Seccion>

      <Seccion titulo="Segmentado (pestañas, modos)" nombre="<Segmentado>">
        <Segmentado
          etiqueta="Ejemplo"
          valor={seg}
          onCambio={setSeg}
          opciones={[
            { valor: "a", etiqueta: "Prioridad" },
            { valor: "b", etiqueta: "Plan" },
            { valor: "c", etiqueta: "Calidad de datos" },
          ]}
        />
        <div style={{ maxWidth: 420 }}>
          <Segmentado
            lleno
            etiqueta="Ejemplo lleno"
            valor={seg}
            onCambio={setSeg}
            opciones={[
              { valor: "a", etiqueta: "Mapa hoy" },
              { valor: "b", etiqueta: "Con el plan" },
              { valor: "c", etiqueta: "Diferencia" },
            ]}
          />
        </div>
        <div style={{ maxWidth: 280 }}>
          <Segmentado
            lleno
            etiqueta="Ejemplo con muchas opciones"
            valor={conjunto}
            onCambio={setConjunto}
            opciones={["inmuebles", "hogares", "zonas", "eventos", "costos"].map((v) => ({ valor: v, etiqueta: v[0]!.toUpperCase() + v.slice(1) }))}
          />
        </div>
        <p className="sd__nota">Lleno: las opciones se reparten el ancho. Si no caben, bajan a otra fila (sin cortar el texto ni scroll de lado) y el indicador sigue a la elegida.</p>
      </Seccion>

      <Seccion titulo="Formularios" nombre="<CampoTexto> <Selector> <Deslizador> <CampoDinero>">
        <div className="sd__formulario">
          <CampoTexto etiqueta="Nombre del plan" obligatorio valor={texto} onCambio={setTexto} error={errores && !texto ? "Escribe un nombre para el plan" : undefined} placeholder="Plan lluvias 2027" />
          <Selector etiqueta="Zona" obligatorio valor={sel} onCambio={setSel} todas="Elige una zona" opciones={[{ valor: "ZI-01", etiqueta: "ZI-01 · San Isidro" }, { valor: "ZD-02", etiqueta: "ZD-02 · Loma Verde" }]} error={errores && !sel ? "Elige la zona" : undefined} />
          <Deslizador etiqueta="Presupuesto" valor={presupuesto} min={0} max={26_000_000_000} paso={250_000_000} onCambio={setPresupuesto} formato={millones} extremos={["$0", "$26.000 M"]} campo={<CampoDinero etiqueta="Presupuesto en pesos" valor={presupuesto} onCambio={setPresupuesto} />} />
          <div className="sd__fila">
            <Boton variante="primario" onClick={() => setErrores(true)}>
              Validar
            </Boton>
            <Boton variante="fantasma" onClick={() => setErrores(false)}>
              Limpiar errores
            </Boton>
          </div>
        </div>
        <p className="sd__nota">Obligatorio = asterisco. Al enviar, cada campo inválido se pone en rojo con su mensaje debajo.</p>
      </Seccion>

      <Seccion titulo="Desplegables" nombre="<Selector>">
        <div className="sd__formulario">
          <Selector
            etiqueta="Amenaza"
            valor={amenaza}
            onCambio={setAmenaza}
            opciones={(["inundacion", "deslizamiento", "incendio_forestal"] as const).map((a) => ({ valor: a, etiqueta: ETIQUETA_AMENAZA[a], icono: <IconoAmenaza tipo={a} tamano={16} /> }))}
          />
          <Selector etiqueta="Barrio" valor={barrio} onCambio={setBarrio} todas="Todos" opciones={BARRIOS.map((b) => ({ valor: b, etiqueta: b }))} />
          <ElegirPersona
            etiqueta="¿Quién va?"
            obligatorio
            sinElegir="Elige quién va"
            valor={persona}
            onCambio={setPersona}
            personas={[
              { id: "Laura Gómez", nombre: "Laura Gómez", foto: null, detalle: "2 visitas ese día" },
              { id: "Andrés Ruiz", nombre: "Andrés Ruiz", foto: null, detalle: "Sin visitas ese día" },
            ]}
          />
        </div>
        <p className="sd__nota">
          La lista sale por encima de todo y se ajusta a los bordes de la pantalla (abre hacia arriba si abajo no cabe). Con más de 7 opciones trae buscador, que
          ignora tildes y mayúsculas. Las opciones pueden llevar ícono y una línea de detalle. <code>{"<ElegirPersona>"}</code> es el mismo desplegable con la foto
          (o las iniciales) de cada persona; con una sola, la pantalla que lo usa la deja elegida.
        </p>
      </Seccion>

      <Seccion titulo="Archivo" nombre="<ZonaArchivo>">
        <div style={{ maxWidth: 420 }}>
          <ZonaArchivo
            id="sd-archivo"
            etiqueta="Archivo de inmuebles"
            obligatorio
            aceptar=".csv"
            ayuda="CSV"
            archivo={archivo}
            onArchivo={(f) => {
              setArchivo(f);
              setErrorArchivo(undefined);
            }}
            onRechazo={(f) => {
              setArchivo(null);
              setErrorArchivo(`«${f.name}» no es un CSV.`);
            }}
            error={errorArchivo}
          />
        </div>
        <p className="sd__nota">Se arrastra o se elige. Al pasar un archivo encima cambia el ícono; si el tipo no sirve, se rechaza con el error debajo.</p>
      </Seccion>

      <Seccion titulo="Proceso por pasos" nombre="<Pasos>">
        <PasosEjemplo />
        <p className="sd__nota">Cada paso aparece cuando termina el anterior, con su cifra contando desde cero. Se usa en la limpieza de una carga.</p>
      </Seccion>

      <Seccion titulo="Usuario" nombre="<Avatar> <CampoFoto> <MenuUsuario>">
        <div className="sd__fila">
          <Avatar nombre="María Pérez" foto={null} tamano={24} />
          <Avatar nombre="María Pérez" foto={null} />
          <Avatar nombre="María Pérez" foto={null} tamano={44} />
          <Avatar nombre="María Pérez" foto={FOTO_EJEMPLO} tamano={44} />
          <Avatar nombre="Usuario de prueba" foto={null} tamano={64} />
        </div>
        <CampoFoto
          nombre="María Pérez"
          foto={foto}
          onArchivo={(f) => {
            const lector = new FileReader();
            lector.onload = () => setFoto(lector.result as string);
            lector.readAsDataURL(f);
          }}
          onQuitar={() => setFoto(null)}
        />
        <div className="sd__fila">
          <MenuUsuario nombre="María Pérez" correo="maria.perez@ejemplo.gov.co" foto={foto} rol="Planeación" onPerfil={() => undefined} onSalir={() => undefined} />
        </div>
        <p className="sd__nota">Sin foto, las iniciales sobre el color de tinta del tema. En celular el menú muestra solo la foto y abre con nombre, correo y rol.</p>
      </Seccion>

      <Seccion titulo="Avisos e IA (QVAC)" nombre="<Aviso> <InsigniaIA>">
        <div className="sd__formulario">
          <Aviso tipo="ok">Datos guardados.</Aviso>
          <Aviso tipo="error">La contraseña actual no es correcta.</Aviso>
          <Aviso>Con los datos de ejemplo el perfil se guarda solo en este navegador.</Aviso>
        </div>
        <div className="sd__fila">
          <InsigniaIA fuente="qvac" modelo="Qwen3 4B" equipo="Mac mini" />
          <InsigniaIA fuente="qvac" modelo="Qwen3 4B" onClick={() => undefined} />
          <InsigniaIA fuente="plantilla" />
        </div>
        <p className="sd__nota">
          La insignia dice de dónde salió un texto: redactado con QVAC (un modelo abierto en un servidor de inferencia propio, nunca una nube de pago) o por la plantilla de respaldo. Las cifras nunca
          las pone la IA: salen del motor.
        </p>
      </Seccion>

      <Seccion titulo="Avisos: casillas, texto largo y vista previa" nombre="<CampoCasillas> <AreaTexto> <VistaPreviaCanal>">
        <div className="sd__formulario">
          <CampoCasillas<CanalNotificacion>
            etiqueta="Canales"
            obligatorio
            valor={canales}
            onCambio={setCanales}
            opciones={(["sms", "whatsapp", "llamada", "telegram", "correo"] as const).map((c) => ({ valor: c, etiqueta: { sms: "SMS", whatsapp: "WhatsApp", llamada: "Llamada", telegram: "Telegram", correo: "Correo" }[c] }))}
            error={canales.length === 0 ? "Elige al menos un canal." : undefined}
          />
          <AreaTexto etiqueta="Mensaje" obligatorio valor={mensaje} onCambio={setMensaje} error={mensaje.trim() ? undefined : "Escribe el mensaje."} ayuda="Cada canal lo muestra de inmediato abajo." />
        </div>
        <div className="sd__previas">
          {(["sms", "whatsapp", "telegram", "correo", "llamada"] as const).map((c) => (
            <VistaPreviaCanal key={c} canal={c} texto={mensaje} contexto={{ amenaza: "inundacion", zona: "Inundación Puerto Nuevo" }} />
          ))}
        </div>
        <p className="sd__nota">El contador del SMS se pone rojo al pasar los 160 caracteres y dice en cuántos mensajes se partiría. El resto de los canales viste el mismo texto a su manera.</p>
      </Seccion>

      <Seccion titulo="Confirmación en línea, cajón y estado vacío" nombre="<BotonConfirmar> <Cajon> <EstadoVacio>">
        <div className="sd__fila sd__fila--arriba">
          {aprobado ? (
            <Aviso tipo="ok">Aprobado.</Aviso>
          ) : (
            <BotonConfirmar etiqueta="Aprobar y enviar" confirmar="Sí, aprobar y enviar" pregunta="¿Aprobar y enviar a toda la zona por SMS y WhatsApp? Quedará registrado a tu nombre." onConfirmar={() => setAprobado(true)} />
          )}
          {aprobado && (
            <Boton tamano="s" onClick={() => setAprobado(false)}>
              Repetir
            </Boton>
          )}
          <Boton onClick={() => setCajon(true)}>Abrir cajón</Boton>
        </div>
        <Cajon abierto={cajon} titulo="Nuevo aviso" onCerrar={() => setCajon(false)}>
          <p style={{ margin: 0 }}>El cajón entra desde la derecha (a todo el ancho en el celular). Escape o el fondo lo cierran; el foco queda dentro.</p>
        </Cajon>
        <EstadoVacio icono={<IconoAvisos />} titulo="No hay avisos por aprobar" detalle="Cuando la lluvia pase el umbral de una zona, Cauce deja aquí un borrador listo para revisar." />
      </Seccion>

      <Seccion titulo="Cifras e indicadores" nombre="<Cifra> <NumeroAnimado>">
        <div className="sd__fila sd__fila--ancha">
          <Cifra valor={<NumeroAnimado valor={cifra} formato={numero} />} etiqueta="inmuebles críticos bajan de nivel" detalle="de 109" />
          <Cifra compacta valor="622" etiqueta="personas" color={COLOR_NIVEL.critico} />
          <Cifra compacta valor="137" etiqueta="menores de 5" />
          <Boton tamano="s" onClick={() => setCifra(Math.round(20 + Math.random() * 89))}>
            Animar
          </Boton>
        </div>
      </Seccion>

      <Seccion titulo="Chips y barras" nombre="<ChipNivel> <Chip> <Barra>">
        <div className="sd__fila">
          {(["critico", "alto", "medio", "bajo"] as const).map((n) => (
            <ChipNivel key={n} nivel={n} />
          ))}
          <Chip color={COLOR_MEDIDA.reubicar}>{ETIQUETA_MEDIDA.reubicar}</Chip>
          <Chip color={COLOR_MEDIDA.comunicar}>{ETIQUETA_MEDIDA.comunicar}</Chip>
        </div>
        <div className="sd__barras">
          <Barra valor={0.854} color={COLOR_FACTOR.amenaza} etiqueta="Amenaza" />
          <Barra valor={0.43} color={COLOR_FACTOR.fisica} etiqueta="Física" />
          <Barra valor={0.92} color={COLOR_FACTOR.social} etiqueta="Social" />
        </div>
      </Seccion>

      <Seccion titulo="Tarjeta y leyenda" nombre="<Tarjeta> <Leyenda>">
        <div className="sd__tres">
          <Tarjeta>Tarjeta: superficie elevada con borde fino. Para agrupar indicadores o hallazgos.</Tarjeta>
          <Leyenda titulo="Riesgo" filas={(["critico", "alto", "medio", "bajo"] as const).map((n) => ({ color: COLOR_NIVEL[n], etiqueta: ETIQUETA_NIVEL[n] }))} />
          <Leyenda
            titulo="Amenaza"
            filas={[
              ...(["inundacion", "deslizamiento", "incendio_forestal"] as const).map((a) => ({ color: COLOR_AMENAZA[a], etiqueta: ETIQUETA_AMENAZA[a], icono: <IconoAmenaza tipo={a} tamano={16} /> })),
              { color: COLOR_AMENAZA.inundacion, etiqueta: "Cauce", forma: "linea" as const },
            ]}
          />
        </div>
      </Seccion>

      <Seccion titulo="Código QR, ventana y enlaces" nombre="<CodigoQR> <Dialogo> <BotonEnlace>">
        <div className="sd__fila sd__fila--arriba">
          <CodigoQR texto="https://cauce.example/#/ficha/ejemplo1" tamano={160} etiqueta="Código QR de ejemplo" />
          <div className="sd__formulario">
            <ChipNivel nivel="critico" grande>
              Riesgo crítico
            </ChipNivel>
            <div className="sd__fila">
              <Boton variante="primario" onClick={() => setDialogo(true)}>
                Abrir una ventana
              </Boton>
              <BotonEnlace href="tel:123">Llamar al 123</BotonEnlace>
              <BotonEnlace variante="primario" href="#/sistema" target="_blank" rel="noopener noreferrer">
                Abrir en otra pestaña
              </BotonEnlace>
            </div>
          </div>
        </div>
        <p className="sd__nota">
          El QR es un SVG en línea (sin servicios externos) y va siempre negro sobre blanco, también en oscuro, para que se lea. La ventana atrapa el foco,
          se cierra con Esc o tocando fuera y en el celular ocupa toda la pantalla; con <code>imprimible</code> al imprimir solo sale su contenido.
        </p>
        <Dialogo abierto={dialogo} onCerrar={() => setDialogo(false)} titulo="Ejemplo de ventana" ancho={480}>
          <p>El contenido va dentro y la ventana se encarga del foco, el scroll y el cierre.</p>
          <Boton variante="primario" onClick={() => setDialogo(false)}>
            Entendido
          </Boton>
        </Dialogo>
      </Seccion>

      <Seccion titulo="Íconos" nombre="iconos.tsx · <IconoAmenaza>">
        <div className="sd__iconos">
          {ICONOS.map(([nombre, icono]) => (
            <div key={nombre} className="sd__icono">
              {icono}
              <code>{nombre}</code>
            </div>
          ))}
          {(["inundacion", "deslizamiento", "incendio_forestal"] as const).map((a) => (
            <div key={a} className="sd__icono">
              <IconoAmenaza tipo={a} tamano={22} />
              <code>{ETIQUETA_AMENAZA[a]}</code>
            </div>
          ))}
        </div>
      </Seccion>

      <Seccion titulo="Carga (esqueletos)" nombre="<Esqueleto>">
        <div className="sd__esqueletos">
          <Esqueleto alto={34} />
          <Esqueleto alto={14} ancho="70%" />
          <Esqueleto alto={14} ancho="45%" />
        </div>
      </Seccion>

      <Seccion titulo="Mascota del asistente" nombre="<Mascota>">
        <div className="sd__fila sd__fila--ancha">
          {(["reposo", "pensando", "hablando", "alerta", "triste", "travieso"] as const).map((e) => (
            <div key={e} className="sd__icono" style={{ minWidth: 120 }}>
              <Mascota estado={e} tamano={96} />
              <code>{e}</code>
            </div>
          ))}
        </div>
        <p className="sd__nota">
          Carita en pixel art de un solo color (hereda el color del texto). Reposo :) parpadea. Pensando :| mira de lado mientras se arma la respuesta.
          Hablando alterna :) y :O mientras aparece el texto. Alerta :O tiembla cuando hay una alerta de lluvia. Triste :( para errores y travieso ;P para
          respuestas ligeras.
        </p>
        <div className="sd__fila sd__fila--ancha">
          <div className="sd__icono" style={{ minWidth: 120 }}>
            <Mascota tamano={96} />
            <code>reposo (al azar)</code>
          </div>
          {(Object.keys(GESTOS_MASCOTA) as GestoMascota[]).map((g) => (
            <div key={g} className="sd__icono" style={{ minWidth: 120 }}>
              <Mascota gesto={g} tamano={96} />
              <code>{GESTOS_MASCOTA[g].nombre}</code>
            </div>
          ))}
        </div>
        <div className="sd__fila">
          <Mascota tamano={32} />
          <Mascota tamano={72} />
          <Mascota tamano={32} gesto="sonrisa" />
          <Mascota tamano={72} gesto="bostezo" />
        </div>
        <p className="sd__nota">
          Gestos de reposo: cada 4 a 8 segundos la mascota hace uno al azar (nunca el mismo dos veces seguidas) y vuelve a :). Cambian píxeles enteros,
          así que se leen igual en el botón y la cabecera (32 px) que en la bienvenida (72 px). Con "reducir movimiento" se queda quieta en :).
          Arriba, cada gesto fijo con <code>gesto=&quot;…&quot;</code>; la primera carita los alterna sola.
        </p>
      </Seccion>

      <Seccion titulo="Animaciones del chat" nombre="<PensandoIA> <EntradaMensaje> <TextoEnVivo>">
        <div className="sd__fila sd__fila--ancha">
          <PensandoIA etiqueta="Pensando…" />
          <PensandoIA tamano={72} />
          <Boton tamano="s" onClick={() => setDemoChat((x) => x + 1)}>
            Repetir mensaje
          </Boton>
        </div>
        <div key={demoChat} className="ui-chat__fila">
          <EntradaMensaje>
            <div className="ui-chat__burbuja">
              <TextoEnVivo
                texto="Los 109 inmuebles críticos bajan de nivel si se ejecuta el plan. Empieza por Villa Paraíso: reubicar y mitigar con obra es lo que más baja el riesgo."
                pintar={(visible) => <p>{visible}</p>}
              />
            </div>
          </EntradaMensaje>
        </div>
        <Formula texto={String.raw`R = 100 \times A \times \left(w_f \, V_f + w_s \, V_s\right) \times E`} leyenda="Puntaje de riesgo de un inmueble" />
        <EscalaCortes valor={42} />
        <BarraPesos />
        <div className="sd__matematicas">
          {[
            String.raw`\iiint_V f(x,y,z)\,dV = F`,
            String.raw`\frac{dx}{dy} = x' = \lim_{h\to 0}\frac{f(x+h)-f(x)}{h}`,
            String.raw`|x| = \begin{cases} -x, & \text{si } x<0 \\ x, & \text{si } x\ge 0 \end{cases}`,
            String.raw`F(x) = A_0 + \sum_{n=1}^{N}\left[A_n\cos\left(\frac{2\pi nx}{P}\right) + B_n\sin\left(\frac{2\pi nx}{P}\right)\right]`,
            String.raw`G_{\mu\nu} \equiv R_{\mu\nu} - \frac12 R g_{\mu\nu} = \frac{8\pi G}{c^4}T_{\mu\nu}`,
            String.raw`\ce{6CO2 + 6H2O -> C6H12O6 + 6O2}`,
          ].map((f) => (
            <Latex key={f} texto={f} bloque />
          ))}
        </div>
        <p className="sd__nota">
          Portadas del chat de Cashew. Pensando: estrella que respira y gira con 3 puntos orbitando y la etiqueta con brillo. Entrada: cada mensaje nuevo aparece
          subiendo y creciendo un poco. Texto en vivo: se escribe de a poco aunque llegue de golpe (mínimo 90 caracteres por segundo, nunca más de 1,2 s
          atrás). El hook useSeguirFinal baja el chat mientras se escribe, salvo que la persona haya subido a leer.
        </p>
      </Seccion>

      <Seccion titulo="Marca y fondo de flujo" nombre="<Marca> <Flujo>">
        <div className="sd__marca" data-tema="oscuro">
          <Flujo densidad={0.6} />
          <div className="sd__marca-centro">
            <Marca tamano={56} animada />
            <strong>Cauce</strong>
            <span>Nombre provisional</span>
          </div>
        </div>
      </Seccion>
    </div>
  );
}
