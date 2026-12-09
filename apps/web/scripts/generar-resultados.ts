// Genera el archivo de resultados del entregable 2 (data/resultados/resultados.csv) con el motor y los parámetros por
// defecto, a partir de los datos ya limpios del sample (apps/web/public/mock, que arma generar-mock.ts).
// Uso: npm run resultados

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PARAMETROS_POR_DEFECTO } from "@cauce/contrato";
import { calcularIndicadores, calcularRiesgo } from "@cauce/motor";
import { resultadosCsv } from "../src/api/resultados";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const MOCK = join(RAIZ, "apps", "web", "public", "mock");
const SALIDA = join(RAIZ, "data", "resultados");

const leer = (nombre: string) => JSON.parse(readFileSync(join(MOCK, `${nombre}.json`), "utf8"));
const datos = { inmuebles: leer("inmuebles"), hogares: leer("hogares"), zonas: leer("zonas"), eventos: leer("eventos") };

const resultados = calcularRiesgo(datos, PARAMETROS_POR_DEFECTO);
mkdirSync(SALIDA, { recursive: true });
writeFileSync(join(SALIDA, "resultados.csv"), resultadosCsv(resultados));

const porNivel = calcularIndicadores(datos, resultados);
console.log(`Resultados: ${resultados.length} inmuebles → ${join(SALIDA, "resultados.csv")}`);
for (const [nivel, c] of Object.entries(porNivel)) console.log(`  ${nivel}: ${c.inmuebles} inmuebles, ${c.personas} personas`);
