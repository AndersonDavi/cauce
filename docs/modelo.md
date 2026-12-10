# Modelo de riesgo (v1)

Marco de la Ley 1523 de 2012: el riesgo combina amenaza, exposición y vulnerabilidad. Implementado en
`packages/motor` (funciones puras, con tests); pesos, escalas y cortes son parámetros visibles.

```
R = 100 × A × (wf·Vf + ws·Vs) × E        wf + ws = 1, por defecto 0,5 / 0,5
```

Cada factor es un promedio ponderado de variables normalizadas a [0,1]. Cada variable queda como `Contribucion`
(valor, aporte y si el dato se imputó), que es lo que muestra el panel "por qué".

## Factores

**A, amenaza del sitio**

| Variable | Peso | Escala |
| --- | --- | --- |
| `nivel_amenaza` | 0,50 | alta 0,85 · media 0,55 · baja 0,25 |
| Cercanía según el tipo | 0,35 | Inundación: 1 − distancia al cauce / 300 m. Deslizamiento: (pendiente − 5 %) / 45 %. Incendio: 1 − distancia a la vegetación / 250 m |
| Historial de la zona | 0,15 | Emergencias de la zona / máximo de emergencias por zona (`eventos_historicos.csv`) |

**Vf, vulnerabilidad física** (los pesos se renormalizan si una variable no aplica)

| Variable | Peso | Escala |
| --- | --- | --- |
| `material_predominante` | 0,25 | Bloque/concreto 0,2 · Mixto 0,5 · Bahareque 0,7 · Madera 0,8 · Materiales recuperados 1 |
| `estado_estructural` | 0,25 | Bueno 0,1 · Regular 0,5 · Malo 1 |
| `tipo_ocupacion` | 0,15 | Informal 1 · Formal 0 |
| `tiene_alcantarillado` | 0,10 | No 1 · Sí 0 |
| `tiene_muro_contencion` | 0,10 | Solo deslizamiento: sin muro 1 · con muro 0 |
| `eventos_previos` | 0,10 | eventos / 3, máximo 1 |
| Construcción 2026 | 0,05 | Sin visita técnica 1 · con visita 0,5 · anterior 0 |

**Vs, vulnerabilidad social** (de los hogares del inmueble)

| Variable | Peso | Escala |
| --- | --- | --- |
| Dependientes | 0,30 | (menores de 5 + adultos mayores + personas con discapacidad) / personas, sobre 0,6 |
| `grupo_sisben` | 0,25 | El peor de sus hogares: A 1 · B 0,75 · Sin encuesta 0,5 · C 0,4 · D 0,15 |
| `tenencia` | 0,15 | La peor: posesión sin título 1 · arriendo 0,6 · familiar/cedida 0,5 · propia 0,2 |
| `num_personas` | 0,15 | personas / 10, máximo 1 |
| `estrato` | 0,15 | 1 → 1 · 2 → 0,6 · 3 → 0,3 |

**E, exposición:** 1 si el inmueble está habitado; 0,5 si no tiene residentes (solo bienes); 0 si se reubica.

## Niveles

| Nivel | Puntaje | Lectura |
| --- | --- | --- |
| Crítico | ≥ 50 | Amenaza y vulnerabilidad ambas cerca de 0,71 o más |
| Alto | 35-49 | Ambas cerca de 0,59 |
| Medio | 20-34 | Ambas cerca de 0,45 |
| Bajo | < 20 | |

Como R multiplica amenaza por vulnerabilidad, un corte c equivale a √(c/100) en los dos factores a la vez. Con cortes
lineales (25/50/75) ningún inmueble del sample llega a crítico, porque exigiría amenaza y vulnerabilidad de 0,87 al
tiempo. Resultado con el sample: 109 críticos, 283 altos, 341 medios y 177 bajos.

## Medidas (reglas en orden; gana la primera que aplica)

| Regla | Cuándo | Medida | Efecto modelado | Costo |
| --- | --- | --- | --- | --- |
| R1 | Riesgo alto o crítico, deslizamiento con amenaza alta y Vf ≥ 0,6 | Reubicar | E → 0 | $135 M por vivienda |
| R2 | Riesgo alto o crítico, inundación alta o a ≤ 100 m del cauce | Mitigar con obra (canalización) | A × 0,5 | $18 M/m; 4 m por inmueble, mínimo 100 m, máximo el largo del cauce |
| R3 | Riesgo alto o crítico, deslizamiento | Mitigar con obra (muro y drenaje) | A × 0,5 | 10 m por inmueble × ($3,2 M + $0,65 M) |
| R4 | Riesgo alto o crítico, incendio con amenaza alta o vegetación a ≤ 100 m | Mitigar con obra (cortafuego) | A × 0,5 | $4,5 M/ha del polígono de amenaza alta |
| R5 | Riesgo alto o crítico con Vf ≥ 0,5 | Mitigar con mejoramiento | Vf × 0,5 | $28 M por vivienda |
| R6 | Riesgo alto o crítico (resto), o construcción nueva | Vigilar y controlar la ocupación | Vf × 0,8 | Visita técnica $350 mil |
| R7 | Riesgo medio con Vs ≥ 0,6 | Comunicar a las familias | Vs × 0,8 | $100 mil por hogar (supuesto propio) |

Costos de `costos_referencia.csv` (ficticios). Los metros de obra por inmueble y el costo de comunicación son supuestos
propios, editables.

**Mitigar o reubicar.** En cada grupo de mitigar o reubicar se simula también la otra opción sobre los mismos inmuebles
(reubicar si se eligió mitigar; mitigar con obra si se eligió reubicar), con su costo y los críticos que bajarían. La
conclusión dice por qué se queda la elegida: logra lo mismo por menos, protege a más familias o, en R1, que una obra no
garantiza la seguridad de una vivienda frágil en ladera con amenaza alta. Se ve en el plan y en
[plan-prevencion.md](plan-prevencion.md).

## Orden y meta

1. Los inmuebles con medida se agrupan por zona y medida.
2. Cada grupo se simula con su efecto. Beneficio = Σ (1 + 0,5 × personas vulnerables) por cada inmueble crítico que
   baja de nivel.
3. Orden: primero los grupos que bajan críticos, por beneficio por millón invertido; después los que solo reducen el
   puntaje, por reducción por millón.
4. Selección: de los grupos que bajan críticos se ejecuta la combinación que más beneficio suma sin pasar el
   presupuesto (mochila 0/1, exacta en millones de pesos). Con lo que sobra, los que solo reducen el puntaje, en su
   orden. Llenar el presupuesto en el orden del punto 3 (greedy) puede dejar fuera un grupo grande que rendía más que
   varios pequeños juntos: con el sample, con $2.500 M bajaban 16 críticos en vez de 20.
5. Meta: se recalcula todo con las medidas ejecutadas y se cuentan los críticos que bajan, sus personas y sus vulnerables.

Con el sample, atender todo cuesta unos $25.800 M y baja los 109 críticos (622 personas). Con el presupuesto por
defecto de $10.000 M bajan 61.

Pendiente: validar contra `eventos_historicos.csv` (las zonas con más emergencias deberían concentrar críticos).
