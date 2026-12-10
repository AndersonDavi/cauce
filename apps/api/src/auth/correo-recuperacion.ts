// Correo con el código para recuperar la clave: asunto, texto plano y HTML (formato "Papel", con los colores de la app).
//
// El código va en el asunto y en la primera frase ("Tu código de verificación de Cauce es 123456"): así Gmail en el
// celular lo reconoce y ofrece copiarlo desde la notificación. Va siempre en una sola pieza, nunca dígito por dígito, y
// es el único número del correo: los minutos y los intentos van en letras para no competir con él.
// El marco (marca, tarjeta y pie) es el mismo de los demás correos: correo-marco.ts.

import { type CorreoArmado, MONO, escapar, marcoPapel } from "./correo-marco.js";

export { type CorreoArmado, esDireccionPublica } from "./correo-marco.js";

export interface DatosCorreoRecuperacion {
  nombre: string;
  codigo: string;
  minutos: number;
  intentos: number;
  /** Dirección de la web (URL_WEB). Si es pública, el logo sale de ahí (/correo/logo.png); si no, la marca va sin imagen. */
  urlWeb: string;
}

const EN_LETRAS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince"];

/** 10 → "diez". Así el código es el único número del correo. Fuera de la tabla, en cifras. */
const enLetras = (n: number) => EN_LETRAS[n] ?? String(n);

export function correoDeRecuperacion({ nombre, codigo, minutos: m, intentos: i, urlWeb }: DatosCorreoRecuperacion): CorreoArmado {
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

  const tarjeta = `<h1 style="margin:0 0 12px 0;font-size:24px;line-height:32px;font-weight:700;color:#09090b;letter-spacing:-0.3px;">Recupera tu clave</h1>
<p style="margin:0 0 8px 0;font-size:15px;line-height:24px;color:#09090b;">Tu código de verificación de Cauce es <strong>${codigo}</strong>.</p>
<p style="margin:0 0 24px 0;font-size:15px;line-height:24px;color:#59544f;">Hola, ${escapar(nombre)}. Alguien pidió cambiar la clave de tu cuenta. Escribe el código en la pantalla de ingreso para elegir una clave nueva.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" style="background:#f5f3f1;border:1px solid #ebe8e4;border-radius:12px;padding:22px 12px;">
<div style="font-family:${MONO};font-size:36px;line-height:40px;font-weight:700;letter-spacing:12px;color:#09090b;padding-left:12px;">${codigo}</div>
<div style="margin-top:10px;font-size:13px;line-height:18px;color:#706c67;">Vence en <strong style="color:#09090b;">${minutos} minutos</strong> · sirve una sola vez</div>
</td></tr></table>
<p style="margin:24px 0 0 0;font-size:13px;line-height:20px;color:#706c67;">Si no fuiste tú, ignora este correo: tu clave sigue igual y nadie puede entrar sin el código. Después de ${intentos} intentos equivocados el código deja de servir.</p>`;

  const html = marcoPapel({
    asunto,
    previa: `${primera} Vence en ${minutos} minutos.`,
    urlWeb,
    tarjeta,
    pie: ["Cauce · Plan de prevención del riesgo", "Correo automático: no lo respondas. Nadie de Cauce te va a pedir este código."],
  });

  return { asunto, texto, html };
}
