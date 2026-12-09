// Código QR en SVG en línea: sin imágenes ni servicios externos. Va siempre negro sobre blanco, con su margen, en
// cualquier tema: un QR con colores del tema se puede dejar de leer.

import { useMemo } from "react";
import qrcode from "qrcode-generator";

const MARGEN = 4; // módulos en blanco alrededor, el mínimo que piden los lectores

/** Dibuja `texto` como QR. `etiqueta` es lo que lee un lector de pantalla (por ejemplo, "Código QR de la ficha"). */
export function CodigoQR({ texto, tamano = 176, etiqueta = "Código QR", correccion = "M" }: { texto: string; tamano?: number; etiqueta?: string; correccion?: "L" | "M" | "Q" | "H" }) {
  const { modulos, trazo } = useMemo(() => {
    const qr = qrcode(0, correccion);
    qr.addData(texto);
    qr.make();
    const n = qr.getModuleCount();
    // Un solo trazo: cada tramo seguido de módulos oscuros de una fila es un rectángulo.
    let d = "";
    for (let fila = 0; fila < n; fila++) {
      for (let col = 0; col < n; ) {
        if (!qr.isDark(fila, col)) {
          col++;
          continue;
        }
        const inicio = col;
        while (col < n && qr.isDark(fila, col)) col++;
        d += `M${inicio + MARGEN} ${fila + MARGEN}h${col - inicio}v1h-${col - inicio}z`;
      }
    }
    return { modulos: n, trazo: d };
  }, [texto, correccion]);
  const lado = modulos + 2 * MARGEN;
  return (
    <svg className="ui-qr" width={tamano} height={tamano} viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label={etiqueta} shapeRendering="crispEdges">
      <rect width={lado} height={lado} fill="#fff" />
      <path d={trazo} fill="#000" />
    </svg>
  );
}
