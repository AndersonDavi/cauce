// Versión en uso de cada conjunto (POST /cargas/:id/usar). SQL generado por TypeORM a partir de entidades.ts sobre una
// base con las migraciones anteriores ya aplicadas. Los nombres van sin esquema: los resuelve el search_path.
//
// Antes, la vigente era siempre la última carga lista. Al migrar una base que ya tiene cargas, cada conjunto arranca con
// esa misma versión en uso, así que nada cambia hasta que alguien elija otra.

import type { MigrationInterface, QueryRunner } from "typeorm";

const SUBIR = [
  `CREATE TABLE "vigentes" ("conjunto" text NOT NULL, "id_carga" text NOT NULL, "desde" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_ebb9fa9cc270cdfd4f7ff467f6e" PRIMARY KEY ("conjunto"))`,
  `ALTER TABLE "vigentes" ADD CONSTRAINT "FK_691a626d448d19f706b291098b9" FOREIGN KEY ("id_carga") REFERENCES "cargas"("id_carga") ON DELETE NO ACTION ON UPDATE NO ACTION`,
  `INSERT INTO "vigentes" ("conjunto", "id_carga", "desde")
     SELECT DISTINCT ON ("conjunto") "conjunto", "id_carga", "fecha" FROM "cargas"
     WHERE "estado" = 'lista' AND "datos" IS NOT NULL
     ORDER BY "conjunto", "orden" DESC`,
];

const BAJAR = [`ALTER TABLE "vigentes" DROP CONSTRAINT "FK_691a626d448d19f706b291098b9"`, `DROP TABLE "vigentes"`];

export class Vigentes1765332000000 implements MigrationInterface {
  name = "Vigentes1765332000000";

  async up(consultas: QueryRunner): Promise<void> {
    for (const sql of SUBIR) await consultas.query(sql);
  }

  async down(consultas: QueryRunner): Promise<void> {
    for (const sql of BAJAR) await consultas.query(sql);
  }
}
