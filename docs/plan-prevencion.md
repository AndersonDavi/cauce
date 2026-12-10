# Plan de prevención del riesgo por zona

Generado con Cauce el 9 de diciembre de 2026 a partir de la carga carga-001 (sample del reto). Se regenera con `npm run plan`.

## Meta

- **61 de 109 inmuebles críticos bajan de nivel** (−56 %); quedan 48.
- **371 personas salen de riesgo crítico**: 78 menores de 5 años, 51 adultos mayores y 7 personas con discapacidad.
- Se invierten **$9.975 M** de un presupuesto de $10.000 M, en 14 zonas.

## Supuestos

- Presupuesto: $10.000 M.
- Pesos del modelo: vulnerabilidad física 50 % y social 50 %.
- Orden: primero las medidas que bajan inmuebles críticos, por beneficio por millón invertido (cada crítico que baja vale más si hay menores, adultos mayores o personas con discapacidad); después, las que solo alivian el riesgo. Con el presupuesto se ejecuta la combinación de medidas que más beneficio suma (aunque deje fuera alguna de más arriba en la fila) y, con lo que sobra, las que solo alivian.
- Costos de referencia del sample (costos_referencia.csv) por unidad de cada medida.
- Efecto simulado de cada medida: reubicar quita la exposición; la obra baja la amenaza a la mitad; el mejoramiento, la vulnerabilidad física a la mitad; vigilar y comunicar la reducen un 20 %.

## Zonas que se atienden, en orden

| # | Zona | Medida | Inmuebles | Personas | Menores 5 / mayores / discapacidad | Costo | Críticos que bajan |
| ---: | --- | --- | ---: | ---: | :---: | ---: | ---: |
| 1 | Cobertura vegetal Villa Linda (ZF-01) | Mitigar con obra | 12 | 57 | 11 / 7 / 0 | $77 M | 3 |
| 2 | Ladera Alto Bonito (ZD-01) | Mitigar con obra | 21 | 120 | 23 / 19 / 4 | $809 M | 4 |
| 3 | Inundación ribereña Las Garzas (ZI-07) | Mitigar con obra | 33 | 178 | 30 / 28 / 4 | $2.376 M | 17 |
| 4 | Ladera Los Pinos - La Colina (ZD-03) | Reubicar | 4 | 14 | 5 / 3 / 0 | $540 M | 3 |
| 5 | Ladera Alto Bonito (ZD-01) | Reubicar | 9 | 56 | 7 / 5 / 1 | $1.215 M | 8 |
| 6 | Inundación San Isidro - La Esperanza (ZI-01) | Mitigar con obra | 47 | 292 | 71 / 32 / 4 | $3.384 M | 17 |
| 7 | Ladera Las Palmas (ZD-05) | Reubicar | 5 | 21 | 3 / 2 / 0 | $675 M | 5 |
| 12 | Ladera Loma Verde (ZD-02) | Reubicar | 6 | 30 | 4 / 3 / 0 | $810 M | 4 |
| 19 | Inundación El Carmen - El Centro (ZI-02) | Comunicar a las familias | 12 | 59 | 18 / 7 / 2 | $1,4 M | — |
| 20 | Inundación Puerto Nuevo (ZI-06) | Comunicar a las familias | 13 | 63 | 11 / 12 / 0 | $1,5 M | — |
| 21 | Inundación ribereña Las Garzas (ZI-07) | Comunicar a las familias | 7 | 26 | 9 / 2 / 2 | $800.000 | — |
| 22 | Ladera Las Palmas (ZD-05) | Comunicar a las familias | 14 | 62 | 13 / 6 / 2 | $1,7 M | — |
| 23 | Inundación San Isidro - La Esperanza (ZI-01) | Comunicar a las familias | 16 | 97 | 23 / 16 / 1 | $2,5 M | — |
| 24 | Inundación Los Almendros - Brisas del Sur (ZI-04) | Comunicar a las familias | 20 | 124 | 34 / 11 / 3 | $3,3 M | — |
| 25 | Ladera Alto Bonito (ZD-01) | Comunicar a las familias | 13 | 65 | 14 / 11 / 2 | $1,8 M | — |
| 26 | Cobertura vegetal Villa Linda (ZF-01) | Comunicar a las familias | 7 | 47 | 9 / 3 / 1 | $1,3 M | — |
| 27 | Inundación Villa Paraíso - El Porvenir (ZI-05) | Comunicar a las familias | 13 | 107 | 21 / 11 / 0 | $2,6 M | — |
| 28 | Cobertura vegetal Humedal Norte (ZF-02) | Comunicar a las familias | 6 | 32 | 9 / 2 / 0 | $800.000 | — |
| 29 | Ladera Nueva Vida - El Mirador (ZD-04) | Comunicar a las familias | 14 | 104 | 23 / 6 / 5 | $2,3 M | — |
| 30 | Ladera Los Pinos - La Colina (ZD-03) | Comunicar a las familias | 11 | 58 | 14 / 5 / 5 | $1,8 M | — |
| 31 | Ladera Loma Verde (ZD-02) | Comunicar a las familias | 22 | 125 | 32 / 8 / 2 | $3,8 M | — |
| 32 | Inundación Santa Inés - San Rafael (ZI-03) | Comunicar a las familias | 7 | 57 | 10 / 8 / 0 | $1,5 M | — |
| 33 | Inundación El Carmen - El Centro (ZI-02) | Vigilar y controlar la ocupación | 2 | 10 | 3 / 0 / 1 | $700.000 | — |
| 34 | Ladera Los Pinos - La Colina (ZD-03) | Vigilar y controlar la ocupación | 4 | 28 | 3 / 2 / 1 | $1,4 M | — |
| 35 | Inundación San Isidro - La Esperanza (ZI-01) | Vigilar y controlar la ocupación | 2 | 3 | 0 / 1 / 0 | $700.000 | — |
| 36 | Cobertura vegetal Villa Linda (ZF-01) | Vigilar y controlar la ocupación | 2 | 13 | 2 / 3 / 0 | $700.000 | — |
| 37 | Ladera Alto Bonito (ZD-01) | Vigilar y controlar la ocupación | 2 | 6 | 3 / 0 / 0 | $700.000 | — |
| 38 | Ladera Loma Verde (ZD-02) | Vigilar y controlar la ocupación | 1 | 5 | 0 / 0 / 0 | $350.000 | — |
| 39 | Inundación Los Almendros - Brisas del Sur (ZI-04) | Vigilar y controlar la ocupación | 1 | 10 | 3 / 0 / 1 | $350.000 | — |
| 40 | Inundación Puerto Nuevo (ZI-06) | Vigilar y controlar la ocupación | 1 | 9 | 1 / 1 / 0 | $350.000 | — |
| 41 | Inundación Villa Paraíso - El Porvenir (ZI-05) | Vigilar y controlar la ocupación | 1 | 8 | 5 / 1 / 1 | $350.000 | — |
| 42 | Ladera Nueva Vida - El Mirador (ZD-04) | Vigilar y controlar la ocupación | 1 | 0 | 0 / 0 / 0 | $350.000 | — |
| 44 | Inundación Santa Inés - San Rafael (ZI-03) | Vigilar y controlar la ocupación | 1 | 0 | 0 / 0 / 0 | $350.000 | — |
| 47 | Cobertura vegetal Villa Linda (ZF-01) | Mitigar con mejoramiento | 2 | 8 | 4 / 0 / 0 | $56 M | — |

## Fuera del presupuesto

| # | Zona | Medida | Inmuebles | Personas | Menores 5 / mayores / discapacidad | Costo | Críticos que bajan |
| ---: | --- | --- | ---: | ---: | :---: | ---: | ---: |
| 8 | Inundación Villa Paraíso - El Porvenir (ZI-05) | Mitigar con mejoramiento | 7 | 43 | 10 / 2 / 1 | $196 M | 1 |
| 9 | Inundación Villa Paraíso - El Porvenir (ZI-05) | Mitigar con obra | 41 | 227 | 38 / 27 / 2 | $2.952 M | 13 |
| 10 | Inundación Los Almendros - Brisas del Sur (ZI-04) | Mitigar con obra | 37 | 186 | 35 / 20 / 8 | $2.664 M | 13 |
| 11 | Ladera Nueva Vida - El Mirador (ZD-04) | Reubicar | 8 | 37 | 7 / 2 / 0 | $1.080 M | 6 |
| 13 | Inundación El Carmen - El Centro (ZI-02) | Mitigar con obra | 13 | 61 | 15 / 2 / 2 | $1.800 M | 5 |
| 14 | Inundación Santa Inés - San Rafael (ZI-03) | Mitigar con obra | 20 | 114 | 23 / 12 / 0 | $1.800 M | 5 |
| 15 | Ladera Las Palmas (ZD-05) | Mitigar con obra | 10 | 42 | 8 / 3 / 2 | $385 M | 1 |
| 16 | Ladera Loma Verde (ZD-02) | Mitigar con obra | 15 | 53 | 10 / 6 / 1 | $578 M | 1 |
| 17 | Ladera Nueva Vida - El Mirador (ZD-04) | Mitigar con obra | 24 | 125 | 34 / 9 / 2 | $924 M | 1 |
| 18 | Inundación Puerto Nuevo (ZI-06) | Mitigar con obra | 18 | 117 | 25 / 9 / 1 | $1.800 M | 2 |
| 43 | Cobertura vegetal Humedal Norte (ZF-02) | Mitigar con obra | 8 | 37 | 9 / 2 / 3 | $101 M | — |
| 45 | Ladera Los Pinos - La Colina (ZD-03) | Mitigar con obra | 26 | 145 | 27 / 18 / 4 | $1.001 M | — |
| 46 | Inundación ribereña Las Garzas (ZI-07) | Mitigar con mejoramiento | 4 | 17 | 5 / 2 / 0 | $112 M | — |
| 48 | Inundación Los Almendros - Brisas del Sur (ZI-04) | Mitigar con mejoramiento | 5 | 31 | 4 / 3 / 2 | $140 M | — |
| 49 | Inundación San Isidro - La Esperanza (ZI-01) | Mitigar con mejoramiento | 6 | 29 | 9 / 1 / 1 | $168 M | — |
| 50 | Inundación Santa Inés - San Rafael (ZI-03) | Mitigar con mejoramiento | 2 | 13 | 1 / 1 / 0 | $56 M | — |
| 51 | Inundación El Carmen - El Centro (ZI-02) | Mitigar con mejoramiento | 2 | 11 | 3 / 1 / 0 | $56 M | — |
| 52 | Cobertura vegetal Humedal Norte (ZF-02) | Mitigar con mejoramiento | 1 | 9 | 4 / 1 / 0 | $28 M | — |

## Mitigar o reubicar

Para cada grupo con inmuebles críticos se compara la medida elegida con la otra opción sobre los mismos inmuebles: su costo y cuántos críticos bajarían.

| # | Zona | Elegida | Alternativa | Por qué |
| ---: | --- | --- | --- | --- |
| 1 | Cobertura vegetal Villa Linda (ZF-01) | Mitigar con obra: $77 M, bajan 3 de 3 | Reubicar: $1.620 M, bajan 3 de 3 | Reubicar bajaría los mismos 3 críticos, pero costaría $1.543 M más: mitigar con obra logra lo mismo por menos. |
| 2 | Ladera Alto Bonito (ZD-01) | Mitigar con obra: $809 M, bajan 4 de 4 | Reubicar: $2.835 M, bajan 4 de 4 | Reubicar bajaría los mismos 4 críticos, pero costaría $2.027 M más: mitigar con obra logra lo mismo por menos. |
| 3 | Inundación ribereña Las Garzas (ZI-07) | Mitigar con obra: $2.376 M, bajan 17 de 17 | Reubicar: $4.455 M, bajan 17 de 17 | Reubicar bajaría los mismos 17 críticos, pero costaría $2.079 M más: mitigar con obra logra lo mismo por menos. |
| 4 | Ladera Los Pinos - La Colina (ZD-03) | Reubicar: $540 M, bajan 3 de 3 | Mitigar con obra: $154 M, bajan 3 de 3 | Mitigar con obra costaría $386 M menos y en el modelo bajaría los mismos 3 críticos, pero se mantiene reubicar: en ladera con amenaza alta y vivienda frágil una obra no garantiza que la casa resista (regla R1). |
| 5 | Ladera Alto Bonito (ZD-01) | Reubicar: $1.215 M, bajan 8 de 8 | Mitigar con obra: $347 M, bajan 8 de 8 | Mitigar con obra costaría $869 M menos y en el modelo bajaría los mismos 8 críticos, pero se mantiene reubicar: en ladera con amenaza alta y vivienda frágil una obra no garantiza que la casa resista (regla R1). |
| 6 | Inundación San Isidro - La Esperanza (ZI-01) | Mitigar con obra: $3.384 M, bajan 17 de 17 | Reubicar: $6.345 M, bajan 17 de 17 | Reubicar bajaría los mismos 17 críticos, pero costaría $2.961 M más: mitigar con obra logra lo mismo por menos. |
| 7 | Ladera Las Palmas (ZD-05) | Reubicar: $675 M, bajan 5 de 5 | Mitigar con obra: $193 M, bajan 5 de 5 | Mitigar con obra costaría $483 M menos y en el modelo bajaría los mismos 5 críticos, pero se mantiene reubicar: en ladera con amenaza alta y vivienda frágil una obra no garantiza que la casa resista (regla R1). |
| 8 | Inundación Villa Paraíso - El Porvenir (ZI-05) | Mitigar con mejoramiento: $196 M, bajan 1 de 1 | Reubicar: $945 M, bajan 1 de 1 | Reubicar bajaría el mismo inmueble crítico, pero costaría $749 M más: mitigar con mejoramiento logra lo mismo por menos. |
| 9 | Inundación Villa Paraíso - El Porvenir (ZI-05) | Mitigar con obra: $2.952 M, bajan 13 de 13 | Reubicar: $5.535 M, bajan 13 de 13 | Reubicar bajaría los mismos 13 críticos, pero costaría $2.583 M más: mitigar con obra logra lo mismo por menos. |
| 10 | Inundación Los Almendros - Brisas del Sur (ZI-04) | Mitigar con obra: $2.664 M, bajan 13 de 13 | Reubicar: $4.995 M, bajan 13 de 13 | Reubicar bajaría los mismos 13 críticos, pero costaría $2.331 M más: mitigar con obra logra lo mismo por menos. |
| 11 | Ladera Nueva Vida - El Mirador (ZD-04) | Reubicar: $1.080 M, bajan 6 de 6 | Mitigar con obra: $308 M, bajan 6 de 6 | Mitigar con obra costaría $772 M menos y en el modelo bajaría los mismos 6 críticos, pero se mantiene reubicar: en ladera con amenaza alta y vivienda frágil una obra no garantiza que la casa resista (regla R1). |
| 12 | Ladera Loma Verde (ZD-02) | Reubicar: $810 M, bajan 4 de 4 | Mitigar con obra: $231 M, bajan 4 de 4 | Mitigar con obra costaría $579 M menos y en el modelo bajaría los mismos 4 críticos, pero se mantiene reubicar: en ladera con amenaza alta y vivienda frágil una obra no garantiza que la casa resista (regla R1). |
| 13 | Inundación El Carmen - El Centro (ZI-02) | Mitigar con obra: $1.800 M, bajan 5 de 5 | Reubicar: $1.755 M, bajan 5 de 5 | Reubicar costaría apenas $45 M menos para el mismo efecto, pero se prefiere mitigar con obra: no saca a las familias de su barrio y la obra protege el tramo entero, no solo estas viviendas. |
| 14 | Inundación Santa Inés - San Rafael (ZI-03) | Mitigar con obra: $1.800 M, bajan 5 de 5 | Reubicar: $2.700 M, bajan 5 de 5 | Reubicar bajaría los mismos 5 críticos, pero costaría $900 M más: mitigar con obra logra lo mismo por menos. |
| 15 | Ladera Las Palmas (ZD-05) | Mitigar con obra: $385 M, bajan 1 de 1 | Reubicar: $1.350 M, bajan 1 de 1 | Reubicar bajaría el mismo inmueble crítico, pero costaría $965 M más: mitigar con obra logra lo mismo por menos. |
| 16 | Ladera Loma Verde (ZD-02) | Mitigar con obra: $578 M, bajan 1 de 1 | Reubicar: $2.025 M, bajan 1 de 1 | Reubicar bajaría el mismo inmueble crítico, pero costaría $1.448 M más: mitigar con obra logra lo mismo por menos. |
| 17 | Ladera Nueva Vida - El Mirador (ZD-04) | Mitigar con obra: $924 M, bajan 1 de 1 | Reubicar: $3.240 M, bajan 1 de 1 | Reubicar bajaría el mismo inmueble crítico, pero costaría $2.316 M más: mitigar con obra logra lo mismo por menos. |
| 18 | Inundación Puerto Nuevo (ZI-06) | Mitigar con obra: $1.800 M, bajan 2 de 2 | Reubicar: $2.430 M, bajan 2 de 2 | Reubicar bajaría los mismos 2 críticos, pero costaría $630 M más: mitigar con obra logra lo mismo por menos. |

## Por qué, zona por zona

1. **Cobertura vegetal Villa Linda, mitigar con obra.** Mitigar con obra en Cobertura vegetal Villa Linda: 12 inmuebles, 57 personas (11 menores de 5, 7 adultos mayores y 0 con discapacidad). Vegetación a menos de 100 m o amenaza alta: franja cortafuego. 3 de 3 inmuebles críticos bajan de nivel. Costo estimado $77 M.
2. **Ladera Alto Bonito, mitigar con obra.** Mitigar con obra en Ladera Alto Bonito: 21 inmuebles, 120 personas (23 menores de 5, 19 adultos mayores y 4 con discapacidad). Deslizamiento en riesgo alto: muro de contención y drenaje. 4 de 4 inmuebles críticos bajan de nivel. Costo estimado $809 M.
3. **Inundación ribereña Las Garzas, mitigar con obra.** Mitigar con obra en Inundación ribereña Las Garzas: 33 inmuebles, 178 personas (30 menores de 5, 28 adultos mayores y 4 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 17 de 17 inmuebles críticos bajan de nivel. Costo estimado $2.376 M.
4. **Ladera Los Pinos - La Colina, reubicar.** Reubicar en Ladera Los Pinos - La Colina: 4 inmuebles, 14 personas (5 menores de 5, 3 adultos mayores y 0 con discapacidad). Deslizamiento con amenaza alta y vivienda frágil (Vf ≥ 0,6): no se puede mitigar. 3 de 3 inmuebles críticos bajan de nivel. Costo estimado $540 M.
5. **Ladera Alto Bonito, reubicar.** Reubicar en Ladera Alto Bonito: 9 inmuebles, 56 personas (7 menores de 5, 5 adultos mayores y 1 con discapacidad). Deslizamiento con amenaza alta y vivienda frágil (Vf ≥ 0,6): no se puede mitigar. 8 de 8 inmuebles críticos bajan de nivel. Costo estimado $1.215 M.
6. **Inundación San Isidro - La Esperanza, mitigar con obra.** Mitigar con obra en Inundación San Isidro - La Esperanza: 47 inmuebles, 292 personas (71 menores de 5, 32 adultos mayores y 4 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 17 de 17 inmuebles críticos bajan de nivel. Costo estimado $3.384 M.
7. **Ladera Las Palmas, reubicar.** Reubicar en Ladera Las Palmas: 5 inmuebles, 21 personas (3 menores de 5, 2 adultos mayores y 0 con discapacidad). Deslizamiento con amenaza alta y vivienda frágil (Vf ≥ 0,6): no se puede mitigar. 5 de 5 inmuebles críticos bajan de nivel. Costo estimado $675 M.
8. **Inundación Villa Paraíso - El Porvenir, mitigar con mejoramiento.** Mitigar con mejoramiento en Inundación Villa Paraíso - El Porvenir: 7 inmuebles, 43 personas (10 menores de 5, 2 adultos mayores y 1 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. 1 de 1 inmuebles críticos bajan de nivel. Costo estimado $196 M. *(No cabe en el presupuesto.)*
9. **Inundación Villa Paraíso - El Porvenir, mitigar con obra.** Mitigar con obra en Inundación Villa Paraíso - El Porvenir: 41 inmuebles, 227 personas (38 menores de 5, 27 adultos mayores y 2 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 13 de 13 inmuebles críticos bajan de nivel. Costo estimado $2.952 M. *(No cabe en el presupuesto.)*
10. **Inundación Los Almendros - Brisas del Sur, mitigar con obra.** Mitigar con obra en Inundación Los Almendros - Brisas del Sur: 37 inmuebles, 186 personas (35 menores de 5, 20 adultos mayores y 8 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 13 de 13 inmuebles críticos bajan de nivel. Costo estimado $2.664 M. *(No cabe en el presupuesto.)*
11. **Ladera Nueva Vida - El Mirador, reubicar.** Reubicar en Ladera Nueva Vida - El Mirador: 8 inmuebles, 37 personas (7 menores de 5, 2 adultos mayores y 0 con discapacidad). Deslizamiento con amenaza alta y vivienda frágil (Vf ≥ 0,6): no se puede mitigar. 6 de 6 inmuebles críticos bajan de nivel. Costo estimado $1.080 M. *(No cabe en el presupuesto.)*
12. **Ladera Loma Verde, reubicar.** Reubicar en Ladera Loma Verde: 6 inmuebles, 30 personas (4 menores de 5, 3 adultos mayores y 0 con discapacidad). Deslizamiento con amenaza alta y vivienda frágil (Vf ≥ 0,6): no se puede mitigar. 4 de 4 inmuebles críticos bajan de nivel. Costo estimado $810 M.
13. **Inundación El Carmen - El Centro, mitigar con obra.** Mitigar con obra en Inundación El Carmen - El Centro: 13 inmuebles, 61 personas (15 menores de 5, 2 adultos mayores y 2 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 5 de 5 inmuebles críticos bajan de nivel. Costo estimado $1.800 M. *(No cabe en el presupuesto.)*
14. **Inundación Santa Inés - San Rafael, mitigar con obra.** Mitigar con obra en Inundación Santa Inés - San Rafael: 20 inmuebles, 114 personas (23 menores de 5, 12 adultos mayores y 0 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 5 de 5 inmuebles críticos bajan de nivel. Costo estimado $1.800 M. *(No cabe en el presupuesto.)*
15. **Ladera Las Palmas, mitigar con obra.** Mitigar con obra en Ladera Las Palmas: 10 inmuebles, 42 personas (8 menores de 5, 3 adultos mayores y 2 con discapacidad). Deslizamiento en riesgo alto: muro de contención y drenaje. 1 de 1 inmuebles críticos bajan de nivel. Costo estimado $385 M. *(No cabe en el presupuesto.)*
16. **Ladera Loma Verde, mitigar con obra.** Mitigar con obra en Ladera Loma Verde: 15 inmuebles, 53 personas (10 menores de 5, 6 adultos mayores y 1 con discapacidad). Deslizamiento en riesgo alto: muro de contención y drenaje. 1 de 1 inmuebles críticos bajan de nivel. Costo estimado $578 M. *(No cabe en el presupuesto.)*
17. **Ladera Nueva Vida - El Mirador, mitigar con obra.** Mitigar con obra en Ladera Nueva Vida - El Mirador: 24 inmuebles, 125 personas (34 menores de 5, 9 adultos mayores y 2 con discapacidad). Deslizamiento en riesgo alto: muro de contención y drenaje. 1 de 1 inmuebles críticos bajan de nivel. Costo estimado $924 M. *(No cabe en el presupuesto.)*
18. **Inundación Puerto Nuevo, mitigar con obra.** Mitigar con obra en Inundación Puerto Nuevo: 18 inmuebles, 117 personas (25 menores de 5, 9 adultos mayores y 1 con discapacidad). Inundación alta o a menos de 100 m del cauce: canalización del tramo. 2 de 2 inmuebles críticos bajan de nivel. Costo estimado $1.800 M. *(No cabe en el presupuesto.)*
19. **Inundación El Carmen - El Centro, comunicar a las familias.** Comunicar a las familias en Inundación El Carmen - El Centro: 12 inmuebles, 59 personas (18 menores de 5, 7 adultos mayores y 2 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,4 M.
20. **Inundación Puerto Nuevo, comunicar a las familias.** Comunicar a las familias en Inundación Puerto Nuevo: 13 inmuebles, 63 personas (11 menores de 5, 12 adultos mayores y 0 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,5 M.
21. **Inundación ribereña Las Garzas, comunicar a las familias.** Comunicar a las familias en Inundación ribereña Las Garzas: 7 inmuebles, 26 personas (9 menores de 5, 2 adultos mayores y 2 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $800.000.
22. **Ladera Las Palmas, comunicar a las familias.** Comunicar a las familias en Ladera Las Palmas: 14 inmuebles, 62 personas (13 menores de 5, 6 adultos mayores y 2 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,7 M.
23. **Inundación San Isidro - La Esperanza, comunicar a las familias.** Comunicar a las familias en Inundación San Isidro - La Esperanza: 16 inmuebles, 97 personas (23 menores de 5, 16 adultos mayores y 1 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $2,5 M.
24. **Inundación Los Almendros - Brisas del Sur, comunicar a las familias.** Comunicar a las familias en Inundación Los Almendros - Brisas del Sur: 20 inmuebles, 124 personas (34 menores de 5, 11 adultos mayores y 3 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $3,3 M.
25. **Ladera Alto Bonito, comunicar a las familias.** Comunicar a las familias en Ladera Alto Bonito: 13 inmuebles, 65 personas (14 menores de 5, 11 adultos mayores y 2 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,8 M.
26. **Cobertura vegetal Villa Linda, comunicar a las familias.** Comunicar a las familias en Cobertura vegetal Villa Linda: 7 inmuebles, 47 personas (9 menores de 5, 3 adultos mayores y 1 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,3 M.
27. **Inundación Villa Paraíso - El Porvenir, comunicar a las familias.** Comunicar a las familias en Inundación Villa Paraíso - El Porvenir: 13 inmuebles, 107 personas (21 menores de 5, 11 adultos mayores y 0 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $2,6 M.
28. **Cobertura vegetal Humedal Norte, comunicar a las familias.** Comunicar a las familias en Cobertura vegetal Humedal Norte: 6 inmuebles, 32 personas (9 menores de 5, 2 adultos mayores y 0 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $800.000.
29. **Ladera Nueva Vida - El Mirador, comunicar a las familias.** Comunicar a las familias en Ladera Nueva Vida - El Mirador: 14 inmuebles, 104 personas (23 menores de 5, 6 adultos mayores y 5 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $2,3 M.
30. **Ladera Los Pinos - La Colina, comunicar a las familias.** Comunicar a las familias en Ladera Los Pinos - La Colina: 11 inmuebles, 58 personas (14 menores de 5, 5 adultos mayores y 5 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,8 M.
31. **Ladera Loma Verde, comunicar a las familias.** Comunicar a las familias en Ladera Loma Verde: 22 inmuebles, 125 personas (32 menores de 5, 8 adultos mayores y 2 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $3,8 M.
32. **Inundación Santa Inés - San Rafael, comunicar a las familias.** Comunicar a las familias en Inundación Santa Inés - San Rafael: 7 inmuebles, 57 personas (10 menores de 5, 8 adultos mayores y 0 con discapacidad). Riesgo medio con familias vulnerables (Vs ≥ 0,6): comunicación y simulacro. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,5 M.
33. **Inundación El Carmen - El Centro, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Inundación El Carmen - El Centro: 2 inmuebles, 10 personas (3 menores de 5, 0 adultos mayores y 1 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $700.000.
34. **Ladera Los Pinos - La Colina, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Ladera Los Pinos - La Colina: 4 inmuebles, 28 personas (3 menores de 5, 2 adultos mayores y 1 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1,4 M.
35. **Inundación San Isidro - La Esperanza, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Inundación San Isidro - La Esperanza: 2 inmuebles, 3 personas (0 menores de 5, 1 adultos mayores y 0 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $700.000.
36. **Cobertura vegetal Villa Linda, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Cobertura vegetal Villa Linda: 2 inmuebles, 13 personas (2 menores de 5, 3 adultos mayores y 0 con discapacidad). Riesgo alto con vivienda resistente: visita técnica y seguimiento. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $700.000.
37. **Ladera Alto Bonito, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Ladera Alto Bonito: 2 inmuebles, 6 personas (3 menores de 5, 0 adultos mayores y 0 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $700.000.
38. **Ladera Loma Verde, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Ladera Loma Verde: 1 inmuebles, 5 personas (0 menores de 5, 0 adultos mayores y 0 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $350.000.
39. **Inundación Los Almendros - Brisas del Sur, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Inundación Los Almendros - Brisas del Sur: 1 inmuebles, 10 personas (3 menores de 5, 0 adultos mayores y 1 con discapacidad). Riesgo alto con vivienda resistente: visita técnica y seguimiento. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $350.000.
40. **Inundación Puerto Nuevo, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Inundación Puerto Nuevo: 1 inmuebles, 9 personas (1 menores de 5, 1 adultos mayores y 0 con discapacidad). Riesgo alto con vivienda resistente: visita técnica y seguimiento. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $350.000.
41. **Inundación Villa Paraíso - El Porvenir, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Inundación Villa Paraíso - El Porvenir: 1 inmuebles, 8 personas (5 menores de 5, 1 adultos mayores y 1 con discapacidad). Riesgo alto con vivienda resistente: visita técnica y seguimiento. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $350.000.
42. **Ladera Nueva Vida - El Mirador, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Ladera Nueva Vida - El Mirador: 1 inmuebles, 0 personas (0 menores de 5, 0 adultos mayores y 0 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $350.000.
43. **Cobertura vegetal Humedal Norte, mitigar con obra.** Mitigar con obra en Cobertura vegetal Humedal Norte: 8 inmuebles, 37 personas (9 menores de 5, 2 adultos mayores y 3 con discapacidad). Vegetación a menos de 100 m o amenaza alta: franja cortafuego. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $101 M. *(No cabe en el presupuesto.)*
44. **Inundación Santa Inés - San Rafael, vigilar y controlar la ocupación.** Vigilar y controlar la ocupación en Inundación Santa Inés - San Rafael: 1 inmuebles, 0 personas (0 menores de 5, 0 adultos mayores y 0 con discapacidad). Construcción nueva en zona de amenaza: visita y control de la ocupación. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $350.000.
45. **Ladera Los Pinos - La Colina, mitigar con obra.** Mitigar con obra en Ladera Los Pinos - La Colina: 26 inmuebles, 145 personas (27 menores de 5, 18 adultos mayores y 4 con discapacidad). Deslizamiento en riesgo alto: muro de contención y drenaje. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $1.001 M. *(No cabe en el presupuesto.)*
46. **Inundación ribereña Las Garzas, mitigar con mejoramiento.** Mitigar con mejoramiento en Inundación ribereña Las Garzas: 4 inmuebles, 17 personas (5 menores de 5, 2 adultos mayores y 0 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $112 M. *(No cabe en el presupuesto.)*
47. **Cobertura vegetal Villa Linda, mitigar con mejoramiento.** Mitigar con mejoramiento en Cobertura vegetal Villa Linda: 2 inmuebles, 8 personas (4 menores de 5, 0 adultos mayores y 0 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $56 M.
48. **Inundación Los Almendros - Brisas del Sur, mitigar con mejoramiento.** Mitigar con mejoramiento en Inundación Los Almendros - Brisas del Sur: 5 inmuebles, 31 personas (4 menores de 5, 3 adultos mayores y 2 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $140 M. *(No cabe en el presupuesto.)*
49. **Inundación San Isidro - La Esperanza, mitigar con mejoramiento.** Mitigar con mejoramiento en Inundación San Isidro - La Esperanza: 6 inmuebles, 29 personas (9 menores de 5, 1 adultos mayores y 1 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $168 M. *(No cabe en el presupuesto.)*
50. **Inundación Santa Inés - San Rafael, mitigar con mejoramiento.** Mitigar con mejoramiento en Inundación Santa Inés - San Rafael: 2 inmuebles, 13 personas (1 menores de 5, 1 adultos mayores y 0 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $56 M. *(No cabe en el presupuesto.)*
51. **Inundación El Carmen - El Centro, mitigar con mejoramiento.** Mitigar con mejoramiento en Inundación El Carmen - El Centro: 2 inmuebles, 11 personas (3 menores de 5, 1 adultos mayores y 0 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $56 M. *(No cabe en el presupuesto.)*
52. **Cobertura vegetal Humedal Norte, mitigar con mejoramiento.** Mitigar con mejoramiento en Cobertura vegetal Humedal Norte: 1 inmuebles, 9 personas (4 menores de 5, 1 adultos mayores y 0 con discapacidad). Riesgo alto por fragilidad de la vivienda (Vf ≥ 0,5): mejoramiento estructural. Sin inmuebles críticos: reduce el riesgo de los que están en alto o medio. Costo estimado $28 M. *(No cabe en el presupuesto.)*

El cálculo del riesgo de cada inmueble está en [modelo.md](modelo.md) y el puntaje de cada uno en [resultados.csv](../data/resultados/resultados.csv).
