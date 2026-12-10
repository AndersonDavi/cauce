// Conexión de TypeORM a Postgres. Las tablas viven en el esquema que se pida (por defecto public) y se encuentran por
// el search_path, así que las mismas entidades y migraciones sirven para la base real y para cada esquema de prueba.

import { DataSource } from "typeorm";
import { ENTIDADES } from "./entidades.js";
import { Inicial1765317600000 } from "./migrations/1765317600000-Inicial.js";
import { PlanesAuditoria1765321200000 } from "./migrations/1765321200000-PlanesAuditoria.js";
import { Notificaciones1765324800000 } from "./migrations/1765324800000-Notificaciones.js";
import { FichasVisitas1765328400000 } from "./migrations/1765328400000-FichasVisitas.js";
import { Vigentes1765332000000 } from "./migrations/1765332000000-Vigentes.js";
import { Agenda1765335600000 } from "./migrations/1765335600000-Agenda.js";

export const ESQUEMA_VALIDO = /^[a-z_][a-z0-9_]{0,62}$/;

/** Migraciones en orden. Una migración nueva se agrega al final y no se edita una que ya corrió. */
export const MIGRACIONES = [Inicial1765317600000, PlanesAuditoria1765321200000, Notificaciones1765324800000, FichasVisitas1765328400000, Vigentes1765332000000, Agenda1765335600000];

export function crearFuente(url: string, esquema: string): DataSource {
  if (!ESQUEMA_VALIDO.test(esquema)) throw new Error("Nombre de esquema no válido: solo minúsculas, números y guion bajo");
  // PostGIS vive en public: tiene que estar en el search_path aunque las tablas vayan en otro esquema.
  const ruta = esquema === "public" ? "public" : `${esquema},public`;
  return new DataSource({
    type: "postgres",
    url,
    entities: ENTIDADES,
    migrations: MIGRACIONES,
    migrationsTableName: "migraciones",
    // El esquema lo crean las migraciones, nunca la sincronización automática.
    synchronize: false,
    migrationsRun: false,
    // PostGIS se instala en la migración, en public; TypeORM lo instalaría en el primer esquema del search_path.
    installExtensions: false,
    // Sin logs de consultas: podrían llevar datos personales de los hogares.
    logging: false,
    poolSize: 5,
    connectTimeoutMS: 5000,
    extra: { options: `-c search_path=${ruta}` },
  });
}
