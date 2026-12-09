/** Descarga un texto como archivo (plantillas, resultados): un enlace temporal con su URL de objeto. */
export function descargarArchivo(texto: string, nombre: string, tipo = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const enlace = Object.assign(document.createElement("a"), { href: url, download: nombre });
  enlace.click();
  URL.revokeObjectURL(url);
}
