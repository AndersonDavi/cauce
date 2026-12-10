import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { PREFIJO_API } from "@cauce/contrato";
import { AppModule } from "./app.module.js";
import { ErroresFilter } from "./common/errores.filter.js";
import type { Config } from "./config.js";

/** Arma la aplicación completa. La usan el arranque y los tests. */
export async function crearApp(config: Config, opciones: { silenciosa?: boolean } = {}): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.con(config), opciones.silenciosa ? { logger: false } : {});
  app.setGlobalPrefix(PREFIJO_API);
  // Detrás de nginx (y del túnel): la IP del cliente viene en X-Forwarded-For, que solo se cree si llega de la red local.
  (app.getHttpAdapter().getInstance() as { set: (opcion: string, valor: string) => void }).set("trust proxy", "loopback, linklocal, uniquelocal");
  app.useGlobalFilters(new ErroresFilter());

  const documento = new DocumentBuilder()
    .setTitle("Cauce API")
    .setDescription("Plan de prevención del riesgo por zona. Respuestas en JSON y GeoJSON (EPSG:4326).")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup(`${PREFIJO_API}/docs`, app, SwaggerModule.createDocument(app, documento), { jsonDocumentUrl: `${PREFIJO_API}/docs.json` });

  return app;
}
