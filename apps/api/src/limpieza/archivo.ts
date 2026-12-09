// Convierte un archivo subido en lo que espera la limpieza: filas con nombre de columna (CSV o XLSX) o texto (GeoJSON).

import ExcelJS from "exceljs";
import { ErrorApi } from "../comun/errores.filter.js";
import { leerCsv, normalizarColumna } from "./referencia.js";

export interface ArchivoSubido {
  nombre: string;
  contenido: Buffer;
}

export const extensionDe = (nombre: string) => /\.([a-z0-9]+)$/i.exec(nombre.trim())?.[1]?.toLowerCase() ?? "";

/**
 * Texto del archivo. Casi todo llega en UTF-8, pero Excel en español guarda los CSV en Windows-1252: si los bytes no
 * son UTF-8 válido se leen así, para no dañar tildes ni eñes.
 */
export function leerTexto(archivo: ArchivoSubido): string {
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(archivo.contenido);
  } catch {
    texto = new TextDecoder("windows-1252").decode(archivo.contenido);
  }
  return texto.replace(/^﻿/, "");
}

const SIN_FILAS = "El archivo no tiene filas de datos: está vacío o solo trae la cabecera";

/** Filas de un CSV o de la primera hoja de un XLSX, con todos los valores como texto. */
export async function leerFilas(archivo: ArchivoSubido): Promise<Record<string, string>[]> {
  const extension = extensionDe(archivo.nombre);
  if (extension !== "csv" && extension !== "xlsx") throw new ErrorApi(400, "Este conjunto se sube en un archivo CSV o XLSX");
  const filas = extension === "csv" ? leerCsv(leerTexto(archivo)) : await leerXlsx(archivo.contenido);
  if (!filas.length) throw new ErrorApi(400, SIN_FILAS);
  return filas;
}

function celdaATexto(valor: ExcelJS.CellValue): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === "boolean") return valor ? "True" : "False";
  if (typeof valor === "object") {
    if ("richText" in valor) return valor.richText.map((t) => t.text).join("");
    if ("text" in valor) return celdaATexto(valor.text as ExcelJS.CellValue); // enlace
    if ("result" in valor) return celdaATexto(valor.result as ExcelJS.CellValue); // fórmula: vale su resultado
    return ""; // fórmula sin resultado guardado o celda con error
  }
  return String(valor);
}

async function leerXlsx(contenido: Buffer): Promise<Record<string, string>[]> {
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(contenido as unknown as ArrayBuffer);
  } catch {
    throw new ErrorApi(400, "No se pudo leer el archivo XLSX: puede estar dañado o protegido");
  }
  const hoja = libro.worksheets[0];
  if (!hoja) throw new ErrorApi(400, "El archivo XLSX no tiene hojas");

  const filas: string[][] = [];
  hoja.eachRow({ includeEmpty: false }, (fila) => {
    const valores: string[] = [];
    fila.eachCell({ includeEmpty: true }, (celda, columna) => {
      valores[columna - 1] = celdaATexto(celda.value);
    });
    filas.push(Array.from(valores, (v) => v ?? ""));
  });

  const [cabecera, ...datos] = filas;
  if (!cabecera) return [];
  // Mismos nombres de columna que da leerCsv: sin importar mayúsculas, tildes, espacios ni guiones.
  const columnas = cabecera.map(normalizarColumna);
  return datos.filter((f) => f.some((v) => v.trim() !== "")).map((f) => Object.fromEntries(columnas.map((columna, i) => [columna, f[i] ?? ""])));
}
