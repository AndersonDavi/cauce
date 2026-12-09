// Catálogo vivo del design system (src/ui): cada componente con sus variantes, para revisarlos y corregirlos.

import { useState, type ReactNode } from "react";
import { ETIQUETA_MEDIDA } from "@cauce/motor";
import {
  Barra,
  Boton,
  CampoTexto,
  Chip,
  ChipNivel,
  Cifra,
  COLOR_AMENAZA,
  COLOR_FACTOR,
  COLOR_MEDIDA,
  COLOR_NIVEL,
  Deslizador,
  Esqueleto,
  ETIQUETA_AMENAZA,
  ETIQUETA_FACTOR,
  ETIQUETA_NIVEL,
  Flujo,
  Leyenda,
  Marca,
  millones,
  numero,
  NumeroAnimado,
  Segmentado,
  Selector,
  Tarjeta,
} from "../ui";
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

const TOKENS = ["fondo", "superficie", "elevada", "texto", "apagado", "tenue", "borde", "tinta", "sobre-tinta"];

export function SistemaDiseno() {
  const [seg, setSeg] = useState("a");
  const [sel, setSel] = useState("");
  const [texto, setTexto] = useState("");
  const [errores, setErrores] = useState(false);
  const [presupuesto, setPresupuesto] = useState(10_000_000_000);
  const [cifra, setCifra] = useState(59);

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
      </Seccion>

      <Seccion titulo="Formularios" nombre="<CampoTexto> <Selector> <Deslizador>">
        <div className="sd__formulario">
          <CampoTexto etiqueta="Nombre del plan" obligatorio valor={texto} onCambio={setTexto} error={errores && !texto ? "Escribe un nombre para el plan" : undefined} placeholder="Plan lluvias 2027" />
          <Selector etiqueta="Zona" obligatorio valor={sel} onCambio={setSel} todas="Elige una zona" opciones={[{ valor: "ZI-01", etiqueta: "ZI-01 · San Isidro" }, { valor: "ZD-02", etiqueta: "ZD-02 · Loma Verde" }]} error={errores && !sel ? "Elige la zona" : undefined} />
          <Deslizador etiqueta="Presupuesto" valor={presupuesto} min={0} max={26_000_000_000} paso={250_000_000} onCambio={setPresupuesto} formato={millones} extremos={["$0", "$26.000 M"]} />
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
        <div className="sd__fila sd__fila--arriba">
          <Tarjeta style={{ maxWidth: 280 }}>Tarjeta: superficie elevada con borde fino. Para agrupar indicadores o hallazgos.</Tarjeta>
          <Leyenda titulo="Riesgo" filas={(["critico", "alto", "medio", "bajo"] as const).map((n) => ({ color: COLOR_NIVEL[n], etiqueta: ETIQUETA_NIVEL[n] }))} />
          <Leyenda titulo="Amenaza" filas={[{ color: COLOR_AMENAZA.inundacion, etiqueta: "Inundación", forma: "area" }, { color: COLOR_AMENAZA.inundacion, etiqueta: "Cauce", forma: "linea" }]} />
        </div>
      </Seccion>

      <Seccion titulo="Carga (esqueletos)" nombre="<Esqueleto>">
        <div className="sd__esqueletos">
          <Esqueleto alto={34} />
          <Esqueleto alto={14} ancho="70%" />
          <Esqueleto alto={14} ancho="45%" />
        </div>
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
