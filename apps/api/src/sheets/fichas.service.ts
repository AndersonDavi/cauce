import { randomInt } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { FichaFamilia, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { ALMACEN, type Almacen } from "../database/almacen.js";
import { ModeloService } from "../model/modelo.service.js";
import { ALFABETO_CODIGO, CODIGO_VALIDO, EsquemaCrearFicha, LARGO_CODIGO } from "./fichas.tipos.js";
import { construirFicha, eventosPorZona, medidaDelPlan, normalizarCodigo } from "./referencia.js";

const NO_EXISTE = "No existe una ficha con ese código";

/**
 * Ficha para la familia: se crea un código por vivienda y la ficha se lee sin cuenta con ese código. La ficha se arma
 * al leerla, con los datos vigentes, y solo lleva la vivienda y su riesgo: nada del hogar (Ley 1581).
 */
@Injectable()
export class FichasService {
  /** Crear se hace de a uno: una vivienda no queda con dos códigos. */
  private cola: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(ALMACEN) private readonly almacen: Almacen,
    @Inject(ModeloService) private readonly modelo: ModeloService,
  ) {}

  /** Código público de la vivienda. Si ya tenía uno, se devuelve el mismo: el QR impreso sigue sirviendo. */
  crear(cuerpo: unknown, usuario: Usuario): Promise<{ codigo: string }> {
    const turno = this.cola.then(async () => {
      const leido = EsquemaCrearFicha.safeParse(cuerpo ?? {});
      if (!leido.success) throw new ErrorApi(400, "Falta el id_inmueble de la vivienda");
      const { id_inmueble } = leido.data;
      const inmuebles = await this.almacen.vigente("inmuebles");
      if (!inmuebles?.datos.some((i) => i.id_inmueble === id_inmueble)) throw new ErrorApi(404, `No existe la vivienda ${id_inmueble} en los datos vigentes`);

      const previa = await this.almacen.fichaPorInmueble(id_inmueble);
      if (previa) return { codigo: previa.codigo };
      let codigo = codigoAlAzar();
      while (await this.almacen.fichaPorCodigo(codigo)) codigo = codigoAlAzar();
      await this.almacen.guardarFicha({ codigo, id_inmueble, creada_por: usuario.nombre, fecha: new Date().toISOString() });
      return { codigo };
    });
    this.cola = turno.catch(() => undefined);
    return turno;
  }

  /**
   * La ficha de un código, con el riesgo vigente. La medida es la del último plan aprobado: una ficha que llega a las
   * familias no anuncia obras que nadie aprobó.
   */
  async leer(codigoCrudo: string): Promise<FichaFamilia> {
    const codigo = normalizarCodigo(codigoCrudo);
    if (!CODIGO_VALIDO.test(codigo)) throw new ErrorApi(404, NO_EXISTE);
    const ficha = await this.almacen.fichaPorCodigo(codigo);
    if (!ficha) throw new ErrorApi(404, NO_EXISTE);

    const [calculo, inmuebles, eventos, planes] = await Promise.all([this.modelo.calculo(), this.almacen.vigente("inmuebles"), this.almacen.vigente("eventos"), this.almacen.planes()]);
    const inmueble = calculo.inmuebles.find((i) => i.id_inmueble === ficha.id_inmueble);
    const resultado = calculo.porId.get(ficha.id_inmueble);
    if (!inmueble || !resultado) throw new ErrorApi(404, "La vivienda de esta ficha ya no está en los datos vigentes");

    const aprobado = planes.filter((p) => p.estado === "aprobado").at(-1);
    return construirFicha(codigo, {
      inmueble,
      resultado,
      eventosZona: eventosPorZona(eventos?.datos ?? []).get(inmueble.id_zona) ?? 0,
      medida: aprobado ? medidaDelPlan(aprobado.zonas, inmueble.id_inmueble) : null,
      actualizado: inmuebles?.carga.fecha ?? new Date().toISOString(),
    });
  }
}

function codigoAlAzar(): string {
  let codigo = "";
  for (let i = 0; i < LARGO_CODIGO; i++) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return codigo;
}
