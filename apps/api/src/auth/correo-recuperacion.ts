// Correo con el código para recuperar la clave: asunto, texto plano y HTML (formato "Papel", con los colores de la app).
//
// El código va en el asunto y en la primera frase ("Tu código de verificación de Cauce es 123456"): así Gmail en el
// celular lo reconoce y ofrece copiarlo desde la notificación. Va siempre en una sola pieza, nunca dígito por dígito, y
// es el único número del correo: los minutos y los intentos van en letras para no competir con él.
// El HTML usa tablas y estilos en línea, que es lo que respetan los clientes de correo.

export interface DatosCorreoRecuperacion {
  nombre: string;
  codigo: string;
  minutos: number;
  intentos: number;
  /** Dirección pública de la app; de ahí sale el logo (/correo/logo.png). null = la marca va sin imagen. */
  urlPublica: string | null;
}

export interface CorreoArmado {
  asunto: string;
  texto: string;
  html: string;
}

const FUENTE = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SF Mono',Consolas,'Roboto Mono',Menlo,monospace";

const EN_LETRAS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince"];

/** 10 → "diez". Así el código es el único número del correo. Fuera de la tabla, en cifras. */
const enLetras = (n: number) => EN_LETRAS[n] ?? String(n);

/** El nombre lo escribe cada quien en su perfil: se escapa antes de ponerlo en el HTML. */
function escapar(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Logo en PNG desde la app publicada. Sin dirección pública, un cuadro en tinta con la inicial (no depende de imágenes). */
function marca(urlPublica: string | null): string {
  const logo = urlPublica
    ? `<img src="${escapar(urlPublica)}/correo/logo.png" width="36" height="36" alt="Cauce" style="display:block;border:0;border-radius:8px;">`
    : `<div style="width:36px;height:36px;border-radius:8px;background:#09090b;color:#fafafa;font-family:${FUENTE};font-size:20px;line-height:36px;font-weight:700;text-align:center;">C</div>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;">${logo}</td>
<td style="vertical-align:middle;padding-left:10px;font-family:${FUENTE};font-size:18px;font-weight:700;color:#09090b;letter-spacing:-0.2px;">Cauce</td>
</tr></table>`;
}

export function correoDeRecuperacion({ nombre, codigo, minutos: m, intentos: i, urlPublica }: DatosCorreoRecuperacion): CorreoArmado {
  const minutos = enLetras(m);
  const intentos = enLetras(i);
  const primera = `Tu código de verificación de Cauce es ${codigo}.`;
  const asunto = `${codigo} es tu código de verificación de Cauce`;

  const texto = [
    primera,
    "",
    `Hola, ${nombre}. Alguien pidió cambiar la clave de tu cuenta. Escribe el código en la pantalla de ingreso para elegir una clave nueva.`,
    `Vence en ${minutos} minutos y sirve una sola vez.`,
    "",
    `Si no fuiste tú, ignora este correo: tu clave sigue igual y nadie puede entrar sin el código. Después de ${intentos} intentos equivocados el código deja de servir.`,
    "",
    "Cauce · Plan de prevención del riesgo",
    "Correo automático: no lo respondas. Nadie de Cauce te va a pedir este código.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapar(asunto)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f3f1;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${primera} Vence en ${minutos} minutos.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f3f1;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
<tr><td style="padding:0 8px 20px 8px;">${marca(urlPublica)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid #ebe8e4;border-radius:18px;padding:36px 36px 32px 36px;font-family:${FUENTE};">
<h1 style="margin:0 0 12px 0;font-size:24px;line-height:32px;font-weight:700;color:#09090b;letter-spacing:-0.3px;">Recupera tu clave</h1>
<p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#09090b;">Tu código de verificación de Cauce es <strong>${codigo}</strong>.</p>
<p style="margin:0 0 24px 0;font-size:15px;line-height:24px;color:#59544f;">Hola, ${escapar(nombre)}. Alguien pidió cambiar la clave de tu cuenta. Escribe el código en la pantalla de ingreso para elegir una clave nueva.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" style="background:#f5f3f1;border:1px solid #ebe8e4;border-radius:12px;padding:22px 12px;">
<div style="font-family:${MONO};font-size:36px;line-height:40px;font-weight:700;letter-spacing:12px;color:#09090b;padding-left:12px;">${codigo}</div>
<div style="margin-top:10px;font-size:13px;line-height:18px;color:#706c67;">Vence en <strong style="color:#09090b;">${minutos} minutos</strong> · sirve una sola vez</div>
</td></tr></table>
<p style="margin:24px 0 0 0;font-size:13px;line-height:20px;color:#706c67;">Si no fuiste tú, ignora este correo: tu clave sigue igual y nadie puede entrar sin el código. Después de ${intentos} intentos equivocados el código deja de servir.</p>
</td></tr>
<tr><td style="padding:20px 8px 0 8px;font-family:${FUENTE};font-size:12px;line-height:18px;color:#706c67;">
Cauce · Plan de prevención del riesgo<br>
Correo automático: no lo respondas. Nadie de Cauce te va a pedir este código.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { asunto, texto, html };
}
