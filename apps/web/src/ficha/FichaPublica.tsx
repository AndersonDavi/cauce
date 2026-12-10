// Vista pública de la ficha (#/ficha/<codigo>): se abre sin cuenta y sin el marco de la app (ni riel ni barra superior).

import { useEffect, useState } from "react";
import type { FichaFamilia } from "@cauce/contrato";
import { Aviso, Boton, Marca } from "../ui";
import { enlaceFicha, leerFicha } from "../api/ficha";
import { MODO } from "../api/cliente";
import { useCauce } from "../estado/cauce";
import { FichaEsqueleto, FichaHoja } from "./FichaHoja";
import { useContextoFicha } from "./estado";

type Estado = { tipo: "cargando" } | { tipo: "lista"; ficha: FichaFamilia } | { tipo: "no_existe" } | { tipo: "error"; mensaje: string };

export function FichaPublica({ codigo }: { codigo: string }) {
  const { listo, mock } = useContextoFicha();
  // En mock los datos los carga la app aunque no haya sesión; si fallan, no hay ficha que armar.
  const { error: errorDatos } = useCauce();
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (MODO === "mock" && errorDatos) return setEstado({ tipo: "error", mensaje: errorDatos });
    if (!listo) return;
    let vigente = true;
    setEstado({ tipo: "cargando" });
    leerFicha(codigo, mock).then(
      (ficha) => vigente && setEstado(ficha ? { tipo: "lista", ficha } : { tipo: "no_existe" }),
      (e: unknown) => vigente && setEstado({ tipo: "error", mensaje: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      vigente = false;
    };
  }, [codigo, listo, mock, errorDatos, intento]);

  useEffect(() => {
    const anterior = document.title;
    document.title = estado.tipo === "lista" ? `Ficha para la familia · ${estado.ficha.barrio}` : "Ficha para la familia · Cauce";
    return () => {
      document.title = anterior;
    };
  }, [estado]);

  return (
    <main className="ficha-pagina" data-tema="claro">
      <div className="ficha-pagina__interior">
        {estado.tipo === "cargando" && <FichaEsqueleto />}

        {estado.tipo === "lista" && (
          <>
            <div className="ficha-pagina__acciones ui-no-imprimir">
              <Boton variante="primario" onClick={() => window.print()}>
                Imprimir
              </Boton>
            </div>
            <FichaHoja ficha={estado.ficha} enlace={enlaceFicha(estado.ficha.codigo)} />
          </>
        )}

        {estado.tipo === "no_existe" && (
          <div className="ficha ficha--centrada ui-aparecer" role="status">
            <Marca tamano={40} />
            <h1 className="ficha__titulo">No encontramos esta ficha</h1>
            <p className="ficha__sub">Revisa que el enlace esté completo. Si te lo entregaron impreso, escanea el código QR de nuevo o pide otra ficha a quien te la dio.</p>
          </div>
        )}

        {estado.tipo === "error" && (
          <div className="ficha ficha--centrada">
            <Marca tamano={40} />
            <h1 className="ficha__titulo">No pudimos abrir la ficha</h1>
            <Aviso tipo="error">{estado.mensaje}</Aviso>
            <Boton variante="primario" onClick={() => setIntento((n) => n + 1)}>
              Intentar de nuevo
            </Boton>
          </div>
        )}
      </div>
    </main>
  );
}
