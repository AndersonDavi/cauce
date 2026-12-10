import { describe, expect, it } from "vitest";
import { pesosEnPalabras } from "./formato";

describe("pesosEnPalabras", () => {
  it("dice la cifra como se lee, para confirmar los ceros", () => {
    expect(pesosEnPalabras(0)).toBe("cero pesos");
    expect(pesosEnPalabras(1)).toBe("un peso");
    expect(pesosEnPalabras(5_000)).toBe("5.000 pesos");
    expect(pesosEnPalabras(100_000)).toBe("cien mil pesos");
    expect(pesosEnPalabras(350_000)).toBe("350 mil pesos");
    expect(pesosEnPalabras(1_000_000)).toBe("un millón de pesos");
    expect(pesosEnPalabras(2_500_000)).toBe("2,5 millones de pesos");
    expect(pesosEnPalabras(100_000_000)).toBe("cien millones de pesos");
    expect(pesosEnPalabras(1_000_000_000)).toBe("mil millones de pesos");
    expect(pesosEnPalabras(12_500_000_000)).toBe("12 mil 500 millones de pesos");
    expect(pesosEnPalabras(26_000_000_000)).toBe("26 mil millones de pesos");
    expect(pesosEnPalabras(1_000_000_000_000)).toBe("un billón de pesos");
  });

  it("si redondea, lo dice con «unos»", () => {
    expect(pesosEnPalabras(1_234_567)).toBe("unos 1,2 millones de pesos");
    expect(pesosEnPalabras(12_500_300_000)).toBe("unos 12 mil 500 millones de pesos");
  });
});
