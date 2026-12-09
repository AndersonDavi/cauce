# infra

Todo Cauce en un equipo con Docker: nginx (sirve el front y es la única entrada), la API y la base de datos.

```
navegador ──> 127.0.0.1:8080 ──> web (nginx) ──/api──> api (NestJS, 8787) ──> db (Postgres con PostGIS)
```

Solo `web` publica un puerto, y solo en `127.0.0.1`. La API y la base quedan dentro de la red de Docker.

## Levantar

```bash
cp .env.example .env        # define POSTGRES_PASSWORD y SECRETO_SESION (invéntalos; el .env nunca se sube)
docker compose up -d --build
```

- Aplicación: `http://127.0.0.1:8080`
- API: `http://127.0.0.1:8080/api/v1/salud`
- Documentación de la API: `http://127.0.0.1:8080/api/v1/docs`
- Usuarios de prueba: ver [apps/api/README.md](../apps/api/README.md#usuarios-de-prueba).

La primera vez, la API carga el sample del reto en la base. Los datos quedan en el volumen `datos_db` y sobreviven a
reinicios: la carga inicial no se repite.

Para apagar: `docker compose down` (agrega `-v` solo si quieres borrar los datos de la base).

Sin base de datos (la API guarda en memoria): pon `ALMACEN=memoria` en `.env` y usa
`docker compose up -d --build --no-deps api web`.

## Archivos

| Archivo | Qué es |
| --- | --- |
| `docker-compose.yml` (raíz) | Los tres servicios y sus variables |
| `infra/api.Dockerfile` | Imagen de la API; corre con `tsx`, como en desarrollo |
| `infra/web.Dockerfile` | Compila el front en modo real (con el sample, que la vista de cargas ofrece de ejemplo) y lo deja en nginx |
| `infra/nginx.conf` | Front estático, reenvío de `/api` y tamaño máximo de las cargas (25 MB) |

## Notas de despliegue

- **Equipo ARM (Mac con Apple Silicon):** la imagen `postgis/postgis` solo existe para amd64. Pon en `.env`
  una con soporte arm64, por ejemplo `IMAGEN_POSTGIS=imresamu/postgis:17-3.5-alpine`.
- **Ver los datos espaciales:** las tablas `inmuebles_geo` y `zonas_geo` se pueden abrir en QGIS. La base no publica
  puertos; para una consulta rápida: `docker compose exec db psql -U cauce -d cauce`.
- **Cloudflare Tunnel:** el túnel apunta a `http://127.0.0.1:8080`. No hace falta abrir ningún puerto.
- **Front en modo mock** (respaldo sin API): `docker compose build --build-arg VITE_API=mock web`.
