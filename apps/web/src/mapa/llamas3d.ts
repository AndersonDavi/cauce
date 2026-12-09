// Llamitas en 3D con three.js, como capa propia de MapLibre (comparten el contexto WebGL del mapa).
// Cada llama es una lágrima naranja con un núcleo amarillo, con mezcla aditiva para que brille, y se mece sola.

import * as THREE from "three";
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapaML } from "maplibre-gl";
import type { FeatureCollection, Punto } from "@cauce/contrato";

/** Perfil de lágrima: ancha abajo, punta arriba. Alto 1, radio máximo ~0,5. */
function perfilLagrima(): THREE.Vector2[] {
  const puntos: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    puntos.push(new THREE.Vector2(0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.9) * Math.pow(1 - t, 0.55), t));
  }
  return puntos;
}

interface Llama {
  grupo: THREE.Group;
  fase: number;
  alto: number;
  lngLat: [number, number];
}

const ESTE_POR_GRADO = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

export function capaLlamas(id: string, brasas: FeatureCollection<Punto, { fase: number }>): CustomLayerInterface {
  let mapa: MapaML;
  let renderer: THREE.WebGLRenderer;
  const escena = new THREE.Scene();
  const camara = new THREE.Camera();
  const geometria = new THREE.LatheGeometry(perfilLagrima(), 14);
  const exterior = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const nucleo = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const llamas: Llama[] = [];

  // Origen común: el centro de todas las llamas. Las posiciones van en metros respecto a él.
  const lons = brasas.features.map((f) => f.geometry.coordinates[0]);
  const lats = brasas.features.map((f) => f.geometry.coordinates[1]);
  const origen: [number, number] = lons.length ? [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2] : [0, 0];

  for (const f of brasas.features) {
    const [lon, lat] = f.geometry.coordinates;
    const fase = f.properties.fase;
    const alto = 9 + ((fase * 997) % 1) * 8;
    const grupo = new THREE.Group();
    const afuera = new THREE.Mesh(geometria, exterior);
    afuera.scale.set(5.5, alto, 5.5);
    const adentro = new THREE.Mesh(geometria, nucleo);
    adentro.scale.set(2.8, alto * 0.55, 2.8);
    grupo.add(afuera, adentro);
    // x = este, z = sur (la y de Mercator crece hacia el sur), y = arriba.
    grupo.position.set((lon - origen[0]) * ESTE_POR_GRADO(origen[1]), 0, -(lat - origen[1]) * 110_540);
    escena.add(grupo);
    llamas.push({ grupo, fase, alto, lngLat: [lon, lat] });
  }

  /**
   * Apoya cada llama sobre el relieve (la altura que da MapLibre ya trae la exageración). Se repite cada segundo
   * mientras se dibuja: el relieve llega por teselas y la animación no deja que el mapa quede quieto ("idle").
   */
  let baseOrigen = 0;
  let ultimoApoyo = 0;
  const apoyar = (ahora: number) => {
    if (ahora - ultimoApoyo < 1000) return;
    ultimoApoyo = ahora;
    const conRelieve = !!mapa.getTerrain();
    baseOrigen = conRelieve ? (mapa.queryTerrainElevation(origen) ?? 0) : 0;
    for (const l of llamas) l.grupo.position.y = conRelieve ? (mapa.queryTerrainElevation(l.lngLat) ?? 0) - baseOrigen : 0;
  };

  return {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      mapa = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      m.on("terrain", () => (ultimoApoyo = 0));
    },
    onRemove() {
      geometria.dispose();
      exterior.dispose();
      nucleo.dispose();
    },
    render(_gl, args: CustomRenderMethodInput) {
      const ahora = performance.now();
      apoyar(ahora);
      const t = ahora / 1000;
      for (const l of llamas) {
        const [afuera, adentro] = l.grupo.children as THREE.Mesh[];
        const latido = 1 + 0.22 * Math.sin(t * 5.2 + l.fase) + 0.1 * Math.sin(t * 9.1 + l.fase * 2);
        afuera!.scale.y = l.alto * latido;
        adentro!.scale.y = l.alto * 0.55 * (1 + 0.3 * Math.sin(t * 7.3 + l.fase));
        l.grupo.rotation.z = 0.12 * Math.sin(t * 2.4 + l.fase);
        l.grupo.rotation.x = 0.08 * Math.sin(t * 1.9 + l.fase * 1.3);
      }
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
