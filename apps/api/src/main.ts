import { Logger } from "@nestjs/common";
import { PREFIJO_API } from "@cauce/contrato";
import { crearApp } from "./app.js";
import { leerConfig } from "./config.js";

const config = leerConfig();
const app = await crearApp(config);
app.enableShutdownHooks();
await app.listen(config.puerto, config.host);
new Logger("Cauce").log(`API en http://${config.host}:${config.puerto}${PREFIJO_API} (almacén: ${config.almacen})`);
