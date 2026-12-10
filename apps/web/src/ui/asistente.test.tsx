import { beforeAll, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { enLinea } from "./asistente";
import { cargarKatex } from "./formula";

// KaTeX se baja aparte la primera vez que hace falta: en el navegador lo pide el componente; aquí se carga antes.
beforeAll(() => cargarKatex());

const html = (t: string) => renderToStaticMarkup(<>{enLinea(t)}</>);

describe("enLinea", () => {
  it("una fórmula en negrita no deja los asteriscos a la vista", () => {
    const h = html("donde **$V_s$** es la vulnerabilidad social");
    expect(h).not.toContain("**");
    expect(h).toMatch(/<strong>.*katex.*<\/strong>/s);
  });

  it("mantiene negritas, código y fórmulas sueltas", () => {
    const h = html("**59 críticos** bajan con `simular_plan` y $w_f$");
    expect(h).toContain("<strong>59 críticos</strong>");
    expect(h).toContain('<code class="ui-chat__codigo-linea">simular_plan</code>');
    expect(h).not.toContain("$w_f$");
  });
});
