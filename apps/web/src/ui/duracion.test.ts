import { describe, expect, it } from "vitest";
import { duracion } from "./asistente";

describe("duracion", () => {
  it("milisegundos, segundos, minutos y horas", () => {
    expect(duracion(850)).toBe("850 ms");
    expect(duracion(12_345)).toBe("12,35 s");
    expect(duracion(12_345, 1)).toBe("12,3 s");
    expect(duracion(72_400, 1)).toBe("1 min 12 s");
    expect(duracion(59 * 60_000 + 59_400)).toBe("59 min 59 s");
    expect(duracion(3_600_000)).toBe("1 h 00 min");
    expect(duracion(3_900_000)).toBe("1 h 05 min");
  });
});
