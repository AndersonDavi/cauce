# Cauce

Plan de prevención del riesgo por zona. Reto "Territorio Previene", Hackatón Territorios Inteligentes (Barranquilla,
9 y 10 de diciembre de 2026).

Cauce limpia los datos de amenaza, inmuebles y hogares de un territorio, le da a cada inmueble un puntaje de riesgo
explicable de 0 a 100 y propone un plan de prevención por zona dentro de un presupuesto. Responde en pantalla:

- **¿Qué zonas atiendo primero, con qué medida y por qué?**
- **¿Cuántos inmuebles críticos bajarían de nivel si se ejecuta el plan?**

> Estado: en construcción durante el hackatón.

## Estructura

```
apps/web           Front: mapa, lista priorizada, simulador del plan, vista pública (React, Vite, MapLibre)
apps/api           Back: cargas y limpieza, roles, historial, notificaciones, IA local (Node, TypeScript, PostGIS)
packages/contrato  Tipos del dominio y rutas de la API que comparten front y back
packages/motor     Puntaje, niveles, plan y meta de reducción como funciones puras
data/sample        Sample sintético entregado por la organización (no se edita)
docs/              Datos, modelo, contrato, decisiones e integración
```

## Correr en local

Requiere Node 24 (`.nvmrc`).

```bash
npm install
npm run dev          # front en http://127.0.0.1:5173 con datos de ejemplo (VITE_API=mock)
npm test             # tests del motor
npm run typecheck
npm run mock         # regenera los datos de ejemplo desde data/sample
npm run resultados   # regenera data/resultados/resultados.csv con el motor
npm run plan         # regenera docs/plan-prevencion.md con el motor
```

Con `VITE_API=real` (ver `apps/web/.env.example`) el front llama a la API en `/api/v1`. Las instrucciones del back se
agregan cuando exista.

## Documentación

- [Plan de prevención por zona](docs/plan-prevencion.md): medida, inmuebles y personas que cubre cada zona, orden,
  justificación y meta, con el presupuesto por defecto ($10.000 M). En la app, "Imprimir plan" en la vista Plan lo
  genera con el presupuesto y los pesos que haya en pantalla.
- [Archivo de resultados](data/resultados/resultados.csv): `id_inmueble`, `puntaje`, `nivel` y `posicion` de los 910
  inmuebles, con los parámetros por defecto. Es igual a `GET /api/v1/resultados.csv` y al botón "Descargar CSV" de la
  lista de prioridad (este usa los pesos que haya en pantalla).
- [Datos y limpieza](docs/datos.md)
- [Modelo de riesgo](docs/modelo.md)
- [Contrato front-back](docs/contrato.md)
- [Decisiones](docs/decisiones.md)
- [Integración](docs/integracion.md)

## Créditos

- Datos: sample sintético del reto "Territorio Previene" (`data/sample/`). No representa ningún mapa oficial.
- Estilo visual inspirado en Paradero (MIT).

## Licencia

MIT.
