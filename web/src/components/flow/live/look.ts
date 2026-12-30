import * as THREE from "three";

// The videos' light and colors: a warm lamp from her front right that throws a soft shadow, a faint fill, a light
// behind her, and an even glow. Lengths in meters, light in the videos' own watts.

export const clothColors = { skin: "#ecb594", tank: "#3f6652", right: "#ea6f4c", left: "#1d8272", hair: "#4a2a20" };
const MAT = "#93bda2";
const MAT_LINE = "#bcd8c6";

/** The lamp: where it is, and how wide */
const LAMP = new THREE.Vector3(-2.4, 4.2, 3.2);
const LAMP_RADIUS = 0.75;
const LAMP_AIM = new THREE.Vector3(0, 0.75, 0);
const NEAR = 2;
const FAR = 9;
/** Balls standing in for her body in the soft shade where she nears the mat */
export const BALLS = 40;

const shared = {
  lampMap: { value: null as THREE.Texture | null },
  lampView: { value: new THREE.Matrix4() },
  lampScale: { value: 1 },
  balls: { value: Array.from({ length: BALLS }, () => new THREE.Vector4()) },
};
export const balls = shared.balls.value;

const SHADE = /* glsl */ `
uniform highp sampler2D lampMap;
uniform mat4 lampView;
uniform float lampScale;
uniform vec4 balls[${BALLS}];
varying vec3 vPlace;
float lampDepth(vec2 at) {
  // Nothing blocks the lamp outside its view of her
  if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) return 99.0;
  float d = texture2D(lampMap, at).r;
  if (d > 0.9999) return 99.0;
  return ${(NEAR * FAR).toFixed(1)} / (${FAR.toFixed(1)} - d * ${(FAR - NEAR).toFixed(1)});
}
vec2 spot(int i, float n, float turn) {
  float r = sqrt((float(i) + 0.5) / n);
  float a = float(i) * 2.399963 + turn;
  return r * vec2(cos(a), sin(a));
}
/** How much of the lamp shows from here, 0 to 1 */
float lampLight(vec3 facing) {
  vec4 seen = lampView * vec4(vPlace + facing * 0.006, 1.0);
  float z = -seen.z;
  vec2 at = seen.xy / z * lampScale + 0.5;
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float reach = ${LAMP_RADIUS.toFixed(2)} * lampScale;
  float widest = 1.0 / max(z - 2.0, ${NEAR.toFixed(1)}) - 1.0 / z;
  float gate = 0.006, found = 0.0, near = 0.0;
  for (int i = 0; i < 24; i++) {
    // Closer together near the middle, where whatever is right above throws its shadow
    float r = pow((float(i) + 0.5) / 24.0, 1.8);
    float a = float(i) * 2.399963 + turn;
    float d = lampDepth(at + r * vec2(cos(a), sin(a)) * reach * widest);
    // Only what a ray to some part of the lamp could meet
    if (d < z - gate - 0.02 * r && r * widest < 1.4 * (1.0 / d - 1.0 / z) + 0.002) { near += 1.0 / d; found += 1.0; }
  }
  if (found < 0.5) return 1.0;
  float size = max(reach * (near / found - 1.0 / z), 0.0007);
  float lit = 0.0;
  for (int i = 0; i < 32; i++) {
    vec2 s = spot(i, 32.0, turn + 1.3);
    // A point of the lamp sees over a slope it rakes across
    float slack = gate + 0.6 * size / lampScale * z * length(s) * 0.12;
    lit += smoothstep(z - slack - 0.012, z - slack, lampDepth(at + s * size));
  }
  return lit / 32.0;
}
/** How much of the even glow reaches here past her body, 0 to 1 */
float glow(vec3 facing) {
  float hidden = 0.0;
  for (int i = 0; i < ${BALLS}; i++) {
    vec3 to = balls[i].xyz - vPlace;
    float far = dot(to, to);
    float r = balls[i].w;
    hidden += clamp(dot(facing, to) / sqrt(far), 0.0, 1.0) * min(r * r / far, 1.0);
  }
  return exp(-hidden * 0.85);
}
`;

const PLACE = "varying vec3 vPlace;\n";
const SET_PLACE = "\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;\n";

/** Adds the lamp's soft shadow, and on the ground the soft shade under her */
function shade(material: THREE.MeshStandardMaterial, ground: boolean, more?: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = PLACE + shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>${SET_PLACE}`);
    const lights = THREE.ShaderChunk.lights_fragment_begin
      .replace("getSpotLightInfo( spotLight, geometryPosition, directLight );", "getSpotLightInfo( spotLight, geometryPosition, directLight );\n if (UNROLLED_LOOP_INDEX == 0) directLight.color *= lamp;")
      .replace("vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );", `vec3 irradiance = getAmbientLightIrradiance( ambientLightColor )${ground ? " * glow(upward)" : " * mix(vec3(1.62, 1.50, 1.36) * (1.0 + 0.35 * smoothstep(1.1, 0.1, vPlace.y)), vec3(1.0), smoothstep(-0.5, 1.0, upward.y))"};`);
    shader.fragmentShader = SHADE + shader.fragmentShader.replace(
      "#include <lights_fragment_begin>",
      `vec3 upward = inverseTransformDirection(normal, viewMatrix);\nfloat lamp = lampLight(upward);\n${lights}`,
    );
    more?.(shader);
  };
  // Told apart by what each adds, or they would share one program
  material.customProgramCacheKey = () => `flow-${ground ? "ground" : "figure"}-${more ? "clothes" : "plain"}`;
  return material;
}

export const solidMaterial = (color: string, roughness: number) => shade(new THREE.MeshStandardMaterial({ color, roughness }), false);

const rgb = (hex: string) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
};

/** Skin with a tank and leggings painted on, their edges sharp at any size */
export function bodyMaterial() {
  return shade(new THREE.MeshStandardMaterial({ roughness: 0.6 }), false, (shader) => {
    shader.vertexShader = `attribute vec3 restpos; attribute vec4 parts; varying vec3 vRest; varying vec4 vParts;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = restpos; vParts = parts;")}`;
    shader.fragmentShader = /* glsl */ `varying vec3 vRest; varying vec4 vParts;
float edge(float v, float a, float b) {
  float soft = max(0.5 * fwidth(v) - 0.5 * abs(b - a), 0.0);
  return a < b ? smoothstep(a - soft, b + soft, v) : 1.0 - smoothstep(b - soft, a + soft, v);
}
float clothes(out vec3 color) {
  float x = vRest.x, y = vRest.y, z = vRest.z, ax = abs(x), arm = vParts.r;
  float back = edge(y, -0.05, 0.03);
  float legs = edge(arm, 0.5, 0.3) * edge(z - (0.80 + ax * 1.05), 0.0015, -0.0015) * edge(z, 0.1385, 0.1415);
  float neck = mix(ax * ax * 4.5 + 1.318, ax * ax * 3.0 + 1.36, back);
  vec2 hole = vec2((ax - mix(0.222, 0.212, back)) / 0.084, (z - 1.305) / mix(0.100, 0.108, back));
  float tank = edge(z - neck, 0.0012, -0.0012) * edge(dot(hole, hole), 0.985, 1.015) * edge(z, 0.5, 0.6) * edge(arm, 0.9, 0.8);
  color = mix(${rgb(clothColors.skin)}, ${rgb(clothColors.tank)}, tank);
  color = mix(color, x > 0.0 ? ${rgb(clothColors.left)} : ${rgb(clothColors.right)}, legs);
  return max(tank, legs);
}
${shader.fragmentShader
  .replace("#include <color_fragment>", "vec3 worn; float cloth = clothes(worn); diffuseColor.rgb = worn;")
  .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.52, 0.8, cloth);")}`;
  });
}

/** The ground: unseen but for her shadow on it */
function groundMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: `${PLACE}void main() { vec4 at = modelMatrix * vec4(position, 1.0); vPlace = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: /* glsl */ `${SHADE}
void main() {
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 to = vec3(${LAMP.toArray().join(", ")}) - vPlace;
  float direct = 73.8 * normalize(to).y / dot(to, to);
  float even = 1.2;
  float light = (direct * lampLight(up) + even * glow(up)) / (direct + even);
  gl_FragColor = vec4(vec3(0.05, 0.035, 0.02), 1.0 - pow(light, 1.0 / 1.9));
}`,
  });
}

/** Lights, mat and ground, and the lamp's own view of her, which finds what's in shadow */
export class Stage {
  private target = new THREE.WebGLRenderTarget(1536, 1536, { depthTexture: new THREE.DepthTexture(1536, 1536, THREE.UnsignedIntType) });
  private lamp = new THREE.PerspectiveCamera(34, 1, NEAR, FAR);
  private plain = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private ground = new THREE.Group();

  constructor(private scene: THREE.Scene) {
    // An area light of so many watts shines like a point of watts / π
    const light = (color: string, watts: number, x: number, y: number, z: number) => {
      const spot = new THREE.SpotLight(color, watts / Math.PI, 0, Math.PI / 2.2, 0.2, 2);
      spot.position.set(x, y, z);
      spot.target.position.set(0, 1, 0);
      scene.add(spot, spot.target);
    };
    light("#fff0e0", 232, ...(LAMP.toArray() as [number, number, number]));
    light("#ffe6d6", 20, 3.4, 2.2, 2.2);
    light("#fff2e6", 45, 1.5, 3.2, -3.2);
    // Light from all around. The figure gets more from the side and below, off the pale ground
    scene.add(new THREE.AmbientLight("#fff4e8", 1.07));

    this.lamp.position.copy(LAMP);
    this.lamp.lookAt(LAMP_AIM);
    this.lamp.updateMatrixWorld();
    shared.lampMap.value = this.target.depthTexture;
    shared.lampView.value = this.lamp.matrixWorldInverse;
    shared.lampScale.value = 0.5 / Math.tan((this.lamp.fov * Math.PI) / 360);

    const flat = (shape: THREE.Shape, material: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 10).rotateX(-Math.PI / 2), material);
      mesh.position.y = y;
      this.ground.add(mesh);
      return mesh;
    };
    const thick = 0.006;
    flat(rounded(12, 12, 0.1), groundMaterial(), -thick);
    const mat = shade(new THREE.MeshStandardMaterial({ color: MAT, roughness: 0.85 }), true);
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(rounded(1.83, 0.68, 0.045), { depth: thick, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2), mat);
    slab.position.y = -thick;
    this.ground.add(slab);
    const line = rounded(1.83 - 0.055, 0.68 - 0.055, 0.032);
    line.holes.push(rounded(1.83 - 0.067, 0.68 - 0.067, 0.027));
    flat(line, shade(new THREE.MeshStandardMaterial({ color: MAT_LINE, roughness: 0.85 }), true), 0.0006);
    scene.add(this.ground);
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    this.ground.visible = false;
    this.scene.overrideMaterial = this.plain;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.lamp);
    renderer.setRenderTarget(null);
    this.scene.overrideMaterial = null;
    this.ground.visible = true;
    renderer.render(this.scene, camera);
  }

  dispose() {
    this.plain.dispose();
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      (node.material as THREE.Material).dispose();
    });
  }
}

function rounded(length: number, width: number, radius: number) {
  const shape = new THREE.Shape();
  const x = length / 2 - radius;
  const y = width / 2 - radius;
  shape.absarc(x, y, radius, 0, Math.PI / 2, false);
  shape.absarc(-x, y, radius, Math.PI / 2, Math.PI, false);
  shape.absarc(-x, -y, radius, Math.PI, 1.5 * Math.PI, false);
  shape.absarc(x, -y, radius, 1.5 * Math.PI, 2 * Math.PI, false);
  return shape;
}
