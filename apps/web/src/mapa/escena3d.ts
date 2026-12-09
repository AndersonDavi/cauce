// Escena three.js de "Simular amenazas", como capa propia de MapLibre (comparte el contexto WebGL del mapa):
// - Incendio: focos de varias llamas juntas (lágrima naranja con núcleo amarillo, mezcla aditiva).
// - Deslizamiento: rocas que ruedan cuesta abajo, repartidas en el ancho del abanico de lodo.
// Todo va en mallas instanciadas (tres llamadas de dibujo) y la altura del relieve se consulta cada 2 s, no por cuadro.

import * as THREE from "three";
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapaML } from "maplibre-gl";
import type { Posicion } from "@cauce/contrato";
import { crearMunequitos, type Cauce3d } from "./munequitos";

export interface Foco {
  id_zona: string;
  lngLat: Posicion;
  fase: number;
}

export interface Ladera {
  id_zona: string;
  centro: Posicion;
  /** Radio de la zona de amenaza alta, en metros. */
  radio: number;
  /** Radio de la zona de amenaza media (m): el lodo no pasa de ahí. */
  radioMedia: number;
  /**
   * Del punto más alto del borde de la zona alta, cuesta abajo, hasta el borde de la zona media.
   * Se calcula con el relieve cuando está disponible.
   */
  ruta: Posicion[] | null;
  /** Altura del relieve en cada punto de la ruta. */
  alturas: number[];
}

export interface Escena3d {
  focos: Foco[];
  laderas: Ladera[];
  /** Cauces de las zonas de inundación (para los muñequitos que arrastra la corriente). */
  cauces: Cauce3d[];
}

/** Reloj compartido con las capas de MapLibre: lo avanza el bucle de animación del mapa. */
export const reloj = { t: 0 };
/** Zonas que pasan los filtros (null: todas). Los focos y laderas de otras zonas no se dibujan. */
export const filtroEscena: { zonas: Set<string> | null } = { zonas: null };
/** Tema del mapa: en claro las llamas van con mezcla normal (la aditiva sobre fondo claro se lava a gris). */
export const apariencia = { oscuro: true };
const seVe = (id: string) => !filtroEscena.zonas || filtroEscena.zonas.has(id);

/** Ciclo del deslizamiento (s): avance de 0 a 1 y visibilidad, iguales para el lodo y las rocas. */
export const CICLO_DESLIZAMIENTO = 7;
export const suave = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
/** Ciclo del agua (s): llena la franja alta (0-35 %), luego la media (35-60 %), se sostiene y baja (80-100 %). */
export const CICLO_AGUA = 10;
export function estadoAgua(t: number) {
  const c = (t % CICLO_AGUA) / CICLO_AGUA;
  const baja = 1 - suave((c - 0.8) / 0.2);
  return { a: suave(c / 0.35) * baja, b: suave((c - 0.35) / 0.25) * baja };
}
export function estadoDeslizamiento(t: number) {
  const c = (t % CICLO_DESLIZAMIENTO) / CICLO_DESLIZAMIENTO;
  return { avance: suave(c / 0.7), visible: suave(c / 0.06) * (1 - suave((c - 0.82) / 0.18)) };
}

const LENGUAS_POR_FOCO = 6;
const ROCAS_POR_LADERA = 18;
const M_LAT = 110_540;

/** Perfil de lágrima: ancha abajo, punta arriba. Alto 1, radio máximo ~0,5. */
function perfilLagrima(): THREE.Vector2[] {
  const puntos: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    puntos.push(new THREE.Vector2(0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.9) * Math.pow(1 - t, 0.55), t));
  }
  return puntos;
}

/** Medio ancho del abanico de lodo (m) en la fracción f de la ruta: angosto arriba, se abre al bajar. */
export const semiancho = (l: Ladera, f: number) => l.radio * (0.22 + 0.6 * f);

/** Interpola la ruta en la fracción f (0-1): punto, altura y dirección. */
function enRuta(l: Ladera, f: number) {
  const ruta = l.ruta!;
  const x = Math.min(0.9999, Math.max(0, f)) * (ruta.length - 1);
  const i = Math.floor(x);
  const k = x - i;
  const a = ruta[i]!;
  const b = ruta[i + 1]!;
  return {
    lon: a[0] + (b[0] - a[0]) * k,
    lat: a[1] + (b[1] - a[1]) * k,
    alt: (l.alturas[i] ?? 0) + ((l.alturas[i + 1] ?? 0) - (l.alturas[i] ?? 0)) * k,
    dir: [b[0] - a[0], b[1] - a[1]] as const,
  };
}

export function capaEscena3d(id: string, escena3d: Escena3d): CustomLayerInterface {
  let mapa: MapaML;
  let renderer: THREE.WebGLRenderer;
  const escena = new THREE.Scene();
  const camara = new THREE.Camera();
  const { focos, laderas, cauces } = escena3d;

  // Origen común: el centro de todos los elementos. Las posiciones van en metros respecto a él.
  const todos = [...focos.map((f) => f.lngLat), ...laderas.map((l) => l.centro)];
  const lons = todos.map((p) => p[0]);
  const lats = todos.map((p) => p[1]);
  const origen: Posicion = todos.length ? [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2] : [0, 0];
  const mEste = 111_320 * Math.cos((origen[1] * Math.PI) / 180);
  const local = (lon: number, lat: number) => [(lon - origen[0]) * mEste, -(lat - origen[1]) * M_LAT] as const;

  // Llamas: por foco, una lengua central grande y cuatro más pequeñas alrededor.
  const lagrima = new THREE.LatheGeometry(perfilLagrima(), 12);
  const matExterior = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const matNucleo = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const nLlamas = focos.length * LENGUAS_POR_FOCO;
  const exterior = new THREE.InstancedMesh(lagrima, matExterior, Math.max(1, nLlamas));
  const nucleo = new THREE.InstancedMesh(lagrima, matNucleo, Math.max(1, nLlamas));
  const lenguas = focos.flatMap((f, i) =>
    Array.from({ length: LENGUAS_POR_FOCO }, (_, k) => {
      const centro = k === 0;
      const ang = (k / (LENGUAS_POR_FOCO - 1)) * Math.PI * 2 + i;
      const sep = centro ? 0 : 3.2 + ((i * 7 + k * 3) % 5) * 0.4;
      return {
        foco: i,
        dx: Math.cos(ang) * sep,
        dz: Math.sin(ang) * sep,
        alto: centro ? 16 + (i % 3) * 2 : 7 + ((i + k) % 4) * 1.6,
        ancho: centro ? 7 : 4.2,
        fase: f.fase + k * 1.7,
      };
    }),
  );
  const alturaFoco = new Float32Array(focos.length);

  // Rocas: icosaedros facetados en tonos de tierra.
  const matRoca = new THREE.MeshLambertMaterial({ flatShading: true });
  const nRocas = laderas.length * ROCAS_POR_LADERA;
  const rocas = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), matRoca, Math.max(1, nRocas));
  const tonos = [0x7a5230, 0x8d6a45, 0x5e4630, 0x9a7b55];
  const datosRocas = laderas.flatMap((_, i) =>
    Array.from({ length: ROCAS_POR_LADERA }, (_, k) => {
      rocas.setColorAt(i * ROCAS_POR_LADERA + k, new THREE.Color(tonos[(i + k) % tonos.length]!));
      return { ladera: i, atraso: (k % 3) * 0.04 + k * 0.01, lado: ((k * 37) % 9) / 8 - 0.5, tam: 5 + ((k * 13) % 5) * 1.1 };
    }),
  );
  for (const m of [exterior, nucleo, rocas]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    escena.add(m);
  }
  // EXPERIMENTO: muñequitos huyendo del fuego, arrastrados por el agua y por el lodo.
  const munequitos = crearMunequitos(focos.length, cauces, laderas.length);
  escena.add(...munequitos.mallas);
  const alturaCauce: number[][] = cauces.map((r) => r.linea.map(() => 0));
  escena.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2a1a, 1.6), new THREE.DirectionalLight(0xffffff, 1.4));

  let baseOrigen = 0;
  let ultimaConsulta = 0;
  /** Altura del relieve (ya exagerada) bajo cada foco y cada punto de las rutas. */
  const consultarAlturas = (ahora: number) => {
    if (ahora - ultimaConsulta < 2000) return;
    ultimaConsulta = ahora;
    const relieve = !!mapa.getTerrain();
    const altura = (p: Posicion) => (relieve ? (mapa.queryTerrainElevation(p) ?? 0) : 0);
    baseOrigen = altura(origen);
    focos.forEach((f, i) => (alturaFoco[i] = altura(f.lngLat) - baseOrigen));
    for (const l of laderas) if (l.ruta) l.alturas = l.ruta.map((p) => altura(p) - baseOrigen);
    cauces.forEach((r, i) => (alturaCauce[i] = r.linea.map((p) => altura(p) - baseOrigen)));
  };

  const auxiliar = new THREE.Object3D();
  const eje = new THREE.Vector3();

  return {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      mapa = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      m.on("terrain", () => (ultimaConsulta = 0));
    },
    onRemove() {
      lagrima.dispose();
      matExterior.dispose();
      matNucleo.dispose();
      rocas.geometry.dispose();
      matRoca.dispose();
      munequitos.liberar();
    },
    render(_gl, args: CustomRenderMethodInput) {
      if (matExterior.userData.oscuro !== apariencia.oscuro) {
        const o = apariencia.oscuro;
        matExterior.userData.oscuro = o;
        matExterior.blending = matNucleo.blending = o ? THREE.AdditiveBlending : THREE.NormalBlending;
        matExterior.color.set(o ? 0xff5a1f : 0xe8501a);
        matNucleo.color.set(o ? 0xffd166 : 0xffb627);
        matExterior.opacity = o ? 0.85 : 0.92;
        matNucleo.opacity = o ? 0.95 : 1;
        matExterior.needsUpdate = matNucleo.needsUpdate = true;
      }
      consultarAlturas(performance.now());
      const t = reloj.t;

      lenguas.forEach((l, j) => {
        const f = focos[l.foco]!;
        const [x, z] = local(f.lngLat[0], f.lngLat[1]);
        const latido = 1 + 0.22 * Math.sin(t * 5.2 + l.fase) + 0.1 * Math.sin(t * 9.1 + l.fase * 2);
        auxiliar.position.set(x + l.dx, alturaFoco[l.foco]!, z + l.dz);
        auxiliar.rotation.set(0.08 * Math.sin(t * 1.9 + l.fase * 1.3), 0, 0.12 * Math.sin(t * 2.4 + l.fase));
        const ver = seVe(f.id_zona) ? 1 : 0;
        auxiliar.scale.set(l.ancho * ver, l.alto * latido * ver, l.ancho * ver);
        auxiliar.updateMatrix();
        exterior.setMatrixAt(j, auxiliar.matrix);
        auxiliar.scale.set(l.ancho * 0.5 * ver, l.alto * 0.55 * (1 + 0.3 * Math.sin(t * 7.3 + l.fase)) * ver, l.ancho * 0.5 * ver);
        auxiliar.updateMatrix();
        nucleo.setMatrixAt(j, auxiliar.matrix);
      });
      exterior.instanceMatrix.needsUpdate = true;
      nucleo.instanceMatrix.needsUpdate = true;

      // Las rocas van en el frente del lodo, un poco escalonadas, y giran según lo que avanzan.
      const { avance, visible } = estadoDeslizamiento(t);
      datosRocas.forEach((r, j) => {
        const l = laderas[r.ladera]!;
        if (!l.ruta || visible <= 0.01 || !seVe(l.id_zona)) {
          auxiliar.scale.setScalar(0);
        } else {
          const f = Math.max(0, avance - r.atraso);
          const p = enRuta(l, f);
          const [x, z] = local(p.lon, p.lat);
          const [dx, dz] = [p.dir[0] * mEste, -p.dir[1] * M_LAT];
          const largo = Math.hypot(dx, dz) || 1;
          const lado = r.lado * 2 * semiancho(l, f) * 0.85;
          const recorrido = f * l.radio * 3;
          auxiliar.position.set(x + (-dz / largo) * lado, p.alt + r.tam * 0.8, z + (dx / largo) * lado);
          eje.set(dz / largo, 0, -dx / largo);
          auxiliar.quaternion.setFromAxisAngle(eje, recorrido / r.tam);
          auxiliar.scale.setScalar(r.tam * Math.min(1, visible * 1.4));
        }
        auxiliar.updateMatrix();
        rocas.setMatrixAt(j, auxiliar.matrix);
        auxiliar.quaternion.identity();
      });
      rocas.instanceMatrix.needsUpdate = true;

      munequitos.actualizar({
        t,
        local,
        seVe,
        focos,
        alturaFoco,
        agua: estadoAgua(t),
        alturaCauce,
        laderas,
        deslizamiento: { avance, visible },
        enLadera: (i, f) => {
          const l = laderas[i]!;
          if (!l.ruta) return null;
          const p = enRuta(l, f);
          const [x, z] = local(p.lon, p.lat);
          return { x, z, alt: p.alt, dx: p.dir[0] * mEste, dz: -p.dir[1] * M_LAT, semiancho: semiancho(l, f) };
        },
      });

      const o = MercatorCoordinate.fromLngLat(origen, baseOrigen);
      const s = o.meterInMercatorCoordinateUnits();
      const modelo = new THREE.Matrix4()
        .makeTranslation(o.x, o.y, o.z)
        .scale(new THREE.Vector3(s, -s, s))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camara.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(modelo);
      renderer.resetState();
      renderer.render(escena, camara);
    },
  };
}
