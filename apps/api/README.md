# apps/api

Back de Cauce: cargas de CSV o XLSX con limpieza y reporte de calidad, versiones e historial, roles y sesión, cálculo
oficial con `@cauce/motor`, plan y aprobación, alertas por lluvia, notificaciones, auditoría y redacción con IA local
(QVAC).

Stack: Node 24, TypeScript, Hono o Fastify, Drizzle, Postgres con PostGIS. Rutas y tipos en `@cauce/contrato`.

Secretos solo por variables de entorno (`.env`, nunca en el repo); `.env.example` lista los nombres.
