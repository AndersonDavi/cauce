// EXPERIMENTO (rama exp/munequitos): muñequitos en "Simular amenazas".
// - Incendio: salen corriendo desde cada foco con los brazos arriba, en zigzag, y se desvanecen al alejarse.
// - Inundación: los arrastra la corriente del cauce, medio hundidos y agitando los brazos; solo con el agua alta.
// - Deslizamiento: van en el frente del lodo dando tumbos.
// Cada muñequito son seis piezas (torso, cabeza, dos piernas, dos brazos) en cuatro mallas instanciadas. Escala de
// caricatura (~12 m de alto), como las llamas, para que se vean a zoom de barrio.

import * as THREE from "three";
import type { Posicion } from "@cauce/contrato";

export interface Cauce3d {
  id_zona: string;
  linea: Posicion[];
  /** Anchos del agua en metros (como en la capa "agua"): base, más la franja alta y la media según el nivel. */
  base: number;
  alta: number;
  media: number;
}

type Tipo = "fuego" | "agua" | "lodo";
interface Figura {
  tipo: Tipo;
  /** Índice del foco, cauce o ladera. */
  ref: number;
  fase: number;
  ang: number;
  lado: number;
}

const CORREDORES_POR_FOCO = 2;
/** Uno cada tantos metros de cauce (entre 4 y 40 por cauce). */
const METROS_POR_NAUFRAGO = 90;
const ARRASTRADOS_POR_LADERA = 4;
const CICLO_CARRERA = 5;
/** Escala de caricatura: el modelo mide ~6 m y se dibuja al doble. */
const TAMANO = 2;

/** Lo que el muñequito necesita saber de la escena en cada cuadro. */
export interface ContextoMunequitos {
  t: number;
  local: (lon: number, lat: number) => readonly [number, number];
  seVe: (id_zona: string) => boolean;
  focos: { id_zona: string; lngLat: Posicion }[];
  alturaFoco: Float32Array;
  /** Nivel del agua: a = franja alta (0-1), b = franja media (0-1). */
  agua: { a: number; b: number };
  /** Altura del relieve en cada vértice de cada cauce. */
  alturaCauce: number[][];
  /** Punto del frente del lodo de la ladera i en la fracción f (null si la ruta aún no está). */
  enLadera: (i: number, f: number) => { x: number; z: number; alt: number; dx: number; dz: number; semiancho: number } | null;
  laderas: { id_zona: string }[];
  deslizamiento: { avance: number; visible: number };
}

const suave = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

export function crearMunequitos(nFocos: number, cauces: Cauce3d[], nLaderas: number) {
  const figuras: Figura[] = [];
  let semilla = 11;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < nFocos; i++)
    for (let k = 0; k < CORREDORES_POR_FOCO; k++) figuras.push({ tipo: "fuego", ref: i, fase: azar() * CICLO_CARRERA, ang: azar() * Math.PI * 2, lado: 0 });
  cauces.forEach((r, i) => {
    let largo = 0;
    for (let k = 1; k < r.linea.length; k++) {
      const [a, b] = [r.linea[k - 1]!, r.linea[k]!];
      largo += Math.hypot((b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110_540);
    }
    const cuantos = Math.min(40, Math.max(4, Math.round(largo / METROS_POR_NAUFRAGO)));
    for (let k = 0; k < cuantos; k++) figuras.push({ tipo: "agua", ref: i, fase: k / cuantos + azar() * (0.5 / cuantos), ang: azar() * Math.PI * 2, lado: azar() * 2 - 1 });
  });
  for (let i = 0; i < nLaderas; i++)
    for (let k = 0; k < ARRASTRADOS_POR_LADERA; k++) figuras.push({ tipo: "lodo", ref: i, fase: k * 0.035 + azar() * 0.02, ang: azar() * Math.PI * 2, lado: azar() * 1.4 - 0.7 });
  const n = Math.max(1, figuras.length);

  // Muñeco blanco de caricatura: cabeza grande y redonda sin cuello, cuerpo de pera, piernas cortas y brazos cortos.
  // La geometría de piernas y brazos se corre para que el giro sea en la cadera y el hombro.
  const geoTorso = new THREE.CapsuleGeometry(1.0, 0.9, 6, 14);
  const geoCabeza = new THREE.SphereGeometry(1.45, 18, 14);
  const geoPierna = new THREE.CapsuleGeometry(0.45, 0.8, 4, 10).translate(0, -0.85, 0);
  const geoBrazo = new THREE.CapsuleGeometry(0.32, 1.0, 4, 8).translate(0, -0.8, 0);
  // Blanco mate con algo de brillo propio, para que se lea también sobre el mapa oscuro.
  const blanco = new THREE.MeshLambertMaterial({ color: 0xf1f1f1, emissive: 0xffffff, emissiveIntensity: 0.16 });
  const torso = new THREE.InstancedMesh(geoTorso, blanco, n);
  const cabeza = new THREE.InstancedMesh(geoCabeza, blanco, n);
  const piernas = new THREE.InstancedMesh(geoPierna, blanco, n * 2);
  const brazos = new THREE.InstancedMesh(geoBrazo, blanco, n * 2);
  const mallas = [torso, cabeza, piernas, brazos];
  for (const m of mallas) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  // Largo acumulado de cada cauce (m) para avanzar a velocidad constante.
  const largos = cauces.map(() => [0]);
  let listos = false;

  const cuerpo = new THREE.Matrix4();
  const pieza = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const uno = new THREE.Vector3(1, 1, 1);
  const cero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tam = new THREE.Vector3();

  /** Matriz de una pieza: posición y giro locales al cuerpo. */
  const parte = (x: number, y: number, z: number, rx = 0, rz = 0) => {
    e.set(rx, 0, rz);
    q.setFromEuler(e);
    v.set(x, y, z);
    return pieza.compose(v, q, uno).premultiply(cuerpo);
  };

  /** Pone el cuerpo en (x, y, z), mirando hacia (dx, dz), con inclinación y escala. Pose: zancada, brazos y si van arriba. */
  const dibujar = (i: number, x: number, y: number, z: number, rumbo: number, inclina: number, giro: THREE.Quaternion | null, escala: number, zancada: number, brazosArriba: number, agita: number) => {
    if (escala <= 0.01) {
      torso.setMatrixAt(i, cero);
      cabeza.setMatrixAt(i, cero);
      piernas.setMatrixAt(2 * i, cero);
      piernas.setMatrixAt(2 * i + 1, cero);
      brazos.setMatrixAt(2 * i, cero);
      brazos.setMatrixAt(2 * i + 1, cero);
      return;
    }
    if (giro) q.copy(giro);
    else q.setFromEuler(e.set(inclina, rumbo, 0, "YXZ"));
    cuerpo.compose(v.set(x, y, z), q, tam.setScalar(escala * TAMANO));
    torso.setMatrixAt(i, parte(0, 2.75, 0));
    cabeza.setMatrixAt(i, parte(0, 5.3, 0));
    piernas.setMatrixAt(2 * i, parte(-0.5, 1.75, 0, zancada));
    piernas.setMatrixAt(2 * i + 1, parte(0.5, 1.75, 0, -zancada));
    // Brazos: abajo balancean contra las piernas; arriba (brazosArriba = 1) se agitan pidiendo ayuda.
    const base = -Math.PI * 0.92 * brazosArriba;
    brazos.setMatrixAt(2 * i, parte(-1.1, 3.55, 0, base - zancada * (1 - brazosArriba), -0.3 - agita));
    brazos.setMatrixAt(2 * i + 1, parte(1.1, 3.55, 0, base + zancada * (1 - brazosArriba), 0.3 + agita));
  };

  const giroLodo = new THREE.Quaternion();
  const eje = new THREE.Vector3();

  function actualizar(c: ContextoMunequitos) {
    const { t } = c;
    if (!listos) {
      cauces.forEach((r, i) => {
        const acc = [0];
        for (let k = 1; k < r.linea.length; k++) {
          const [x0, z0] = c.local(r.linea[k - 1]![0], r.linea[k - 1]![1]);
          const [x1, z1] = c.local(r.linea[k]![0], r.linea[k]![1]);
          acc.push(acc[k - 1]! + Math.hypot(x1 - x0, z1 - z0));
        }
        largos[i] = acc;
      });
      listos = true;
    }

    figuras.forEach((f, i) => {
      if (f.tipo === "fuego") {
        const foco = c.focos[f.ref]!;
        if (!c.seVe(foco.id_zona)) return dibujar(i, 0, 0, 0, 0, 0, null, 0, 0, 0, 0);
        const tc = ((t + f.fase) % CICLO_CARRERA) / CICLO_CARRERA;
        const [x0, z0] = c.local(foco.lngLat[0], foco.lngLat[1]);
        const dist = 8 + 70 * tc;
        const [dx, dz] = [Math.cos(f.ang), Math.sin(f.ang)];
        const zig = 2.2 * Math.sin(t * 3.1 + f.fase * 5);
        const paso = Math.sin(t * 15 + f.fase * 3);
        const escala = suave(tc / 0.12) * (1 - suave((tc - 0.8) / 0.2));
        dibujar(i, x0 + dx * dist - dz * zig, c.alturaFoco[f.ref]! + Math.abs(paso) * 0.5, z0 + dz * dist + dx * zig, Math.atan2(dx, dz), 0.25, null, escala, paso * 0.9, 1, 0.45 * Math.sin(t * 17 + f.fase * 4));
      } else if (f.tipo === "agua") {
        const r = cauces[f.ref]!;
        const nivel = c.agua.a;
        if (!c.seVe(r.id_zona) || nivel < 0.15) return dibujar(i, 0, 0, 0, 0, 0, null, 0, 0, 0, 0);
        const acc = largos[f.ref]!;
        const total = acc[acc.length - 1]! || 1;
        const d = (((f.fase + (t * 22) / total) % 1) + 1) % 1 * total;
        let k = 1;
        while (k < acc.length - 1 && acc[k]! < d) k++;
        const u = (d - acc[k - 1]!) / Math.max(1e-6, acc[k]! - acc[k - 1]!);
        const [xa, za] = c.local(r.linea[k - 1]![0], r.linea[k - 1]![1]);
        const [xb, zb] = c.local(r.linea[k]![0], r.linea[k]![1]);
        const alturas = c.alturaCauce[f.ref] ?? [];
        const h = (alturas[k - 1] ?? 0) + ((alturas[k] ?? 0) - (alturas[k - 1] ?? 0)) * u;
        const largo = Math.hypot(xb - xa, zb - za) || 1;
        const ancho = r.base + r.alta * c.agua.a + r.media * c.agua.b;
        const lado = f.lado * ancho * 0.32;
        const x = xa + (xb - xa) * u + (-(zb - za) / largo) * lado;
        const z = za + (zb - za) * u + ((xb - xa) / largo) * lado;
        // Medio hundidos (el relieve tapa lo que queda abajo): se ven cabeza, hombros y los brazos agitándose.
        const hunde = (-2.4 + 0.5 * Math.sin(t * 2.3 + f.fase * 9)) * TAMANO;
        // Giran sobre sí mismos con la corriente, con los brazos arriba.
        dibujar(i, x, h + hunde, z, t * 2.2 + f.ang, 0.15 * Math.sin(t * 1.7 + f.ang), null, suave((nivel - 0.15) / 0.3), 0.3 * Math.sin(t * 6 + f.ang), 1, 0.35 * Math.sin(t * 9 + f.fase * 7));
      } else {
        const l = c.laderas[f.ref]!;
        const { avance, visible } = c.deslizamiento;
        const p = visible > 0.01 && c.seVe(l.id_zona) ? c.enLadera(f.ref, Math.max(0, avance - f.fase)) : null;
        if (!p) return dibujar(i, 0, 0, 0, 0, 0, null, 0, 0, 0, 0);
        const largo = Math.hypot(p.dx, p.dz) || 1;
        const lado = f.lado * p.semiancho * 0.8;
        // Dan tumbos: giran sobre el eje perpendicular a la bajada, como las rocas.
        eje.set(p.dz / largo, 0, -p.dx / largo);
        // Los empujan las piedras: ruedan rápido y se ladean de un lado a otro.
        giroLodo.setFromAxisAngle(eje, avance * 26 + t * 4 + f.ang).multiply(q.setFromAxisAngle(v.set(0, 0, 1), 0.6 * Math.sin(t * 5 + f.ang)));
        dibujar(i, p.x + (-p.dz / largo) * lado, p.alt + 2.5 * TAMANO, p.z + (p.dx / largo) * lado, 0, 0, giroLodo, Math.min(1, visible * 1.4), 1.1 * Math.sin(t * 11 + f.ang), 0.5, 0.6 * Math.sin(t * 13 + f.fase * 50));
      }
    });
    for (const m of mallas) m.instanceMatrix.needsUpdate = true;
  }

  return {
    mallas,
    actualizar,
    liberar() {
      for (const m of mallas) m.geometry.dispose();
      blanco.dispose();
    },
  };
}
