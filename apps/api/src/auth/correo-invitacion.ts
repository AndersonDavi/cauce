// Correo que recibe un gestor nuevo para elegir su clave: asunto, texto plano y HTML (formato "Papel", como el de
// recuperación). El texto plano es el de siempre, para quien no ve el HTML. En el HTML el enlace largo va en un botón
// y, debajo, en letra pequeña por si el botón no abre.

import { type CorreoArmado, FUENTE, escapar, marcoPapel } from "./correo-marco.js";

export interface DatosCorreoInvitacion {
  /** Nombre del gestor invitado. */
  nombre: string;
  /** Nombre de quien creó la cuenta. */
  por: string;
  /** El rol con su nombre para mostrar ("Funcionario de campo"), no la clave interna. */
  rol: string;
  /** Enlace con el token para elegir la clave. */
  enlace: string;
  /** Cuánto dura el enlace, en palabras ("48 horas"). */
  vigencia: string;
  /** Dirección de la web (URL_WEB). Si es pública, el logo sale de ahí; si no, la marca va sin imagen. */
  urlWeb: string;
}

const ASUNTO = "Tu cuenta en Cauce: elige tu clave";
const SI_NO_LO_ESPERABAS = "Si no esperabas este correo, ignóralo: sin el enlace nadie puede usar la cuenta.";

export function correoDeInvitacion({ nombre, por, rol, enlace, vigencia, urlWeb }: DatosCorreoInvitacion): CorreoArmado {
  const texto = [
    `Hola, ${nombre}:`,
    `${por} te creó una cuenta en Cauce con el rol ${rol}.`,
    `Para elegir tu clave y entrar, abre este enlace:\n${enlace}`,
    `El enlace vence en ${vigencia} y sirve una sola vez. Después ingresas con este correo y la clave que elijas.`,
    SI_NO_LO_ESPERABAS,
  ].join("\n\n");

  const href = escapar(enlace);
  // El botón es una tabla con el fondo en la celda (bgcolor): Outlook no pinta el fondo de un <a>, pero sí el de la celda.
  const tarjeta = `<h1 style="margin:0 0 12px 0;font-size:24px;line-height:32px;font-weight:700;color:#09090b;letter-spacing:-0.3px;">Te crearon una cuenta en Cauce</h1>
<p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#09090b;">Hola, ${escapar(nombre)}.</p>
<p style="margin:0 0 24px 0;font-size:15px;line-height:24px;color:#59544f;">${escapar(por)} te creó una cuenta en Cauce con el rol <strong style="color:#09090b;">${escapar(rol)}</strong>. Para entrar, elige tu clave: nadie más la conoce.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" style="background:#f5f3f1;border:1px solid #ebe8e4;border-radius:12px;padding:24px 12px 20px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="#09090b" style="background:#09090b;border-radius:10px;">
<a href="${href}" target="_blank" style="display:inline-block;padding:13px 28px;font-family:${FUENTE};font-size:15px;line-height:20px;font-weight:600;color:#fafafa;text-decoration:none;border-radius:10px;">Elegir mi clave</a>
</td></tr></table>
<div style="margin-top:12px;font-size:13px;line-height:18px;color:#706c67;">El enlace vence en <strong style="color:#09090b;">${escapar(vigencia)}</strong> · sirve una sola vez</div>
</td></tr></table>
<p style="margin:24px 0 0 0;font-size:13px;line-height:20px;color:#706c67;">Después ingresas con este correo y la clave que elijas.</p>
<p style="margin:12px 0 0 0;font-size:12px;line-height:18px;color:#706c67;">Si el botón no abre, copia este enlace en el navegador:<br><a href="${href}" target="_blank" style="color:#59544f;word-break:break-all;">${href}</a></p>`;

  const html = marcoPapel({
    asunto: ASUNTO,
    previa: `${por} te creó una cuenta en Cauce. Elige tu clave: el enlace vence en ${vigencia}.`,
    urlWeb,
    tarjeta,
    pie: [escapar(SI_NO_LO_ESPERABAS), "Cauce · Plan de prevención del riesgo", "Correo automático: no lo respondas."],
  });

  return { asunto: ASUNTO, texto, html };
}
