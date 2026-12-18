import {
  BufferAttribute,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  ShaderMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';

/** Höchste Zahl an Fell-Schichten; pro Darstellung wird davon ein Teil gezeichnet. */
export const MAX_SHELLS = 36;

const vertexShader = /* glsl */ `
  attribute float aShell;
  attribute float aFurScale;
  uniform float uLayers;
  uniform float uFurLength;
  uniform vec3 uGravity;
  uniform float uWind;
  uniform float uTime;
  varying vec3 vRoot;
  varying vec3 vObjNormal;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vH;

  void main() {
    float h = aShell / uLayers;
    vec3 n = normalize(normal);
    float len = uFurLength * aFurScale;
    vec3 p = position + n * len * h;
    // Spitzen biegen sich mit der Schwerkraft und wehen leicht
    vec3 sway = vec3(
      sin(uTime * 1.7 + position.y * 5.0 + position.z * 3.0),
      0.0,
      cos(uTime * 1.3 + position.x * 5.0)
    ) * uWind;
    p += (uGravity + sway) * h * h * len;
    vRoot = position;
    vObjNormal = n;
    vH = h;
    vNormal = normalize(normalMatrix * n);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uRoot;
  uniform vec3 uTip;
  uniform float uDensity;
  uniform vec3 uLightDir;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform float uSkinShade;
  uniform float uGrain;
  uniform float uGloss;
  varying vec3 vRoot;
  varying vec3 vObjNormal;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vH;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    // Haare: Zellen im Raum um die Wurzel, je Zelle ein Haar mit eigener Länge
    // Das Gitter ist schräg gestellt und jedes Haar sitzt zufällig in seiner Zelle, sonst entstehen Reihen
    const mat3 tilt = mat3(0.788, 0.38, -0.484, -0.198, 0.904, 0.378, 0.583, -0.195, 0.789);
    vec3 normal = tilt * vObjNormal;
    vec3 q = tilt * vRoot * uDensity;
    vec3 cell = floor(q);
    float r = hash(cell);
    vec3 jitter = vec3(hash(cell + 3.1), hash(cell + 7.7), hash(cell + 1.9)) - 0.5;
    vec3 f = fract(q) - 0.5 - jitter * 0.55;
    f -= dot(f, normal) * normal;
    float strand = length(f) / (0.7 * (1.0 - vH * 0.75));
    float alive = 1.0 - smoothstep(0.5 + 0.5 * r - 0.08, 0.5 + 0.5 * r, vH);
    float alpha = vH < 0.001 ? 1.0 : alive * (1.0 - smoothstep(0.45, 1.0, strand)) * (1.0 - vH * 0.35);
    if (alpha < 0.01) discard;

    // Farbe: zur Spitze heller, an der Wurzel dunkler
    vec3 base = mix(uRoot, uTip, vH) * (1.0 - uGrain * 0.5 + uGrain * r);
    float occlusion = mix(uSkinShade, 1.0, vH);

    vec3 n = normalize(vNormal);
    float wrap = max((dot(n, uLightDir) + 0.35) / 1.35, 0.0);
    vec3 ambient = mix(uGround, uSky, n.y * 0.5 + 0.5);
    float rim = pow(1.0 - max(dot(n, vViewDir), 0.0), 2.5) * 0.25 * vH;
    float gloss = pow(max(dot(n, normalize(uLightDir + vViewDir)), 0.0), 36.0) * uGloss;
    vec3 color = base * (wrap * 0.72 + ambient * 0.4) * occlusion + rim * uTip + gloss;

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

export interface FurOptions {
  /** Länge der Haare; 0 heißt glatte Oberfläche ohne Schalen. */
  length: number;
  density: number;
  /** Glanzlicht (0 = matt) und Helligkeitsstreuung je Haar (0 = keine). */
  gloss?: number;
  grain?: number;
  /** Fellänge je Ecke (0–1), z. B. kürzer im Gesicht. */
  furScale?: (x: number, y: number, z: number) => number;
}

function furScaleOf(source: BufferGeometry, options: FurOptions): Float32Array {
  const position = source.getAttribute('position');
  const furScale = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    furScale[i] = options.furScale?.(position.getX(i), position.getY(i), position.getZ(i)) ?? 1;
  }
  return furScale;
}

function layered(source: BufferGeometry, shells: number[], options: FurOptions) {
  const geometry = new InstancedBufferGeometry();
  geometry.index = source.index;
  for (const [name, attribute] of Object.entries(source.attributes)) {
    geometry.setAttribute(name, attribute);
  }
  geometry.setAttribute('aShell', new InstancedBufferAttribute(new Float32Array(shells), 1));
  geometry.setAttribute('aFurScale', new BufferAttribute(furScaleOf(source, options), 1));
  geometry.instanceCount = shells.length;
  return geometry;
}

/**
 * Fell aus Schichten: eine deckende Haut und darüber halbdurchsichtige Schalen,
 * die von innen nach außen gezeichnet werden. So entstehen weiche Haarspitzen ohne Körnung.
 * Die Schalen dürfen ein gröberes Netz derselben Form nutzen (`shellSource`): Sie werden
 * vielfach gezeichnet, und im weichen Fell fällt das gröbere Netz nicht auf.
 */
export function createFur(
  source: BufferGeometry,
  options: FurOptions,
  shellSource: BufferGeometry = source,
) {
  const skinGeometry = layered(source, [0], options);
  const shellGeometry = layered(
    shellSource,
    Array.from({ length: MAX_SHELLS }, (_, i) => i + 1),
    options,
  );
  // Die Schalen ragen über die Grundform hinaus
  source.computeBoundingSphere();
  const sphere = source.boundingSphere;
  if (sphere) {
    sphere.radius += options.length * 1.5;
    skinGeometry.boundingSphere = sphere;
    shellGeometry.boundingSphere = sphere.clone();
  }

  const uniforms = {
    uLayers: { value: MAX_SHELLS },
    uFurLength: { value: options.length },
    uDensity: { value: options.density },
    uGravity: { value: new Vector3(0, -0.35, 0.05) },
    uWind: { value: 0.12 },
    uTime: { value: 0 },
    uRoot: { value: new Color() },
    uTip: { value: new Color() },
    uLightDir: { value: new Vector3(0.4, 0.75, 0.55).normalize() },
    uSky: { value: new Color('#fff1e2') },
    uGround: { value: new Color('#b89a8a') },
    /** Abdunklung der Haut unter dem Fell (1 = keine). */
    uSkinShade: { value: options.length > 0 ? 0.78 : 1 },
    uGrain: { value: options.grain ?? 0 },
    uGloss: { value: options.gloss ?? 0 },
  };
  const skin = new ShaderMaterial({ vertexShader, fragmentShader, uniforms });
  const shells = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  return { skinGeometry, shellGeometry, skin, shells, uniforms };
}

export type Fur = ReturnType<typeof createFur>;
