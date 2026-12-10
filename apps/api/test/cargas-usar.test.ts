// Volver a una versión anterior de un conjunto (POST /cargas/:id/usar, issue #54).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Carga, CostoReferencia, EntradaAuditoria } from "@cauce/contrato";
import { crearPrueba, type Prueba } from "./ayudas.js";

const SAMPLE = join(import.meta.dirname, "..", "..", "..", "data", "sample");

describe("versión en uso de cada conjunto", () => {
  let prueba: Prueba;
  // Tabla completa de una sola fila: retira las demás a propósito, así que se confirma el retiro.
  const subirCostos = (csv: string) =>
    prueba
      .como("admin_datos")
      .post("/api/v1/cargas")
      .attach("archivo", Buffer.from(csv), "costos.csv")
      .field("conjunto", "costos")
      .field("modo", "completo")
      .field("confirmar_retiro", "true");
  const usar = (id: string, rol: "planeacion" | "admin_datos" | "campo" = "planeacion") => prueba.como(rol).post(`/api/v1/cargas/${id}/usar`);
  const cargas = async (): Promise<Carga[]> => (await prueba.como("campo").get("/api/v1/cargas").expect(200)).body;
  const muro = async (): Promise<number> =>
    ((await prueba.como("planeacion").get("/api/v1/costos").expect(200)).body as CostoReferencia[]).find((c) => /muro/i.test(c.intervencion))!.costo_referencia_cop;

  let original: Carga;
  let nueva: Carga;
  let muroOriginal: number;

  beforeAll(async () => {
    prueba = await crearPrueba();
    original = (await cargas()).find((c) => c.conjunto === "costos")!;
    muroOriginal = await muro();
    nueva = (await subirCostos("intervencion,unidad,costo_referencia_cop\nMuro de contención en ladera,metro lineal,9999999\n").expect(201)).body;
  });
  afterAll(() => prueba.app.close());

  it("una carga lista queda en uso al subirla y GET /cargas marca la vigente de cada conjunto", async () => {
    expect(nueva.vigente).toBe(true);
    expect(await muro()).toBe(9_999_999);
    const lista = await cargas();
    expect(lista.find((c) => c.id_carga === nueva.id_carga)?.vigente).toBe(true);
    expect(lista.find((c) => c.id_carga === original.id_carga)?.vigente).toBe(false);
    // Una vigente por conjunto.
    expect(lista.filter((c) => c.vigente).map((c) => c.conjunto).sort()).toEqual(["costos", "eventos", "hogares", "inmuebles", "zonas"]);
  });

  it("vuelve a la versión anterior: los datos y GET /cargas/:id cambian, y queda en la auditoría", async () => {
    const r = await usar(original.id_carga).expect(200);
    expect((r.body as Carga).id_carga).toBe(original.id_carga);
    expect((r.body as Carga).vigente).toBe(true);
    expect(await muro()).toBe(muroOriginal);
    expect((await prueba.como("campo").get(`/api/v1/cargas/${nueva.id_carga}`).expect(200)).body.vigente).toBe(false);

    const [ultima] = (await prueba.como("planeacion").get("/api/v1/auditoria").expect(200)).body as EntradaAuditoria[];
    expect(ultima!.accion).toBe("uso_carga");
    expect(ultima!.detalle).toContain(`${original.id_carga} queda en uso para costos (antes ${nueva.id_carga})`);
  });

  it("409 si ya es la versión en uso", async () => {
    expect((await usar(original.id_carga).expect(409)).body.error).toMatch(/ya es la versión en uso/);
  });

  it("409 si la carga quedó con errores, y 404 si no existe", async () => {
    const mala = (await subirCostos("otra,cosa\n1,2\n").expect(201)).body as Carga;
    expect(mala.estado).toBe("con_errores");
    expect(mala.vigente).toBe(false);
    expect((await usar(mala.id_carga).expect(409)).body.error).toMatch(/quedó con errores/);
    // La carga con errores no movió la versión en uso.
    expect(await muro()).toBe(muroOriginal);
    await usar("carga-999").expect(404);
  });

  it("administración de datos también puede elegir la versión; campo no", async () => {
    await usar(nueva.id_carga, "campo").expect(403);
    await usar(nueva.id_carga, "admin_datos").expect(200);
    expect(await muro()).toBe(9_999_999);
  });

  it("los resultados se recalculan con la versión en uso", async () => {
    const resultados = async () => ((await prueba.como("planeacion").get("/api/v1/resultados").expect(200)).body as unknown[]).length;
    const inmueblesOriginal = (await cargas()).find((c) => c.conjunto === "inmuebles" && c.vigente)!;
    const total = await resultados();

    // Una versión completa con solo 10 inmuebles, con el retiro confirmado: los demás quedan retirados y los resultados son 10.
    const csv = readFileSync(join(SAMPLE, "inmuebles.csv"), "utf8").split(/\r?\n/).slice(0, 11).join("\n");
    const corta = (
      await prueba
        .como("admin_datos")
        .post("/api/v1/cargas")
        .attach("archivo", Buffer.from(csv), "inmuebles.csv")
        .field("conjunto", "inmuebles")
        .field("confirmar_retiro", "true")
        .expect(201)
    ).body as Carga;
    expect(corta.estado).toBe("lista");
    expect(await resultados()).toBe(10);

    await usar(inmueblesOriginal.id_carga).expect(200);
    expect(await resultados()).toBe(total);
  });
});
