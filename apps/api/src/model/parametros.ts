// Validación de pesos y cortes del modelo. La usan PUT /modelo/parametros y la simulación de planes.

import type { ParametrosModelo } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { EsquemaParametros, TOLERANCIA_PESOS } from "./modelo.tipos.js";

/** Pesos y cortes ya revisados, o un 400 con lo que está mal. */
export function validarParametros(cuerpo: unknown): ParametrosModelo {
  const leidos = EsquemaParametros.safeParse(cuerpo);
  if (!leidos.success) throw new ErrorApi(400, "Los parámetros deben traer pesos { wf, ws } entre 0 y 1 y cortes { medio, alto, critico } numéricos");
  const { pesos, cortes } = leidos.data;
  if (Math.abs(pesos.wf + pesos.ws - 1) > TOLERANCIA_PESOS) throw new ErrorApi(400, "Los pesos wf y ws deben sumar 1");
  if (!(0 < cortes.medio && cortes.medio < cortes.alto && cortes.alto < cortes.critico && cortes.critico <= 100)) {
    throw new ErrorApi(400, "Los cortes deben cumplir 0 < medio < alto < critico <= 100");
  }
  return { pesos, cortes };
}
