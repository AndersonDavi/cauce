import { Body, Controller, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { Gestor, Usuario } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { GestoresService } from "./gestores.service.js";
import { UsuarioActual } from "./sesion.guard.js";

/** El nombre va en el saludo del correo: sin saltos de línea ni otros caracteres de control. */
const NuevoGestor = z.object({
  nombre: z.string().trim().min(2).max(80).regex(/^\P{Cc}+$/u),
  correo: z.string().trim().max(120).email(),
  rol: z.enum(["planeacion", "campo", "admin_datos"]),
});

// Quién puede cada ruta lo decide el contrato (RUTAS): solo el superadministrador.
@ApiTags("Gestores")
@ApiBearerAuth()
@Controller("usuarios")
export class GestoresController {
  constructor(@Inject(GestoresService) private readonly gestores: GestoresService) {}

  @Get()
  @ApiOperation({ summary: "Todas las cuentas, con su rol y si ya eligieron su clave (activo) o siguen invitadas" })
  listar(): Gestor[] {
    return this.gestores.listar();
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: "Crea la cuenta de un gestor y manda a su correo un enlace (48 horas, un solo uso) para que elija su clave" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["nombre", "correo", "rol"],
      properties: { nombre: { type: "string", example: "Ana Ruiz" }, correo: { type: "string", format: "email" }, rol: { type: "string", enum: ["planeacion", "campo", "admin_datos"] } },
    },
  })
  invitar(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario): Promise<Gestor> {
    const datos = NuevoGestor.safeParse(cuerpo);
    if (!datos.success) throw new ErrorApi(400, "Envía el nombre (2 a 80 caracteres), un correo válido y el rol: planeacion, campo o admin_datos");
    return this.gestores.invitar(datos.data, usuario);
  }

  @Post(":id/invitacion")
  @HttpCode(200)
  @ApiOperation({ summary: "Manda un enlace nuevo a una cuenta que aún no elige su clave; el anterior deja de servir" })
  reenviar(@Param("id") id: string, @UsuarioActual() usuario: Usuario): Promise<Gestor> {
    return this.gestores.reenviar(id, usuario);
  }
}
