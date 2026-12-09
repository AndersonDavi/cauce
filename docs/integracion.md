# Documento de integración (borrador)

Máximo 3 páginas en la entrega. Esqueleto por completar el día 2.

## 1. Sistemas institucionales
- Catastro: `codigo_predial` como llave; los inmuebles informales no tienen predio.
- SISBÉN: `grupo_sisben` por hogar; integración por consulta autorizada, nunca copia masiva.
- POT: zonas de amenaza como capas GeoJSON; reemplazables por las oficiales.
- Sistemas de atención de emergencias: eventos históricos y alertas por zona.

## 2. Formatos y estándares
- GeoJSON (RFC 7946) en EPSG:4326, API REST documentada, CSV del archivo de resultados.

## 3. Actualización de datos
- Cargas versionadas con reporte de calidad e historial de diferencias.

## 4. Canales de notificación
- Correo y Telegram reales; SMS, WhatsApp y llamadas por proveedor intercambiable.

## 5. Protección de datos personales (Ley 1581 de 2012)
- Roles, minimización, vista pública solo agregada, consentimiento (`acepta_notificaciones`), IA local.

## 6. Costos y operación
- Pendiente: costo del servidor propio frente a la nube, mantenimiento y equipo necesario.
