// Canal para suscribirse a las alertas de una zona. Con la Cloud API de Meta, Cauce solo puede escribirle a un número que
// le haya escrito antes: por eso la suscripción empieza en el teléfono de la persona, con un mensaje ya redactado al
// número de Cauce que dice qué zona quiere seguir. El número va en VITE_WHATSAPP_ALERTAS (con indicativo, solo dígitos o
// con espacios y +); sin él, el botón no aparece.

const NUMERO = String(import.meta.env.VITE_WHATSAPP_ALERTAS ?? "").replace(/[^\d]/g, "");

export const hayCanalWhatsapp = NUMERO.length >= 8;

/** Mensaje con el que la persona se suscribe: la zona va con su código para que el bot no tenga que adivinarla. */
export function mensajeSuscripcion(zona: { id_zona: string; nombre_zona: string } | null): string {
  return zona ? `Hola, Cauce. Quiero recibir las alertas de la zona ${zona.nombre_zona} (${zona.id_zona}).` : "Hola, Cauce. Quiero recibir las alertas de riesgo de Barranquilla.";
}

export function enlaceWhatsapp(zona: { id_zona: string; nombre_zona: string } | null): string {
  return `https://wa.me/${NUMERO}?text=${encodeURIComponent(mensajeSuscripcion(zona))}`;
}
