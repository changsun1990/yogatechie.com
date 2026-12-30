import * as THREE from "three";

// YogaGeek's illustrated look: the teacher on a sage mat in soft light, over the cream backdrop and peach sun the
// player draws behind a see-through canvas. The floor only catches her shadow.

/** The mat's top, which she stands on */
export const FLOOR = 0.006;

const MAT = "#9bb9a5";
const MAT_LINE = "#bcd3c3";

export function buildStage(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight("#fffaf4", "#ead7c5", 1.7));

  const key = new THREE.DirectionalLight("#fff3e8", 1.9);
  key.position.set(-2.2, 5, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 1, far: 14 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 8;
  const fill = new THREE.DirectionalLight("#ffe8da", 0.55);
  fill.position.set(3, 2.2, 2);
  scene.add(key, fill);

  const shadows = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.ShadowMaterial({ color: "#7a5a44", opacity: 0.2 }));
  shadows.rotation.x = -Math.PI / 2;
  shadows.receiveShadow = true;
  scene.add(shadows);

  const mat = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRect(1.83, 0.61, 0.05), { depth: FLOOR, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: MAT, roughness: 0.95 }),
  );
  mat.receiveShadow = true;
  // A lighter line just inside the edge, as printed mats have
  const line = roundedRect(1.83 - 0.06, 0.61 - 0.06, 0.035);
  line.holes.push(roundedRect(1.83 - 0.075, 0.61 - 0.075, 0.03));
  const border = new THREE.Mesh(new THREE.ShapeGeometry(line, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: MAT_LINE, roughness: 0.95 }));
  border.position.y = FLOOR + 0.0005;
  border.receiveShadow = true;
  scene.add(mat, border);
}

/** Frees everything the scene holds on the graphics card */
export function disposeScene(scene: THREE.Scene) {
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

/** A rounded rectangle lying across the floor, long side left to right */
function roundedRect(length: number, width: number, radius: number) {
  const shape = new THREE.Shape();
  const x = length / 2;
  const y = width / 2;
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y);
  shape.quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius);
  shape.quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y);
  shape.quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius);
  shape.quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}
