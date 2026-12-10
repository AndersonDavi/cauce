// Agenda de visitas de campo: qué inmueble visita cada funcionario y qué día. Los nombres van sin esquema: los resuelve
// el search_path.

import type { MigrationInterface, QueryRunner } from "typeorm";

const SUBIR = [
  `CREATE TABLE "visitas_programadas" ("id_programada" text NOT NULL, "id_inmueble" text NOT NULL, "funcionario" text NOT NULL, "fecha" text NOT NULL, "programada_por" text NOT NULL, "creada" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_visitas_programadas" PRIMARY KEY ("id_programada"))`,
];

const BAJAR = [`DROP TABLE "visitas_programadas"`];

export class Agenda1765335600000 implements MigrationInterface {
  name = "Agenda1765335600000";

  async up(consultas: QueryRunner): Promise<void> {
    for (const sql of SUBIR) await consultas.query(sql);
  }

  async down(consultas: QueryRunner): Promise<void> {
    for (const sql of BAJAR) await consultas.query(sql);
  }
}
