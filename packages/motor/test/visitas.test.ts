import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARAMETROS_POR_DEFECTO, type Inmueble } from "@cauce/contrato";
import { calcularRiesgo, crearContexto, evaluarInmueble, motivosDeVisita, priorizarVisitas, riesgoConVisita, type DatosMotor } from "../src/index.js";

const MOCK = join(import.meta.dirname, "..", "..", "..", "apps", "web", "public", "mock");
const leer = (n: string) => JSON.parse(readFileSync(join(MOCK, `${n}.json`), "utf8"));
const datos: DatosMotor = { inmuebles: leer("inmuebles"), hogares: leer("hogares"), zonas: leer("zonas"), eventos: leer("eventos"), costos: leer("costos") };
const resultados = calcularRiesgo(datos, PARAMETROS_POR_DEFECTO);
const porId = new Map(resultados.map((r) => [r.id_inmueble, r]));

describe("a qué inmueble ir primero", () => {
  const lista = priorizarVisitas(datos.inmuebles, porId);

  it("primero las construcciones nuevas sin visita técnica, luego los datos faltantes, luego el riesgo", () => {
    const grupos = lista.map((p) => p.motivos[0]);
    const orden = ["nueva_sin_visita", "dato_faltante", "nunca_visitado", "riesgo"];
    for (let i = 1; i < grupos.length; i++) expect(orden.indexOf(grupos[i]!)).toBeGreaterThanOrEqual(orden.indexOf(grupos[i - 1]!));
    expect(grupos[0]).toBe("nueva_sin_visita");
    expect(grupos).toContain("dato_faltante");
  });

  it("dentro de cada grupo, por la posición del plan", () => {
    for (let i = 1; i < lista.length; i++) if (lista[i]!.motivos[0] === lista[i - 1]!.motivos[0]) expect(lista[i]!.r.posicion).toBeGreaterThan(lista[i - 1]!.r.posicion);
  });

  it("un inmueble de riesgo bajo, visitado y con datos completos no se visita", () => {
    const inm = { ...datos.inmuebles[0]!, marcas: [], fecha_ultima_visita: "2025-01-01", estado_estructural: "Bueno" } as Inmueble;
    expect(motivosDeVisita(inm, "bajo")).toBeNull();
    expect(motivosDeVisita(inm, "critico")).toEqual(["riesgo"]);
  });
});

describe("el riesgo con lo que vio el funcionario", () => {
  const ctx = crearContexto(datos);
  const conImputado = datos.inmuebles.find((i) => i.marcas.includes("estado_imputado"))!;

  it("sin cambiar nada observado, da el mismo puntaje que el motor", () => {
    const inm = datos.inmuebles.find((i) => !i.marcas.includes("sin_visita_tecnica") && i.fecha_ultima_visita && !i.marcas.includes("estado_imputado"))!;
    const r = porId.get(inm.id_inmueble)!;
    expect(riesgoConVisita(inm, r, null, inm.fecha_ultima_visita!, PARAMETROS_POR_DEFECTO).puntaje).toBe(r.puntaje);
  });

  it("un estado malo observado sube el riesgo; uno bueno lo baja; igual que recalcular con el dato", () => {
    const r = porId.get(conImputado.id_inmueble)!;
    const malo = riesgoConVisita(conImputado, r, "Malo", "2026-12-10", PARAMETROS_POR_DEFECTO);
    const bueno = riesgoConVisita(conImputado, r, "Bueno", "2026-12-10", PARAMETROS_POR_DEFECTO);
    expect(malo.puntaje).toBeGreaterThan(bueno.puntaje);
    const recalculado = evaluarInmueble({ ...conImputado, estado_estructural: "Malo", fecha_ultima_visita: "2026-12-10", marcas: conImputado.marcas.filter((m) => m !== "estado_imputado" && m !== "sin_visita_tecnica") }, ctx, PARAMETROS_POR_DEFECTO);
    expect(malo.puntaje).toBe(recalculado.puntaje);
    expect(malo.nivel).toBe(recalculado.nivel);
  });
});
