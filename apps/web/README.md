# apps/web

Front de Cauce: mapa con zonas e inmuebles, lista priorizada con filtros, panel "por qué" de cada inmueble, simulador
del plan por zona, vista pública agregada y alertas por lluvia.

Stack: Vite, React, TypeScript, MapLibre GL JS, Turf. Componentes y estilos reutilizables en `src/ui/`.

Con `VITE_API=mock` responde las rutas de `@cauce/contrato` con datos de ejemplo; sin esa variable llama a la API.
