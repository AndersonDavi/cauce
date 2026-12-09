import { describe, expect, it } from "vitest";
import type { EstacionLluvia, Hogar, Inmueble, LecturaLluvia, Notificacion, ZonasGeoJSON } from "@cauce/contrato";
import { alertasDeLluvia, isoDeLectura } from "./alertas";
import { agruparAvisos, desglosePorCanal, destinatariosHogares, type NotificacionVista } from "./grupos";
import { asuntoCorreo, canalDeHogar, formaPara, guionLlamada, largoSms, LIMITE_SMS, lugarDe, mensajePara, plantillaMensaje, type ContextoAviso } from "./plantillas";

// Los datos de ejemplo de la app, tal cual los lee el modo mock.
import zonasJson from "../../public/mock/zonas.json?raw";
import estacionesJson from "../../public/mock/estaciones.json?raw";
import lluviaJson from "../../public/mock/lluvia.json?raw";
import hogaresJson from "../../public/mock/hogares.json?raw";
import inmueblesJson from "../../public/mock/inmuebles.json?raw";

const crudos: Record<string, string> = { "zonas.json": zonasJson, "estaciones.json": estacionesJson, "lluvia.json": lluviaJson, "hogares.json": hogaresJson, "inmuebles.json": inmueblesJson };
const mock = <T>(archivo: string) => JSON.parse(crudos[archivo]!) as T;

describe("plantillas", () => {
  const zonas = mock<ZonasGeoJSON>("zonas.json");
  const nombres = [...new Map(zonas.features.map((f) => [f.properties.id_zona, f.properties] as const)).values()];

  it("el SMS de cada zona real cabe en 160 caracteres, con y sin lluvia, a la zona o a un hogar", () => {
    for (const z of nombres)
      for (const destino of ["zona", "hogar"] as const)
        for (const lluvia of [null, 47.3])
          expect(largoSms(plantillaMensaje({ amenaza: z.tipo_amenaza, zona: z.nombre_zona, destino, lluvia_mm_h: lluvia }, "corta")).excede).toBe(false);
  });

  it("recorta un nombre de zona larguísimo para que el SMS siga cabiendo", () => {
    const texto = plantillaMensaje({ amenaza: "inundacion", zona: "Inundación " + "Barrio con un nombre demasiado largo ".repeat(5), lluvia_mm_h: 40 }, "corta");
    expect(texto.length).toBeLessThanOrEqual(LIMITE_SMS);
    expect(texto).toContain("…");
  });

  it("la versión larga cita la lectura de lluvia y la estación; sin alerta no inventa cifras", () => {
    const ctx: ContextoAviso = { amenaza: "inundacion", zona: "Inundación Puerto Nuevo", lluvia_mm_h: 47, umbral_mm_h: 25, estacion: "Estación Norte" };
    const larga = plantillaMensaje(ctx, "larga");
    expect(larga).toContain("47 mm/h");
    expect(larga).toContain("umbral de 25 mm/h");
    expect(larga).toContain("estación Norte");
    expect(plantillaMensaje({ ...ctx, lluvia_mm_h: null }, "larga")).not.toMatch(/mm\/h/);
  });

  it("usa la forma corta si entre los canales hay SMS", () => {
    expect(formaPara(["whatsapp", "sms"])).toBe("corta");
    expect(formaPara(["whatsapp", "correo"])).toBe("larga");
    const ctx: ContextoAviso = { amenaza: "deslizamiento", zona: "Ladera Loma Verde" };
    expect(mensajePara(ctx, ["sms"])).toBe(plantillaMensaje(ctx, "corta"));
  });

  it("nombra el lugar sin el prefijo de la amenaza", () => {
    expect(lugarDe("Inundación San Isidro - La Esperanza")).toBe("San Isidro - La Esperanza");
    expect(lugarDe("Inundación ribereña Las Garzas")).toBe("Las Garzas");
    expect(lugarDe("Ladera Loma Verde")).toBe("la ladera Loma Verde");
    expect(lugarDe("Cobertura vegetal Villa Linda")).toBe("Villa Linda");
  });

  it("asunto del correo y guion de la llamada", () => {
    expect(asuntoCorreo({ amenaza: "incendio_forestal", zona: "Cobertura vegetal Humedal Norte" })).toBe("Alerta de incendio de cobertura vegetal en Humedal Norte");
    const guion = guionLlamada("  Texto del aviso.  ");
    expect(guion).toContain("Texto del aviso.");
    expect(guion.length).toBeGreaterThan(2);
  });

  it("cuenta el largo del SMS y los mensajes en que se partiría", () => {
    expect(largoSms("")).toMatchObject({ caracteres: 0, mensajes: 0, excede: false });
    expect(largoSms("a".repeat(160))).toMatchObject({ caracteres: 160, mensajes: 1, excede: false, restantes: 0 });
    expect(largoSms("a".repeat(161))).toMatchObject({ mensajes: 2, excede: true, restantes: -1 });
    expect(largoSms("a".repeat(307)).mensajes).toBe(3); // 153 × 2 = 306
    // Una tilde o un emoji cuentan como un caracter.
    expect(largoSms("áéíóú😀").caracteres).toBe(6);
  });

  it("traduce el canal preferido del hogar; la visita presencial no es un canal de aviso", () => {
    expect(canalDeHogar("WhatsApp")).toBe("whatsapp");
    expect(canalDeHogar("Llamada")).toBe("llamada");
    expect(canalDeHogar("SMS")).toBe("sms");
    expect(canalDeHogar("Visita presencial")).toBeNull();
  });
});

describe("alertas de lluvia del mock", () => {
  const zonas = mock<ZonasGeoJSON>("zonas.json");
  const estaciones = mock<EstacionLluvia[]>("estaciones.json");
  const lluvia = mock<LecturaLluvia[]>("lluvia.json");
  const alertas = alertasDeLluvia(zonas, estaciones, lluvia);

  it("son pocas, una por zona, y todas pasan el umbral", () => {
    expect(alertas.length).toBeGreaterThan(0);
    expect(alertas.length).toBeLessThanOrEqual(6);
    expect(new Set(alertas.map((a) => a.id_zona)).size).toBe(alertas.length);
    for (const a of alertas) expect(a.lluvia_mm_h).toBeGreaterThan(a.umbral_mm_h);
  });

  it("la zona cubierta por la estación Norte se alerta con el pico del mes (47 mm/h el 20 de septiembre)", () => {
    const todas = alertasDeLluvia(zonas, estaciones, lluvia, 99);
    const puerto = todas.find((a) => a.id_zona === "ZI-06")!;
    expect(puerto).toMatchObject({ id_estacion: "EST-04", lluvia_mm_h: 47, umbral_mm_h: 25, fecha_hora: "2026-09-20 13:00" });
    // Incendio no tiene umbral de lluvia: nunca hay alerta.
    expect(todas.some((a) => a.id_zona.startsWith("ZF"))).toBe(false);
  });

  it("es determinista: el orden de las lecturas no cambia el resultado", () => {
    expect(alertasDeLluvia(zonas, estaciones, [...lluvia].reverse())).toEqual(alertas);
  });

  it("pasa la fecha de la lectura a ISO local", () => {
    expect(isoDeLectura("2026-09-20 13:00")).toBe("2026-09-20T13:00:00");
  });
});

describe("avisos agrupados", () => {
  const base: NotificacionVista = {
    id_notificacion: "N1",
    tipo: "alerta_zona",
    canal: "sms",
    id_zona: "ZI-01",
    id_hogar: null,
    destino_enmascarado: "Toda la zona",
    mensaje: "Texto",
    estado: "borrador",
    fecha: "2026-09-16T14:00:00",
    origen: "alerta_lluvia",
    id_alerta: "ALR-1",
  };

  it("un aviso a la zona por dos canales es un solo aviso", () => {
    const g = agruparAvisos([base, { ...base, id_notificacion: "N2", canal: "whatsapp" }, { ...base, id_notificacion: "N3", id_zona: "ZI-02" }]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ ids: ["N1", "N2"], canales: ["sms", "whatsapp"], hogares: null });
  });

  it("un aviso a hogares cuenta hogares por canal y solo muestra teléfonos enmascarados", () => {
    const hogar = (n: number, canal: Notificacion["canal"]): NotificacionVista => ({ ...base, id_notificacion: `H${n}`, tipo: "hogar", canal, id_hogar: `HOG-${n}`, destino_enmascarado: `314***000${n}`, origen: "manual", id_alerta: null });
    const [g] = agruparAvisos([hogar(1, "whatsapp"), hogar(2, "whatsapp"), hogar(3, "sms"), hogar(4, "sms"), hogar(5, "llamada")]);
    expect(g).toMatchObject({ hogares: 5, porCanal: { whatsapp: 2, sms: 2, llamada: 1 } });
    expect(g!.muestra).toHaveLength(3);
    for (const m of g!.muestra) expect(m).toMatch(/^\d{3}\*{3}\d{4}$/);
  });

  it("el mismo texto en estados distintos no se mezcla", () => {
    expect(agruparAvisos([base, { ...base, id_notificacion: "N2", estado: "simulada" }])).toHaveLength(2);
  });
});

describe("destinatarios de un aviso a hogares", () => {
  const inmuebles = [
    { id_inmueble: "I1", id_zona: "ZI-01" },
    { id_inmueble: "I2", id_zona: "ZI-01" },
    { id_inmueble: "I3", id_zona: "ZI-02" },
  ] as Inmueble[];
  const h = (id: string, inm: string, canal: Hogar["canal_contacto_preferido"], acepta: boolean) => ({ id_hogar: id, id_inmueble: inm, canal_contacto_preferido: canal, acepta_notificaciones: acepta }) as Hogar;
  const hogares = [h("A", "I1", "WhatsApp", true), h("B", "I1", "SMS", false), h("C", "I2", "Visita presencial", true), h("D", "I2", "Llamada", true), h("E", "I3", "SMS", true)];

  it("solo los que aceptaron, de la zona y por su canal preferido", () => {
    const d = destinatariosHogares("ZI-01", hogares, inmuebles, ["sms", "whatsapp", "llamada"]);
    expect(d.map((x) => [x.hogar.id_hogar, x.canal])).toEqual([
      ["A", "whatsapp"],
      ["D", "llamada"],
    ]);
    expect(desglosePorCanal(d)).toEqual({ whatsapp: 1, llamada: 1 });
  });

  it("si se eligen menos canales, quien prefiere otro no recibe el aviso", () => {
    expect(destinatariosHogares("ZI-01", hogares, inmuebles, ["whatsapp"]).map((x) => x.hogar.id_hogar)).toEqual(["A"]);
  });

  it("con los hogares de ejemplo: nunca entra uno que no aceptó ni uno de visita presencial", () => {
    const todos = mock<Hogar[]>("hogares.json");
    const inm = mock<Inmueble[]>("inmuebles.json");
    const d = destinatariosHogares("ZI-01", todos, inm, ["sms", "whatsapp", "llamada"]);
    expect(d.length).toBeGreaterThan(0);
    for (const x of d) {
      expect(x.hogar.acepta_notificaciones).toBe(true);
      expect(x.hogar.canal_contacto_preferido).not.toBe("Visita presencial");
    }
  });
});
