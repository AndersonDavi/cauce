// Lo que comparten los correos de la app (recuperación de la clave, invitación de un gestor): el escape, la marca con el
// logo y el marco "Papel" (fondo crema, tarjeta blanca y pie). Así todos se ven iguales y un cambio de estilo se hace
// una sola vez. El HTML usa tablas y estilos en línea, que es lo que respetan los clientes de correo.

export interface CorreoArmado {
  asunto: string;
  texto: string;
  html: string;
}

export const FUENTE = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const MONO = "'SF Mono',Consolas,'Roboto Mono',Menlo,monospace";

/** Lo que escribe cada quien (su nombre en el perfil) se escapa antes de ponerlo en el HTML. */
export function escapar(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * true si un cliente de correo puede pedir imágenes a esa dirección: no a localhost, ni a una IP del propio equipo o de
 * la red local, ni a algo que no sea http(s).
 */
export function esDireccionPublica(url: string): boolean {
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return false;
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "::1" || host === "0.0.0.0") return false;
  if (/^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host)) return false;
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe80:/.test(host)) return false;
  return true;
}

/** Logo en PNG desde la web publicada. Sin dirección pública, un cuadro en tinta con la inicial (no depende de imágenes). */
export function marca(urlWeb: string): string {
  const logo = esDireccionPublica(urlWeb)
    ? `<img src="${escapar(urlWeb)}/correo/logo.png" width="36" height="36" alt="Cauce" style="display:block;border:0;border-radius:8px;">`
    : `<div style="width:36px;height:36px;border-radius:8px;background:#09090b;color:#fafafa;font-family:${FUENTE};font-size:20px;line-height:36px;font-weight:700;text-align:center;">C</div>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;">${logo}</td>
<td style="vertical-align:middle;padding-left:10px;font-family:${FUENTE};font-size:18px;font-weight:700;color:#09090b;letter-spacing:-0.2px;">Cauce</td>
</tr></table>`;
}

export interface DatosMarco {
  /** Va en el <title>; se escapa aquí. */
  asunto: string;
  /** Texto oculto que el buzón muestra junto al asunto, antes de abrir el correo. Se escapa aquí. */
  previa: string;
  urlWeb: string;
  /** HTML de lo que va dentro de la tarjeta blanca (ya escapado por quien lo arma). */
  tarjeta: string;
  /** Líneas del pie, en HTML (ya escapadas); van separadas por <br>. */
  pie: string[];
}

/** El documento completo: marca arriba, la tarjeta blanca sobre el fondo crema y el pie en gris. */
export function marcoPapel({ asunto, previa, urlWeb, tarjeta, pie }: DatosMarco): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapar(asunto)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f3f1;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapar(previa)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f3f1;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
<tr><td style="padding:0 8px 20px 8px;">${marca(urlWeb)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid #ebe8e4;border-radius:18px;padding:36px 36px 32px 36px;font-family:${FUENTE};">
${tarjeta}
</td></tr>
<tr><td style="padding:20px 8px 0 8px;font-family:${FUENTE};font-size:12px;line-height:18px;color:#706c67;">
${pie.join("<br>\n")}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
