import { describe, expect, it } from "vitest";
import { prepararMatematicas } from "./formula";

describe("prepararMatematicas", () => {
  it("deja el texto que sigue a un bloque cerrado", () => {
    const t = prepararMatematicas("El puntaje es:\n$$R = 100 \\times A$$\n- $A$, amenaza.\nFin.");
    expect(t).toContain("$$R = 100 \\times A$$");
    expect(t).toContain("- $A$, amenaza.");
    expect(t).toContain("Fin.");
  });

  it("junta en una línea un bloque de varias líneas, con $$ o con \\[ \\]", () => {
    expect(prepararMatematicas("$$f(x) = \\begin{cases}\n1 \\\\\n0\n\\end{cases}$$")).toContain("$$f(x) = \\begin{cases} 1 \\\\ 0 \\end{cases}$$");
    expect(prepararMatematicas("Mira:\n\\[\na + b\n\\]\nlisto")).toContain("$$a + b$$");
  });

  it("oculta el bloque que todavía se está escribiendo", () => {
    expect(prepararMatematicas("Hola\n$$R = 100 \\times").trim()).toBe("Hola");
    const t = prepararMatematicas("Hola\n$$a$$\nY\n\\[b +");
    expect(t).toContain("$$a$$");
    expect(t.trim().endsWith("Y")).toBe(true);
    expect(t).not.toContain("\\[");
  });
});
