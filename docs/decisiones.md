# Decisiones

Formato: fecha, decisión y por qué. Lo más reciente arriba.

## 2026-12-09

- **Ingreso provisional.** Mientras no exista `POST /auth/login`, el ingreso acepta campos vacíos y guarda la sesión en
  el navegador; solo sirve para diseñar las vistas por rol.
- **Hexágonos de lejos, inmuebles de cerca (reemplaza al mapa de calor).** El mapa de calor se veía borroso y no
  distinguía la amenaza. Ahora los inmuebles se agrupan en hexágonos de ~190 m: color = nivel del puntaje medio y, en
  3D, altura = riesgo acumulado. La amenaza se lee por el borde y la etiqueta de cada zona. Desde el zoom ~14,3 se ven
  los inmuebles (en 3D, cajas con su área y sus pisos). La vista pública no muestra hexágonos.
- **Tres vistas del mapa: plano, 3D y satélite.** El 3D usa relieve real exagerado ×2,2, cielo y los edificios de OSM
  en gris para dar contexto urbano.
- **Nombre provisional "Cauce".** Se decide el nombre final más adelante; la marca y el fondo de flujo están en `src/ui`.
- **El navegador no recibe datos de hogares.** El motor simula pesos, cortes y medidas a partir de los factores A, Vf,
  Vs y E de cada resultado (`aplicarEfecto`, `reponderar`), así que en modo real el front solo necesita
  `/resultados`. En modo mock el navegador calcula con los hogares, haciendo de servidor.
- **Cortes de nivel 20 / 35 / 50, no 25 / 50 / 75.** El puntaje multiplica amenaza por vulnerabilidad; con cortes
  lineales nadie llega a crítico. Un corte c equivale a √(c/100) en ambos factores (crítico ≈ 0,71 en los dos).
- **Orden del plan en dos niveles.** Primero lo que baja inmuebles críticos (por millón invertido) y después lo que
  solo reduce el puntaje; si no, las medidas baratas de comunicación quedan siempre de primeras.
- **Limpieza del mock desechable.** `apps/web/scripts/generar-mock.ts` limpia el sample solo para el modo mock; cuando
  la carga del back esté lista, el mock se genera con ella.
- **Solo datos del sample.** Son sintéticos; cruzarlos con capas reales (Alcaldía, DANE, POT) no tiene sentido porque
  las zonas no existen. Los datos abiertos se usan solo para contexto o para el mapa base, y se citan.
- **Monorepo con npm workspaces y Node 24.** `apps/web` (React, Vite, MapLibre), `apps/api` (Node, TypeScript,
  Postgres con PostGIS), `packages/contrato` (tipos) y `packages/motor` (cálculo).
- **El motor es compartido.** El front simula en vivo y el back calcula los resultados oficiales con las mismas funciones.
- **Primero el contrato.** El front avanza con `VITE_API=mock` mientras el back implementa las mismas rutas.
- **IA local con QVAC.** Redacta textos a partir de datos ya calculados; los datos de hogares no salen del servidor.
  Sin QVAC, plantillas.
- **Cuatro roles:** consulta pública (solo agregados), planeación, campo y administrador de datos.
- **Cada carga es una versión** con su reporte de calidad; los resultados y planes apuntan a una carga.
- **Notificaciones:** correo y Telegram reales; SMS y WhatsApp simulados en una bandeja de salida.
- **Despliegue en tres capas:** servidor con Cloudflare Tunnel, front estático en Cloudflare Pages en modo mock y
  todo el stack en local.
