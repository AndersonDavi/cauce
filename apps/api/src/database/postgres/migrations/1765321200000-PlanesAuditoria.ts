// Planes de prevención y auditoría. SQL generado por TypeORM a partir de entidades.ts sobre una base con la migración
// inicial ya aplicada. Los nombres van sin esquema: los resuelve el search_path.

import type { MigrationInterface, QueryRunner } from "typeorm";

const SUBIR = [
  `CREATE TABLE "planes" ("orden" BIGSERIAL NOT NULL, "id_plan" text NOT NULL, "id_carga" text NOT NULL, "estado" text NOT NULL, "fecha" TIMESTAMP WITH TIME ZONE NOT NULL, "autor" text NOT NULL, "aprobado_por" text, "plan" jsonb NOT NULL, CONSTRAINT "UQ_ee1533b17e0e84b9385c0865fda" UNIQUE ("id_plan"), CONSTRAINT "PK_c41a29a1b0fb8a38123a09e8766" PRIMARY KEY ("orden"))`,
  `CREATE TABLE "auditoria" ("id" BIGSERIAL NOT NULL, "fecha" TIMESTAMP WITH TIME ZONE NOT NULL, "usuario" text NOT NULL, "accion" text NOT NULL, "detalle" text NOT NULL, CONSTRAINT "PK_135fe98308816fe3a2d458e6637" PRIMARY KEY ("id"))`,
  `CREATE INDEX "auditoria_fecha_idx" ON "auditoria" ("fecha")`,
];

const BAJAR = [`DROP TABLE "auditoria"`, `DROP TABLE "planes"`];

export class PlanesAuditoria1765321200000 implements MigrationInterface {
  name = "PlanesAuditoria1765321200000";

  async up(consultas: QueryRunner): Promise<void> {
    for (const sql of SUBIR) await consultas.query(sql);
  }

  async down(consultas: QueryRunner): Promise<void> {
    for (const sql of BAJAR) await consultas.query(sql);
  }
}
