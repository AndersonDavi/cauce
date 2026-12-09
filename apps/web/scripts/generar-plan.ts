// Genera el plan de prevención por zona del entregable 3 (docs/plan-prevencion.md) con el motor, el presupuesto y los
// parámetros por defecto, a partir de los datos ya limpios del sample (apps/web/public/mock).
// Uso: npm run plan

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PARAMETROS_POR_DEFECTO, type ZonasGeoJSON } from "@cauce/contrato";
import { calcularRiesgo, generarPlan, PARAMETROS_PLAN_POR_DEFECTO } from "@cauce/motor";
import { planMarkdown } from "../src/api/planDocumento";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const MOCK = join(RAIZ, "apps", "web", "public", "mock");
const SALIDA = join(RAIZ, "docs", "plan-prevencion.md");

const leer = (nombre: string) => JSON.parse(readFileSync(join(MOCK, `${nombre}.json`), "utf8"));
const zonas: ZonasGeoJSON = leer("zonas");
const datos = { inmuebles: leer("inmuebles"), hogares: leer("hogares"), zonas, eventos: leer("eventos"), costos: leer("costos") };
const carga = leer("carga");

const antes = calcularRiesgo(datos, PARAMETROS_POR_DEFECTO);
const { plan } = generarPlan(datos, PARAMETROS_PLAN_POR_DEFECTO, { id_plan: "plan-001", id_carga: carga.id_carga, autor: "Cauce", fecha: carga.fecha }, antes);
const nombreZona = new Map(zonas.features.map((f) => [f.properties.id_zona, f.properties.nombre_zona]));
writeFileSync(SALIDA, planMarkdown(plan, { nombreZona, fuente: "sample del reto" }));

const m = plan.meta;
console.log(`Plan: ${plan.zonas.length} grupos, ${m.zonas_atendidas} zonas atendidas → ${SALIDA}`);
console.log(`  Críticos: ${m.criticos_antes} → ${m.criticos_despues} (bajan ${m.inmuebles_bajan}); personas que bajan: ${m.personas_bajan}`);
