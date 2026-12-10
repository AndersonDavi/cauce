// Límite de intentos por clave (por ejemplo, la dirección IP) en una ventana de tiempo. En memoria: alcanza para una
// sola instancia de la API; con varias habría que llevarlo a un almacén compartido.

/** Cuántas claves distintas se guardan antes de limpiar las que ya no tienen intentos recientes. */
const LIMPIAR_DESDE = 10_000;

export class Limitador {
  private readonly intentos = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
  ) {}

  /** Anota un intento y dice si se permite. Pasado el máximo dentro de la ventana, no se permite hasta que se libere. */
  permitir(clave: string, ahora = Date.now()): boolean {
    if (this.intentos.size > LIMPIAR_DESDE) this.limpiar(ahora);
    const recientes = (this.intentos.get(clave) ?? []).filter((t) => ahora - t < this.ventanaMs);
    const permitido = recientes.length < this.maximo;
    if (permitido) recientes.push(ahora);
    this.intentos.set(clave, recientes);
    return permitido;
  }

  private limpiar(ahora: number): void {
    for (const [clave, tiempos] of this.intentos) if (tiempos.every((t) => ahora - t >= this.ventanaMs)) this.intentos.delete(clave);
  }
}
