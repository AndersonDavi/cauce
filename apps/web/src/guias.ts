// Textos de la guía de uso de cada pantalla (el recorrido lo hace ui/guia.ts con driver.js). Cortos: qué es y para qué.

import type { PasoGuia } from "./ui";

export const GUIAS: Record<string, PasoGuia[]> = {
  territorio: [
    { titulo: "Bienvenido a Cauce", texto: "Aquí ves el riesgo de cada inmueble en zona de amenaza y armas el plan para bajarlo. Te muestro lo principal en unos pasos." },
    { elemento: '[aria-label="Sección"]', titulo: "Prioridad, plan y datos", texto: "Prioridad: los inmuebles del más urgente al menos urgente. Plan: con un presupuesto, qué zonas atender y cuántos críticos bajan («Imprimir plan» lo saca como documento). Datos: cómo se calcula." },
    { elemento: ".lista", titulo: "Lista de prioridad", texto: "Haz clic en un inmueble para ver por qué tiene su puntaje y generar la ficha para la familia. «Descargar CSV» baja los resultados: puntaje, nivel y posición de cada inmueble." },
    { elemento: ".mapa__controles", titulo: "Vista y capas", texto: "Cambia entre plano, 3D y satélite. En «Capas» eliges qué se ve: relieve, edificios, mapa de calor, zonas y cauces." },
    { elemento: ".mapa__leyendas", titulo: "Leyendas", texto: "Colores del nivel de riesgo y del tipo de amenaza." },
    { elemento: ".ui-asistente__boton", titulo: "Tino, el asistente", texto: "Pregúntale al plan en tus palabras: qué zonas atender primero, cuántos críticos bajan, cómo se calcula el riesgo." },
  ],
  cargas: [
    { elemento: '[data-guia="carga-conjuntos"]', titulo: "Qué datos cargas", texto: "Cinco conjuntos, cada uno con su versión vigente: la que usan el mapa, la lista y el plan." },
    { elemento: '[data-guia="carga-plantilla"]', titulo: "1. Prepara el archivo", texto: "Descarga la plantilla: trae las columnas que se esperan. Mayúsculas, tildes y separador no importan." },
    { elemento: '[data-guia="carga-modo"]', titulo: "2. Qué trae el archivo", texto: "«Todo el conjunto» reemplaza lo vigente (lo que falte se retira). «Solo cambios» suma o corrige sin retirar nada." },
    { elemento: '[data-guia="carga-subir"]', titulo: "3. Súbelo", texto: "Se limpia solo (repetidos, coordenadas invertidas, barrios mal escritos) y queda como una versión nueva." },
    { elemento: '[data-guia="carga-reporte"]', titulo: "Revisa y usa", texto: "Aquí ves qué se corrigió o marcó. La versión nueva no se usa hasta que pulses «Usar»; puedes volver a una anterior cuando quieras." },
  ],
  avisos: [
    { elemento: '[data-guia="avisos-politica"]', titulo: "Avisos con aprobación", texto: "Cuando la lluvia pasa el umbral de una zona, Cauce redacta el aviso y planeación lo aprueba. Si nadie lo revisa en 10 minutos, el aviso a la zona sale solo; si era falso, se aclara." },
    { elemento: '[data-guia="avisos-lista"]', titulo: "Borradores por aprobar", texto: "Cada uno es una zona con alerta. Elige uno para revisarlo." },
    { elemento: '[data-guia="avisos-borrador"]', titulo: "Revisa el mensaje", texto: "Corrige el texto si hace falta: abajo ves cómo llega por cada canal (SMS, WhatsApp…)." },
    { elemento: ".avisos__acciones", titulo: "Aprueba o descarta", texto: "Al aprobar queda registrado a tu nombre y la hora. Lo enviado y lo descartado queda en «Enviados»." },
  ],
  visitas: [
    { titulo: "Visitas de campo", texto: "Desde el celular: qué inmuebles visitar primero y qué viste en cada uno. Planeación ve todas las visitas." },
    { elemento: ".visitas__filtros", titulo: "Por visitar", texto: "Primero los de mayor riesgo, con los nunca visitados y las construcciones nuevas marcados. Filtra por zona." },
    { elemento: ".visitas__acciones", titulo: "Llega y registra", texto: "«Cómo llegar» abre la ruta en el mapa del celular. «Registrar visita» guarda el estado que viste y tus observaciones; sin señal, queda en el celular y se envía sola." },
  ],
};
