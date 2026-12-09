import { setTimeout as esperar } from "node:timers/promises";
import { Logger } from "@nestjs/common";
import pg from "pg";
import type { Carga, ConjuntoDatos, ParametrosModelo } from "@cauce/contrato";
import type { Almacen, DatosConjunto, Version } from "../almacen.js";
import { ESQUEMA_SQL, MATERIALIZAR_INMUEBLES_SQL, MATERIALIZAR_ZONAS_SQL } from "./esquema.js";

const ESQUEMA_VALIDO = /^[a-z_][a-z0-9_]{0,62}$/;
const PAUSA_ENTRE_INTENTOS_MS = 1000;
/** Errores que no se arreglan esperando: clave o usuario incorrectos, base inexistente o URL mal escrita. */
const SIN_REINTENTO = new Set(["28P01", "28000", "3D000", "ERR_INVALID_URL"]);
/** Candado para que dos procesos que arrancan a la vez no creen el esquema al mismo tiempo. */
const CANDADO_ESQUEMA = 20261209;

/**
 * Código del error (de Postgres o de red). Es lo único del error que se deja salir al conectar: el mensaje o el
 * objeto podrían traer la URL de conexión.
 */
function codigoDe(error: unknown): string {
  const codigo = (error as { code?: unknown } | null)?.code;
  return typeof codigo === "string" && /^[A-Z0-9_]{1,40}$/.test(codigo) ? codigo : "sin código";
}

/** Almacén en Postgres con PostGIS: lo que se guarda sobrevive a un reinicio. */
export class AlmacenPostgres implements Almacen {
  private readonly log = new Logger("AlmacenPostgres");
  private readonly pool: pg.Pool;
  private cerrado = false;
  /** Datos de la versión vigente de cada conjunto ya leídos de la base (las versiones no cambian). */
  private readonly vigentes = new Map<ConjuntoDatos, { id_carga: string; datos: unknown }>();

  /**
   * @param url URL de conexión. Nunca se escribe en logs ni en mensajes de error.
   * @param esquema Esquema donde viven las tablas (se crea si no existe). Los tests usan uno propio para no chocar.
   * @param esperaConexionMs Cuánto se insiste en conectar al iniciar: en el compose la base puede tardar unos segundos.
   */
  constructor(
    url: string,
    private readonly esquema = "public",
    private readonly esperaConexionMs = 30_000,
  ) {
    if (!ESQUEMA_VALIDO.test(esquema)) throw new Error("Nombre de esquema no válido: solo minúsculas, números y guion bajo");
    // PostGIS vive en public: tiene que estar en el search_path aunque las tablas vayan en otro esquema.
    const ruta = esquema === "public" ? "public" : `${esquema},public`;
    this.pool = new pg.Pool({ connectionString: url, options: `-c search_path=${ruta}`, max: 5, connectionTimeoutMillis: 5000 });
    // Una conexión en reposo que se cae no debe tumbar el proceso: el pool abre otra cuando haga falta.
    this.pool.on("error", (error) => this.log.warn(`Se perdió una conexión con la base de datos (${codigoDe(error)})`));
  }

  /** Espera a que la base responda y crea el esquema si falta. Hay que llamarlo antes de usar el almacén. */
  async iniciar(): Promise<void> {
    try {
      await this.conectar();
      await this.transaccion(async (cliente) => {
        await cliente.query("SELECT pg_advisory_xact_lock($1)", [CANDADO_ESQUEMA]);
        if (this.esquema !== "public") await cliente.query(`CREATE SCHEMA IF NOT EXISTS ${this.esquema}`);
        await cliente.query(ESQUEMA_SQL);
      });
    } catch (error) {
      await this.cerrar();
      throw error;
    }
  }

  /** Cierra las conexiones. Se llama al apagar la aplicación. */
  async cerrar(): Promise<void> {
    if (this.cerrado) return;
    this.cerrado = true;
    await this.pool.end();
  }

  async guardarVersion(version: Version): Promise<void> {
    const { carga, conjunto, datos } = version;
    // La carga y sus geometrías entran juntas o no entra ninguna.
    await this.transaccion(async (cliente) => {
      await cliente.query(
        "INSERT INTO cargas (id_carga, conjunto, estado, fecha, usuario, carga, datos) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)",
        [carga.id_carga, conjunto, carga.estado, carga.fecha, carga.usuario, JSON.stringify(carga), datos === null ? null : JSON.stringify(datos)],
      );
      if (datos === null) return;
      if (conjunto === "inmuebles") await cliente.query(MATERIALIZAR_INMUEBLES_SQL, [carga.id_carga]);
      if (conjunto === "zonas") await cliente.query(MATERIALIZAR_ZONAS_SQL, [carga.id_carga]);
    });
  }

  async cargas(): Promise<Carga[]> {
    const { rows } = await this.pool.query<{ carga: Carga }>("SELECT carga FROM cargas ORDER BY orden");
    return rows.map((fila) => fila.carga);
  }

  async version(id_carga: string): Promise<Version | null> {
    const { rows } = await this.pool.query<{ conjunto: ConjuntoDatos; carga: Carga; datos: unknown }>(
      "SELECT conjunto, carga, datos FROM cargas WHERE id_carga = $1",
      [id_carga],
    );
    const fila = rows[0];
    return fila ? ({ conjunto: fila.conjunto, carga: fila.carga, datos: fila.datos } as Version) : null;
  }

  async vigente<C extends ConjuntoDatos>(conjunto: C): Promise<{ carga: Carga; datos: DatosConjunto[C] } | null> {
    // Primero solo cuál es la vigente (consulta liviana); sus datos, que no cambian nunca, se leen una vez y se
    // reutilizan: así cada petición no vuelve a traer y a interpretar todo el JSON del conjunto.
    const { rows } = await this.pool.query<{ id_carga: string; carga: Carga }>(
      "SELECT id_carga, carga FROM cargas WHERE conjunto = $1 AND estado = 'lista' AND datos IS NOT NULL ORDER BY orden DESC LIMIT 1",
      [conjunto],
    );
    const fila = rows[0];
    if (!fila) return null;
    const enMemoria = this.vigentes.get(conjunto);
    if (enMemoria?.id_carga === fila.id_carga) return { carga: fila.carga, datos: enMemoria.datos as DatosConjunto[C] };
    const leido = await this.pool.query<{ datos: DatosConjunto[C] }>("SELECT datos FROM cargas WHERE id_carga = $1", [fila.id_carga]);
    const datos = leido.rows[0]?.datos;
    if (datos === undefined || datos === null) return null;
    this.vigentes.set(conjunto, { id_carga: fila.id_carga, datos });
    return { carga: fila.carga, datos };
  }

  async totalCargas(): Promise<number> {
    const { rows } = await this.pool.query<{ total: number }>("SELECT count(*)::int AS total FROM cargas");
    return rows[0]?.total ?? 0;
  }

  async parametros(): Promise<ParametrosModelo | null> {
    const { rows } = await this.pool.query<{ parametros: ParametrosModelo }>("SELECT parametros FROM parametros_modelo WHERE id");
    return rows[0]?.parametros ?? null;
  }

  async guardarParametros(parametros: ParametrosModelo): Promise<void> {
    await this.pool.query(
      "INSERT INTO parametros_modelo (id, parametros) VALUES (TRUE, $1::jsonb) ON CONFLICT (id) DO UPDATE SET parametros = EXCLUDED.parametros, actualizado = now()",
      [JSON.stringify(parametros)],
    );
  }

  /** Insiste hasta que la base acepte conexiones o se acabe la espera. */
  private async conectar(): Promise<void> {
    const limite = Date.now() + this.esperaConexionMs;
    for (let intento = 1; ; intento++) {
      try {
        await this.pool.query("SELECT 1");
        return;
      } catch (error) {
        const codigo = codigoDe(error);
        if (SIN_REINTENTO.has(codigo) || Date.now() + PAUSA_ENTRE_INTENTOS_MS > limite) {
          throw new Error(`No se pudo conectar a la base de datos (${codigo})`);
        }
        if (intento === 1) this.log.warn(`La base de datos todavía no responde (${codigo}); se sigue intentando`);
        await esperar(PAUSA_ENTRE_INTENTOS_MS);
      }
    }
  }

  private async transaccion(trabajo: (cliente: pg.PoolClient) => Promise<void>): Promise<void> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query("BEGIN");
      await trabajo(cliente);
      await cliente.query("COMMIT");
    } catch (error) {
      await cliente.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      cliente.release();
    }
  }
}
