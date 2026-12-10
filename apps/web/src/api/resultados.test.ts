import { describe, expect, it } from "vitest";
import { resultadosCsv } from "./resultados";

describe("resultadosCsv", () => {
  it("ordena por posición y deja solo las cuatro columnas del entregable", () => {
    const csv = resultadosCsv([
      { id_inmueble: "INM-2", puntaje: 40.5, nivel: "alto", posicion: 2 },
      { id_inmueble: "INM-1", puntaje: 74.9, nivel: "critico", posicion: 1, ...({ Vs: 0.9 } as object) } as never,
    ]);
    expect(csv).toBe("id_inmueble,puntaje,nivel,posicion\nINM-1,74.9,critico,1\nINM-2,40.5,alto,2\n");
  });
});
