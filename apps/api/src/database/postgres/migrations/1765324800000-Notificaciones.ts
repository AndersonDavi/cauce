// Notificaciones de la bandeja de avisos. SQL generado por TypeORM a partir de entidades.ts sobre una base con las
// migraciones anteriores ya aplicadas. Los nombres van sin esquema: los resuelve el search_path.

import type { MigrationInterface, QueryRunner } from "typeorm";

const SUBIR = [
  `CREATE TABLE "notificaciones" ("orden" BIGSERIAL NOT NULL, "id_notificacion" text NOT NULL, "id_zona" text, "id_alerta" text, "estado" text NOT NULL, "descartada" boolean NOT NULL DEFAULT false, "notificacion" jsonb NOT NULL, "descarte" jsonb, CONSTRAINT "UQ_ff498b8eb6b226a9fc52889ddac" UNIQUE ("id_notificacion"), CONSTRAINT "PK_e0779816ca5a8b69c86948c6cae" PRIMARY KEY ("orden"))`,
  `CREATE INDEX "notificaciones_alerta_idx" ON "notificaciones" ("id_alerta")`,
];

const BAJAR = [`DROP TABLE "notificaciones"`];

export class Notificaciones1765324800000 implements MigrationInterface {
  name = "Notificaciones1765324800000";

  async up(consultas: QueryRunner): Promise<void> {
    for (const sql of SUBIR) await consultas.query(sql);
  }

  async down(consultas: QueryRunner): Promise<void> {
    for (const sql of BAJAR) await consultas.query(sql);
  }
}
