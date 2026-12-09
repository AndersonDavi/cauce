// Fichas para la familia y visitas de campo. SQL generado por TypeORM a partir de entidades.ts sobre una base con las
// migraciones anteriores ya aplicadas. Los nombres van sin esquema: los resuelve el search_path.

import type { MigrationInterface, QueryRunner } from "typeorm";

const SUBIR = [
  `CREATE TABLE "fichas" ("codigo" text NOT NULL, "id_inmueble" text NOT NULL, "creada_por" text NOT NULL, "fecha" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "UQ_5a1d961db3baa0e8e2e6566b92b" UNIQUE ("id_inmueble"), CONSTRAINT "PK_5e21e2dfa19b8288c00e6e6fa2c" PRIMARY KEY ("codigo"))`,
  `CREATE TABLE "visitas" ("orden" BIGSERIAL NOT NULL, "id_visita" text NOT NULL, "id_inmueble" text NOT NULL, "funcionario" text NOT NULL, "fecha" TIMESTAMP WITH TIME ZONE NOT NULL, "estado_estructural" text, "observaciones" text NOT NULL, CONSTRAINT "UQ_a7923bf6ec3587be7346ad612c1" UNIQUE ("id_visita"), CONSTRAINT "PK_958009c039b864ab0ac6a36fa12" PRIMARY KEY ("orden"))`,
  `CREATE INDEX "visitas_inmueble_idx" ON "visitas" ("id_inmueble")`,
];

const BAJAR = [`DROP TABLE "visitas"`, `DROP TABLE "fichas"`];

export class FichasVisitas1765328400000 implements MigrationInterface {
  name = "FichasVisitas1765328400000";

  async up(consultas: QueryRunner): Promise<void> {
    for (const sql of SUBIR) await consultas.query(sql);
  }

  async down(consultas: QueryRunner): Promise<void> {
    for (const sql of BAJAR) await consultas.query(sql);
  }
}
