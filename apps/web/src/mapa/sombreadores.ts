// Sombreadores (GLSL) de "Simular amenazas": agua, lodo y partículas. Los colores van en sRGB tal cual se ven.

const RUIDO = /* glsl */ `
float azar(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(azar(i), azar(i + vec2(1.0, 0.0)), f.x), mix(azar(i + vec2(0.0, 1.0)), azar(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * ruido(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v / 0.875;
}
`;

/** Cintas pegadas al terreno (río y lodo): cada vértice sabe a qué lado y a qué distancia del eje está. */
export const VERT_CINTA = /* glsl */ `
attribute float aLado;
attribute float aF;
attribute float aLargo;
attribute float aDist;
attribute vec2 aAnchos;
varying float vLado;
varying float vF;
varying float vLargo;
varying float vDist;
varying vec2 vAnchos;
void main() {
  vLado = aLado; vF = aF; vLargo = aLargo; vDist = aDist; vAnchos = aAnchos;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Agua: llena desde el cauce hasta el borde de la franja alta (uA) y luego de la media (uB).
 * Ondas que corren río abajo, frentes que avanzan hacia afuera mientras sube y espuma en la orilla.
 */
export const FRAG_AGUA = /* glsl */ `
precision highp float;
uniform float uT;
uniform float uA;
uniform float uB;
uniform float uBase;
uniform float uSube;
varying float vLado;
varying float vLargo;
varying float vDist;
varying vec2 vAnchos;
${RUIDO}
void main() {
  float crecida = max(uA, uB);
  float ancho = uBase + (vAnchos.x - uBase) * uA + (vAnchos.y - vAnchos.x) * uB;
  vec2 p = vec2(vLargo, vDist * sign(vLado + 0.0001));
  // Orilla irregular: más quebrada cuanto más se ha salido del cauce.
  float orilla = ancho + (fbm(p * 0.035 + vec2(0.0, uT * 0.05)) - 0.5) * min(ancho * 0.5, 18.0) * crecida;
  float dentro = smoothstep(orilla, orilla - 3.0, vDist);
  if (dentro < 0.01) discard;

  float o1 = fbm(vec2(p.x * 0.045 - uT * 0.55, p.y * 0.08));
  float o2 = ruido(vec2(p.x * 0.11 - uT * 0.95, p.y * 0.16 + uT * 0.12));
  float onda = o1 * 0.6 + o2 * 0.4;
  vec3 color = mix(vec3(0.05, 0.22, 0.60), vec3(0.30, 0.62, 0.97), smoothstep(0.25, 0.75, onda));
  // Lo desbordado va más turbio que el cauce.
  float fuera = smoothstep(uBase, uBase + 25.0, vDist) * crecida;
  color = mix(color, vec3(0.36, 0.44, 0.50), fuera * 0.38);
  // Frentes que se alejan del cauce mientras el agua sube.
  float frente = 0.5 + 0.5 * sin(vDist * 0.22 - uT * 3.2 + o1 * 4.0);
  color += vec3(0.16, 0.20, 0.22) * smoothstep(0.6, 1.0, frente) * (0.35 + 0.65 * uSube);
  // Brillos.
  color += vec3(0.30) * smoothstep(0.70, 0.82, o2);
  // Espuma en la orilla.
  float espuma = smoothstep(orilla - 7.0, orilla - 1.5, vDist) * (0.45 + 0.55 * ruido(p * 0.3 + uT * 0.8)) * (0.25 + 0.75 * crecida);
  color = mix(color, vec3(0.94, 0.97, 1.0), espuma * 0.85);
  gl_FragColor = vec4(color, dentro * mix(0.80, 0.94, espuma));
}
`;

/**
 * Lodo: primero se abre la grieta en lo alto (uGrieta); luego la lengua baja hasta uAvance con el frente en lóbulos,
 * tierra granulada con terrones y piedras, bordes en parches. Arriba queda la cicatriz oscura.
 */
export const FRAG_LODO = /* glsl */ `
precision highp float;
uniform float uT;
uniform float uAvance;
uniform float uVisible;
uniform float uGrieta;
varying float vLado;
varying float vF;
${RUIDO}
void main() {
  float lado = abs(vLado);
  // Bordes laterales quebrados.
  float margen = 0.80 + 0.18 * fbm(vec2(vF * 16.0, sign(vLado) * 3.0));
  float lateral = smoothstep(margen, margen - 0.10, lado);

  // Frente en lóbulos: el centro va adelante.
  float frente = uAvance * 1.06 - lado * lado * 0.07 + (fbm(vec2(vLado * 3.5, 4.2)) - 0.5) * 0.09;
  float cuerpo = smoothstep(frente, frente - 0.018, vF) * step(0.001, uAvance);

  // Tierra removida: grano fino, terrones oscuros y piedras claras. Se mueve con el avance y queda quieta al parar.
  vec2 p = vec2(vLado * 9.0, vF * 30.0 - uAvance * 9.0);
  float grano = fbm(p * 3.0);
  float terron = fbm(p * 0.9 + 5.0);
  vec3 color = mix(vec3(0.25, 0.21, 0.17), vec3(0.50, 0.43, 0.34), grano);
  color = mix(color, vec3(0.17, 0.14, 0.11), smoothstep(0.55, 0.75, terron) * 0.7);
  float piedra = smoothstep(0.80, 0.86, ruido(p * 7.0));
  color = mix(color, vec3(0.66, 0.64, 0.60), piedra * 0.8);
  // Frente más claro: material suelto recién volcado.
  float cerca = smoothstep(frente - 0.10, frente, vF);
  color = mix(color, vec3(0.62, 0.55, 0.44), cerca * 0.5);
  // Cicatriz arriba, donde se desprendió.
  color = mix(color, vec3(0.13, 0.10, 0.08), smoothstep(0.10, 0.0, vF) * 0.7);
  // Bordes deshechos: el material se riega en parches, no en una orilla limpia.
  float riego = smoothstep(0.35, 0.6, fbm(vec2(vLado * 6.0, vF * 40.0)) + (1.0 - lado) * 0.9 - cerca * 0.25);
  cuerpo *= riego;
  float alfa = cuerpo * lateral * 0.93;

  // Grieta: línea oscura quebrada en lo alto, que se abre antes de ceder.
  float eje = 0.035 + (fbm(vec2(vLado * 7.0, 9.1)) - 0.5) * 0.05;
  float grueso = 0.004 + 0.016 * uGrieta;
  float largoG = smoothstep(uGrieta * 0.95, uGrieta * 0.95 - 0.12, lado);
  float grieta = smoothstep(grueso, grueso * 0.4, abs(vF - eje)) * largoG * step(0.01, uGrieta);
  color = mix(color, vec3(0.07, 0.04, 0.02), grieta);
  alfa = max(alfa, grieta * 0.95);

  alfa *= uVisible;
  if (alfa < 0.01) discard;
  gl_FragColor = vec4(color, alfa);
}
`;

/** Partículas (puntos): el tamaño va en metros y se pasa a píxeles con la escala de la cámara. */
export const VERT_PARTICULAS = /* glsl */ `
attribute float aTam;
attribute vec4 aColor;
uniform float uEscala;
uniform float uMaximo;
varying vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aTam <= 0.0 ? 0.0 : clamp(aTam * uEscala / max(gl_Position.w, 0.0001), 1.0, uMaximo);
}
`;

/** Disco suave: llamas, chispas, humo y polvo. */
export const FRAG_DISCO = /* glsl */ `
precision mediump float;
varying vec4 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.15, d);
  if (vColor.a * a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}
`;

/** Gota de lluvia: trazo fino, algo inclinado. */
export const FRAG_GOTA = /* glsl */ `
precision mediump float;
varying vec4 vColor;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a = smoothstep(0.07, 0.0, abs(q.x + q.y * 0.22)) * smoothstep(0.5, 0.15, abs(q.y));
  if (vColor.a * a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}
`;
