// Rutas de la API REST (prefijo /api/v1). Cada ruta dice qué rol la usa y qué devuelve.
// El front en modo mock responde estas mismas rutas con los datos de ejemplo.

import type { Carga, DiferenciaCargas } from "./calidad.js";
import type { InmueblesGeoJSON, InmuebleMapa, LecturaLluvia, EstacionLluvia, EventoHistorico, CostoReferencia, ZonasGeoJSON } from "./dominio.js";
import type { FilaResultados, Indicadores, ParametrosModelo, ResultadoInmueble } from "./modelo.js";
import type {
  AceptacionInvitacion,
  AlertaLluvia,
  CambioClave,
  CambiosPerfil,
  ConfirmacionRecuperacion,
  EntradaAuditoria,
  EstadoIA,
  FichaFamilia,
  CambioRolGestor,
  ConfiguracionSegundoFactor,
  Gestor,
  Invitacion,
  MensajeAsistente,
  Notificacion,
  NuevoGestor,
  PeticionRecuperacion,
  RespuestaAsistente,
  ResumenZonaPublico,
  Rol,
  RespuestaIngreso,
  Sesion,
  VerificacionSegundoFactor,
  Usuario,
  Visita,
  VisitaProgramada,
  FuncionarioCampo,
  NuevaVisitaProgramada,
} from "./operacion.js";
import type { ParametrosPlan, PeticionSimulacion, Plan, Simulacion } from "./plan.js";

export const PREFIJO_API = "/api/v1";

/** Filtros de la lista priorizada y del mapa. */
export interface FiltrosInmuebles {
  localidad?: string;
  barrio?: string;
  id_zona?: string;
  tipo_amenaza?: string;
  nivel?: string;
  id_carga?: string; // por defecto, la última carga lista
}

interface Ruta<Req, Res> {
  metodo: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  ruta: string;
  roles: Rol[];
  /** Solo para tipar; no existe en tiempo de ejecución. */
  _tipos?: { req: Req; res: Res };
}

/** El superadministrador entra a toda ruta que pide sesión: se agrega aquí y no se repite en cada una. */
const conSuperadmin = (roles: Rol[]): Rol[] => (roles.every((r) => r === "publico") || roles.includes("superadmin") ? roles : [...roles, "superadmin"]);

const ruta = <Req, Res>(metodo: Ruta<Req, Res>["metodo"], path: string, roles: Rol[]): Ruta<Req, Res> => ({ metodo, ruta: path, roles: conSuperadmin(roles) });

const FUNCIONARIOS: Rol[] = ["planeacion", "campo", "admin_datos"];

export const RUTAS = {
  // Sesión
  // Con verificación en dos pasos (superadministrador) responde un desafío en vez de la sesión: ver DesafioSegundoFactor.
  login: ruta<{ usuario: string; clave: string }, RespuestaIngreso>("POST", "/auth/login", ["publico"]),
  configurarSegundoFactor: ruta<ConfiguracionSegundoFactor, Sesion>("POST", "/auth/segundo-factor/configurar", ["publico"]),
  verificarSegundoFactor: ruta<VerificacionSegundoFactor, Sesion>("POST", "/auth/segundo-factor", ["publico"]),
  yo: ruta<void, Usuario>("GET", "/auth/yo", FUNCIONARIOS),
  // Perfil propio: nombre y correo; la foto va como multipart (campo `foto`, JPG/PNG/WebP, máx. 2 MB).
  actualizarPerfil: ruta<CambiosPerfil, Usuario>("PATCH", "/auth/yo", FUNCIONARIOS),
  subirFoto: ruta<FormData, Usuario>("PUT", "/auth/yo/foto", FUNCIONARIOS),
  quitarFoto: ruta<void, Usuario>("DELETE", "/auth/yo/foto", FUNCIONARIOS),
  cambiarClave: ruta<CambioClave, void>("POST", "/auth/yo/clave", FUNCIONARIOS),
  // Clave olvidada: responde 204 exista o no la cuenta; el código vence a los 10 minutos y admite 5 intentos.
  recuperarClave: ruta<PeticionRecuperacion, void>("POST", "/auth/recuperar", ["publico"]),
  confirmarRecuperacion: ruta<ConfirmacionRecuperacion, Sesion>("POST", "/auth/recuperar/confirmar", ["publico"]),

  // Gestores: el superadministrador crea la cuenta (nombre, correo y rol) y al correo llega un enlace para elegir la clave.
  gestores: ruta<void, Gestor[]>("GET", "/usuarios", ["superadmin"]),
  invitarGestor: ruta<NuevoGestor, Gestor>("POST", "/usuarios", ["superadmin"]),
  // Manda un enlace nuevo a una cuenta que aún no tiene clave; el anterior deja de servir.
  reenviarInvitacion: ruta<void, Gestor>("POST", "/usuarios/:id/invitacion", ["superadmin"]),
  // Cambiar el rol y quitar o devolver el acceso (#74). Nunca a otro superadministrador ni a la propia cuenta.
  cambiarRolGestor: ruta<CambioRolGestor, Gestor>("PATCH", "/usuarios/:id", ["superadmin"]),
  desactivarGestor: ruta<void, Gestor>("POST", "/usuarios/:id/desactivar", ["superadmin"]),
  reactivarGestor: ruta<void, Gestor>("POST", "/usuarios/:id/reactivar", ["superadmin"]),
  // El enlace del correo: primero se consulta de quién es la invitación y luego se acepta con la clave (abre la sesión).
  invitacion: ruta<{ token: string }, Invitacion>("POST", "/auth/invitacion", ["publico"]),
  aceptarInvitacion: ruta<AceptacionInvitacion, Sesion>("POST", "/auth/invitacion/aceptar", ["publico"]),

  // Vista pública (sin login, solo agregados)
  publicoZonas: ruta<void, ResumenZonaPublico[]>("GET", "/publico/zonas", ["publico"]),
  publicoZonasGeo: ruta<void, ZonasGeoJSON>("GET", "/publico/zonas.geojson", ["publico"]),

  // Datos
  zonas: ruta<void, ZonasGeoJSON>("GET", "/zonas", FUNCIONARIOS),
  inmuebles: ruta<FiltrosInmuebles, InmueblesGeoJSON>("GET", "/inmuebles", FUNCIONARIOS),
  // Sin hogares ni conteos de personas: esos datos no salen de la API ligados a un inmueble.
  inmueble: ruta<void, { inmueble: InmuebleMapa; resultado: ResultadoInmueble }>("GET", "/inmuebles/:id", FUNCIONARIOS),
  eventos: ruta<void, EventoHistorico[]>("GET", "/eventos", FUNCIONARIOS),
  costos: ruta<void, CostoReferencia[]>("GET", "/costos", FUNCIONARIOS),

  // Cargas e historial
  subirCarga: ruta<FormData, Carga>("POST", "/cargas", ["admin_datos", "planeacion"]),
  cargas: ruta<void, Carga[]>("GET", "/cargas", FUNCIONARIOS),
  carga: ruta<void, Carga>("GET", "/cargas/:id", FUNCIONARIOS),
  diferencia: ruta<{ desde: string; hasta: string }, DiferenciaCargas>("GET", "/cargas/diferencia", FUNCIONARIOS),
  /** Vuelve a usar una versión anterior (lista) de su conjunto: queda como vigente y los resultados se recalculan. */
  usarCarga: ruta<void, Carga>("POST", "/cargas/:id/usar", ["admin_datos", "planeacion"]),

  // Modelo y resultados
  parametros: ruta<void, ParametrosModelo>("GET", "/modelo/parametros", FUNCIONARIOS),
  guardarParametros: ruta<ParametrosModelo, ParametrosModelo>("PUT", "/modelo/parametros", ["planeacion"]),
  resultados: ruta<FiltrosInmuebles, ResultadoInmueble[]>("GET", "/resultados", FUNCIONARIOS),
  resultadosCsv: ruta<void, FilaResultados[]>("GET", "/resultados.csv", FUNCIONARIOS),
  indicadores: ruta<FiltrosInmuebles, Indicadores>("GET", "/indicadores", FUNCIONARIOS),

  // Lo que se mueve en vivo (pesos, cortes, presupuesto, filtros): indicadores, plan y después, solo con agregados.
  simulacion: ruta<PeticionSimulacion, Simulacion>("POST", "/simulacion", FUNCIONARIOS),

  // Plan
  simularPlan: ruta<ParametrosPlan, Plan>("POST", "/planes/simular", ["planeacion"]),
  guardarPlan: ruta<ParametrosPlan, Plan>("POST", "/planes", ["planeacion"]),
  planes: ruta<void, Plan[]>("GET", "/planes", FUNCIONARIOS),
  plan: ruta<void, Plan>("GET", "/planes/:id", FUNCIONARIOS),
  aprobarPlan: ruta<void, Plan>("POST", "/planes/:id/aprobar", ["planeacion"]),

  // Lluvia y alertas
  estaciones: ruta<void, EstacionLluvia[]>("GET", "/lluvia/estaciones", FUNCIONARIOS),
  lluvia: ruta<{ id_estacion?: string; desde?: string; hasta?: string }, LecturaLluvia[]>("GET", "/lluvia", FUNCIONARIOS),
  alertas: ruta<void, AlertaLluvia[]>("GET", "/alertas", [...FUNCIONARIOS, "publico"]),
  // Simulacro: lluvia sobre el umbral en una zona, ahora; deja la alerta y sus borradores, que salen solos si nadie los revisa.
  simularAlerta: ruta<{ id_zona: string }, AlertaLluvia>("POST", "/alertas/simular", ["planeacion"]),

  // Notificaciones
  enviarNotificacion: ruta<Omit<Notificacion, "id_notificacion" | "estado" | "fecha" | "destino_enmascarado">, Notificacion>("POST", "/notificaciones", ["planeacion"]),
  notificaciones: ruta<void, Notificacion[]>("GET", "/notificaciones", FUNCIONARIOS),
  // Los avisos nacen como borrador (a mano o por una alerta de lluvia) y solo salen cuando planeación los aprueba.
  aprobarNotificacion: ruta<{ id: string; mensaje?: string }, Notificacion>("POST", "/notificaciones/:id/aprobar", ["planeacion"]),
  descartarNotificacion: ruta<{ id: string }, void>("POST", "/notificaciones/:id/descartar", ["planeacion"]),
  // Si un aviso ya enviado resultó falso: se manda a la misma zona y por el mismo canal un mensaje que levanta la alerta.
  aclararNotificacion: ruta<{ id: string; mensaje?: string }, Notificacion>("POST", "/notificaciones/:id/aclarar", ["planeacion"]),

  // Ficha para la familia: se crea un código por vivienda y se abre sin cuenta (enlace o QR).
  crearFicha: ruta<{ id_inmueble: string }, { codigo: string }>("POST", "/fichas", ["planeacion", "campo"]),
  ficha: ruta<void, FichaFamilia>("GET", "/fichas/:codigo", ["publico", ...FUNCIONARIOS]),

  // Campo
  visitas: ruta<{ funcionario?: string }, Visita[]>("GET", "/visitas", ["campo", "planeacion"]),
  registrarVisita: ruta<Omit<Visita, "id_visita" | "fecha">, Visita>("POST", "/visitas", ["campo"]),
  funcionariosCampo: ruta<void, FuncionarioCampo[]>("GET", "/visitas/funcionarios", ["campo", "planeacion"]),
  agendaVisitas: ruta<{ funcionario?: string }, VisitaProgramada[]>("GET", "/visitas/agenda", ["campo", "planeacion"]),
  programarVisita: ruta<NuevaVisitaProgramada, VisitaProgramada>("POST", "/visitas/agenda", ["campo", "planeacion"]),
  quitarVisitaProgramada: ruta<void, void>("DELETE", "/visitas/agenda/:id", ["campo", "planeacion"]),

  // IA (QVAC): redacta a partir de datos ya calculados
  redactar: ruta<{ tipo: "zona" | "mensaje"; id: string; canal?: string }, { texto: string; fuente: "qvac" | "plantilla" }>("POST", "/ia/redactar", ["planeacion", "campo"]),
  // Asistente: responde con herramientas del motor (indicadores, simular plan, zonas, última carga); la IA no pone cifras.
  preguntar: ruta<{ pregunta: string; historial: MensajeAsistente[]; vista?: string }, RespuestaAsistente>("POST", "/ia/preguntar", FUNCIONARIOS),
  // Qué modelo responde y qué tan rápido (última respuesta), para el panel "IA local · QVAC".
  estadoIA: ruta<void, EstadoIA>("GET", "/ia/estado", FUNCIONARIOS),

  // Auditoría
  auditoria: ruta<void, EntradaAuditoria[]>("GET", "/auditoria", ["planeacion", "admin_datos"]),
} as const;

export type NombreRuta = keyof typeof RUTAS;
