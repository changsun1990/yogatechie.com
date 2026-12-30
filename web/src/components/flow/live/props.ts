import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { solidMaterial } from "./look";

/** Something that stands or lies with her, where it is on the mat (her coordinates, z up) and how it's turned */
export interface Prop {
  kind: "block" | "bolster" | "wall";
  x: number;
  y: number;
  turn: number;
  height: number;
}

/** Width, height and depth in meters. A block stands on its end, its side or lies flat */
function sizeOf({ kind, height }: Prop): [number, number, number] {
  if (kind === "wall") return [1.7, 0.9, 0.05];
  if (kind === "bolster") return [0.6, height || 0.16, 0.24];
  return height > 0.2 ? [0.15, 0.23, 0.1] : height > 0.12 ? [0.23, 0.15, 0.1] : [0.23, 0.1, 0.15];
}

/** Blocks, bolsters and walls, which come up as she moves into a pose that uses them and go as she leaves it */
export class Props {
  readonly object = new THREE.Group();
  private shown: Prop[] | undefined;

  /** What to show, and how much it has come up, from 0 to 1 */
  show(props: Prop[] | undefined, amount: number) {
    if (props !== this.shown) {
      this.shown = props;
      this.clear();
      for (const prop of props ?? []) this.object.add(this.make(prop));
    }
    this.object.visible = amount > 0.01;
    for (const mesh of this.object.children) mesh.scale.setScalar(Math.max(amount, 0.01));
  }

  private make(prop: Prop) {
    const [width, height, depth] = sizeOf(prop);
    const round = prop.kind === "bolster" ? Math.min(height, depth) * 0.42 : prop.kind === "block" ? 0.006 : 0.004;
    const geometry = new RoundedBoxGeometry(width, height, depth, prop.kind === "bolster" ? 8 : 3, round);
    geometry.translate(0, height / 2, 0);
    // The wall is see-through, or it would hide her legs
    const material = prop.kind === "wall"
      ? new THREE.MeshBasicMaterial({ color: "#e4d3bd", transparent: true, opacity: 0.4, depthWrite: false })
      : solidMaterial(prop.kind === "block" ? "#b98d68" : "#8d7a96", 0.9);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(prop.x, 0, -prop.y);
    mesh.rotation.y = THREE.MathUtils.degToRad(prop.turn);
    // A see-through wall throws no shadow: the lamp's view leaves it out
    if (prop.kind === "wall") mesh.layers.set(1);
    return mesh;
  }

  private clear() {
    for (const mesh of [...this.object.children] as THREE.Mesh[]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      this.object.remove(mesh);
    }
  }
}
