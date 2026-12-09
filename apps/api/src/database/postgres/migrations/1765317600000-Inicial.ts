// Migración inicial: el SQL es el que genera TypeORM a partir de entidades.ts sobre una base vacía (lo mismo que
// `typeorm migration:generate`), más la extensión PostGIS. Los nombres van sin esquema: los resuelve el search_path.

import type { MigrationInterface, QueryRunner } from "typeorm";

const SUBIR = [
  // Siempre en public, aunque las tablas vivan en otro esquema: así la comparten todos y no se va al borrar uno.
  `CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public`,
  `CREATE TABLE "cargas" ("orden" BIGSERIAL NOT NULL, "id_carga" text NOT NULL, "conjunto" text NOT NULL, "estado" text NOT NULL, "fecha" TIMESTAMP WITH TIME ZONE NOT NULL, "usuario" text NOT NULL, "carga" jsonb NOT NULL, "datos" jsonb, CONSTRAINT "UQ_e206fa8c579f83f5d7754c80fe2" UNIQUE ("id_carga"), CONSTRAINT "PK_5e7acfa45a7b840534509c9ec27" PRIMARY KEY ("orden"))`,
  `CREATE INDEX "cargas_conjunto_estado_idx" ON "cargas" ("conjunto", "estado", "orden")`,
  `CREATE TABLE "parametros_modelo" ("id" boolean NOT NULL DEFAULT true, "parametros" jsonb NOT NULL, "actualizado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_beecda139298b8eca5f4f250cfc" PRIMARY KEY ("id"))`,
  `CREATE TABLE "inmuebles_geo" ("id" BIGSERIAL NOT NULL, "id_carga" text NOT NULL, "id_inmueble" text NOT NULL, "id_zona" text NOT NULL, "geom" geometry(Point,4326) NOT NULL, CONSTRAINT "PK_510154a2ade951b3e31d429384f" PRIMARY KEY ("id"))`,
  `CREATE INDEX "inmuebles_geo_geom_idx" ON "inmuebles_geo" USING gist ("geom")`,
  `CREATE INDEX "inmuebles_geo_carga_idx" ON "inmuebles_geo" ("id_carga")`,
  `CREATE TABLE "zonas_geo" ("id" BIGSERIAL NOT NULL, "id_carga" text NOT NULL, "id_zona" text NOT NULL, "elemento" text NOT NULL, "nivel_amenaza" text, "geom" geometry(Geometry,4326) NOT NULL, CONSTRAINT "PK_da4a7d532438f40803925c100a3" PRIMARY KEY ("id"))`,
  `CREATE INDEX "zonas_geo_geom_idx" ON "zonas_geo" USING gist ("geom")`,
  `CREATE INDEX "zonas_geo_carga_idx" ON "zonas_geo" ("id_carga")`,
  `ALTER TABLE "inmuebles_geo" ADD CONSTRAINT "FK_239218f877bac53fc077760d424" FOREIGN KEY ("id_carga") REFERENCES "cargas"("id_carga") ON DELETE NO ACTION ON UPDATE NO ACTION`,
  `ALTER TABLE "zonas_geo" ADD CONSTRAINT "FK_25c52217e8fe91fd49568ed3d44" FOREIGN KEY ("id_carga") REFERENCES "cargas"("id_carga") ON DELETE NO ACTION ON UPDATE NO ACTION`,
];

const BAJAR = [
  `ALTER TABLE "zonas_geo" DROP CONSTRAINT "FK_25c52217e8fe91fd49568ed3d44"`,
  `ALTER TABLE "inmuebles_geo" DROP CONSTRAINT "FK_239218f877bac53fc077760d424"`,
  `DROP TABLE "zonas_geo"`,
  `DROP TABLE "inmuebles_geo"`,
  `DROP TABLE "parametros_modelo"`,
  `DROP TABLE "cargas"`,
  // La extensión no se quita: puede usarla otro esquema de la misma base.
];

export class Inicial1765317600000 implements MigrationInterface {
  name = "Inicial1765317600000";

  async up(consultas: QueryRunner): Promise<void> {
    for (const sql of SUBIR) await consultas.query(sql);
  }

  async down(consultas: QueryRunner): Promise<void> {
    for (const sql of BAJAR) await consultas.query(sql);
  }
}
