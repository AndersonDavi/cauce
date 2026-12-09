# Modelo de riesgo (borrador v0)

Marco de la Ley 1523 de 2012: el riesgo combina amenaza, exposición y vulnerabilidad. Pesos visibles y editables.

```
R = 100 × A × (wf·Vf + ws·Vs) × E        wf + ws = 1, por defecto 0,5 / 0,5
```

| Factor | Rango | Variables |
| --- | --- | --- |
| A, amenaza del sitio | [0,1] | `nivel_amenaza` (alta, media, baja), ajustado por `distancia_cauce_m` (inundación), `pendiente_terreno_pct` (deslizamiento), `distancia_vegetacion_m` (incendio) y la frecuencia de eventos de la zona |
| Vf, vulnerabilidad física | [0,1] | `material_predominante`, `estado_estructural`, `tipo_ocupacion`, `tiene_alcantarillado`, `tiene_muro_contencion`, `eventos_previos`, construcción 2026 sin visita |
| Vs, vulnerabilidad social | [0,1] | De los hogares: `menores_5`, `adultos_mayores`, `personas_discapacidad`, `grupo_sisben` (A y B pesan más), `tenencia` (posesión sin título pesa más), `num_personas` |
| E, exposición | {0,1} | 1 si el inmueble está ocupado; 0 si se reubica |

Niveles: Bajo < 25, Medio 25-49, Alto 50-74, Crítico ≥ 75 (`cortes` en `ParametrosModelo`).

Cada inmueble guarda sus `contribuciones`: qué variable subió el puntaje, cuánto y si el dato se imputó.

## Medidas y efectos (supuestos editables)

| Medida | Cuándo | Efecto modelado | Costo de referencia (ficticio) |
| --- | --- | --- | --- |
| Reubicar | Deslizamiento con amenaza alta y Vf alta | E → 0 | $135 M por vivienda |
| Mitigar con obra | Inundación alta cerca del cauce, deslizamiento medio, zona de incendio | A × 0,5 | Canalización $18 M/m, muro $3,2 M/m, drenaje $650 mil/m, cortafuego $4,5 M/ha |
| Mitigar con mejoramiento | Vf alta con amenaza media | Vf × 0,5 | $28 M por vivienda |
| Vigilar y controlar la ocupación | Construcciones 2026, inmuebles sin visita, amenaza media con Vf baja o media | Vf × 0,8 | Visita técnica $350 mil |
| Comunicar a las familias | Vs alta con amenaza baja o media | Vs × 0,8 | Simulacro y mensajes |

Orden de intervención: prioridad = (inmuebles críticos que bajan de nivel, ponderados por personas vulnerables) / costo,
greedy dentro del presupuesto.

Meta de reducción: se recalcula el puntaje con las medidas aplicadas y se cuentan los inmuebles críticos y las personas
(menores de 5, adultos mayores, personas con discapacidad) que bajan de nivel.

Pendiente: normalización exacta de cada variable y validación contra `eventos_historicos.csv`.
