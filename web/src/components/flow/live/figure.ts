import * as THREE from "three";
import { bodyMaterial, clothColors, solidMaterial } from "./look";

// The teacher from the finished videos, worked out live: joints turn her skin, creases at the shoulders are ironed
// out, and the surface is rounded, the same steps the videos went through. Her shape is measured with z up; the
// player turns the whole scene to stand it up.

type Numbers = Float32Array | Uint16Array | Int16Array | Uint8Array;

interface Packed {
  meta: Record<string, unknown>;
  arrays: Record<string, Numbers>;
}

/** Reads a file of named lists of numbers: the length of its table of contents, that, then the lists */
export async function unpack(url: string): Promise<Packed> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const length = new DataView(buffer).getUint32(0, true);
  const { arrays: contents, ...meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const kinds = { f4: Float32Array, u2: Uint16Array, i2: Int16Array, u1: Uint8Array };
  const arrays: Record<string, Numbers> = {};
  for (const [name, [kind, start, size]] of Object.entries(contents as Record<string, [keyof typeof kinds, number, number]>)) {
    arrays[name] = new kinds[kind](buffer, 4 + length + start, size);
  }
  return { meta, arrays };
}

const NONE = 65535;
/** Ironing: rounds, and how far each goes */
const IRON_ROUNDS = 14;

export class Figure {
  readonly object = new THREE.Group();
  /** Where each joint is, for the soft shade under her */
  readonly joints: Float32Array;
  readonly names: string[];
  readonly parents: number[];
  readonly heads: Float32Array;
  /** The ends of the left hand's finger bones, which the fingers' curl is worked out from */
  readonly tails: Record<string, number[]>;
  private rest: Float32Array;
  private count: Uint8Array;
  private joint: Uint8Array;
  private weight: Uint16Array;
  /** Each joint's turn (9) and shift (3) */
  private moves: Float32Array;
  private skinned: Float32Array;
  private iron: Iron;
  private surface: Surface;
  private geometry = new THREE.BufferGeometry();
  private solids: { mesh: THREE.Mesh; joint: number }[] = [];

  static async load(url: string) {
    return new Figure(await unpack(url));
  }

  private constructor({ meta, arrays }: Packed) {
    this.names = meta.joints as string[];
    this.parents = meta.parents as number[];
    this.heads = arrays.head as Float32Array;
    this.tails = meta.tails as Record<string, number[]>;
    this.rest = arrays.position as Float32Array;
    this.count = arrays.count as Uint8Array;
    this.joint = arrays.joint as Uint8Array;
    this.weight = arrays.weight as Uint16Array;
    this.moves = new Float32Array(this.names.length * 12);
    this.joints = new Float32Array(this.names.length * 3);
    this.skinned = new Float32Array(this.rest.length);
    const faces = arrays.faces as Uint16Array;
    this.iron = new Iron(this.rest, faces, arrays.iron as Float32Array);
    this.surface = new Surface(this.rest.length / 3, faces);

    // Clothes are painted from where the skin is when she stands at rest
    this.surface.round(this.rest);
    const parts = Float32Array.from(arrays.parts, (value) => value / 255);
    const { position, normal } = this.surface;
    this.geometry.setIndex(new THREE.BufferAttribute(this.surface.triangles, 1));
    this.geometry.setAttribute("restpos", new THREE.BufferAttribute(position.slice(), 3));
    this.geometry.setAttribute("parts", new THREE.BufferAttribute(this.surface.spread(parts, 4), 4));
    this.geometry.setAttribute("position", new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3).setUsage(THREE.DynamicDrawUsage));
    const body = new THREE.Mesh(this.geometry, bodyMaterial());
    body.frustumCulled = false;
    this.object.add(body);

    const hair = solidMaterial(clothColors.hair, 0.5);
    for (const [name, joint, material] of [
      ["hair", "head", hair],
      ["bun", "head", hair],
      ["bandL", "lowerarm02.L", solidMaterial(clothColors.left, 0.7)],
      ["bandR", "lowerarm02.R", solidMaterial(clothColors.right, 0.7)],
    ] as const) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(arrays[`${name}_v`], 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(arrays[`${name}_n`], 3, true));
      geometry.setIndex(new THREE.BufferAttribute(arrays[`${name}_t`], 1));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      this.object.add(mesh);
      this.solids.push({ mesh, joint: this.names.indexOf(joint) });
    }
  }

  /** Puts her in a pose: each joint's turn from its parent (x, y, z, w one after another) and the hips' shift */
  show(turns: Float32Array, shift: Float32Array) {
    const { parents, heads, moves, joints } = this;
    for (let j = 0; j < parents.length; j++) {
      const x = turns[j * 4], y = turns[j * 4 + 1], z = turns[j * 4 + 2], w = turns[j * 4 + 3];
      const local = [
        1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
        2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
        2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
      ];
      const parent = parents[j];
      const at = j * 12;
      const up = parent * 12;
      if (parent < 0) {
        for (let i = 0; i < 9; i++) moves[at + i] = local[i];
        for (let i = 0; i < 3; i++) joints[j * 3 + i] = heads[j * 3 + i] + shift[i];
      } else {
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            moves[at + r * 3 + c] = moves[up + r * 3] * local[c] + moves[up + r * 3 + 1] * local[3 + c] + moves[up + r * 3 + 2] * local[6 + c];
          }
          let place = joints[parent * 3 + r];
          for (let c = 0; c < 3; c++) place += moves[up + r * 3 + c] * (heads[j * 3 + c] - heads[parent * 3 + c]);
          joints[j * 3 + r] = place;
        }
      }
      for (let r = 0; r < 3; r++) {
        moves[at + 9 + r] = joints[j * 3 + r] - (moves[at + r * 3] * heads[j * 3] + moves[at + r * 3 + 1] * heads[j * 3 + 1] + moves[at + r * 3 + 2] * heads[j * 3 + 2]);
      }
    }
    this.skin();
    this.iron.smooth(this.skinned);
    this.surface.round(this.skinned);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
    for (const { mesh, joint } of this.solids) {
      const m = joint * 12;
      mesh.matrix.set(
        moves[m], moves[m + 1], moves[m + 2], moves[m + 9],
        moves[m + 3], moves[m + 4], moves[m + 5], moves[m + 10],
        moves[m + 6], moves[m + 7], moves[m + 8], moves[m + 11],
        0, 0, 0, 1,
      );
      mesh.matrixWorldNeedsUpdate = true;
    }
  }

  /** Moves each point with its joints, by how much it belongs to each */
  private skin() {
    const { rest, count, joint, weight, moves, skinned } = this;
    let next = 0;
    for (let v = 0, p = 0; v < count.length; v++, p += 3) {
      const x = rest[p], y = rest[p + 1], z = rest[p + 2];
      let sx = 0, sy = 0, sz = 0;
      for (const end = next + count[v]; next < end; next++) {
        const m = joint[next] * 12;
        const w = weight[next] / 65535;
        sx += w * (moves[m] * x + moves[m + 1] * y + moves[m + 2] * z + moves[m + 9]);
        sy += w * (moves[m + 3] * x + moves[m + 4] * y + moves[m + 5] * z + moves[m + 10]);
        sz += w * (moves[m + 6] * x + moves[m + 7] * y + moves[m + 8] * z + moves[m + 11]);
      }
      skinned[p] = sx;
      skinned[p + 1] = sy;
      skinned[p + 2] = sz;
    }
  }
}

/** Irons out creases where joints bend: relaxes the skin there, then puts back the detail it has at rest */
class Iron {
  /** The points it moves, how strongly, and the neighbors of each */
  private points: Uint32Array;
  private strength: Float32Array;
  private first: Uint32Array;
  private neighbors: Uint32Array;
  /** Face corners at those points: the point before, the point (as its place in the list), the one after */
  private corners: Uint32Array;
  private detail: Float32Array;
  private next: Float32Array;
  private sums: Float32Array;

  constructor(rest: Float32Array, faces: Uint16Array, amount: Float32Array) {
    const near: Set<number>[] = Array.from(amount, () => new Set<number>());
    const sides = new Map<number, number>();
    const corners: number[] = [];
    const place = new Int32Array(amount.length).fill(-1);
    const points: number[] = [];
    amount.forEach((value, i) => {
      if (value > 0) place[i] = points.push(i) - 1;
    });
    for (let f = 0; f < faces.length; f += 4) {
      const n = faces[f + 3] === NONE ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const before = faces[f + ((i + n - 1) % n)], at = faces[f + i], after = faces[f + ((i + 1) % n)];
        near[at].add(after);
        near[after].add(at);
        const side = Math.min(at, after) * NONE + Math.max(at, after);
        sides.set(side, (sides.get(side) ?? 0) + 1);
        if (place[at] >= 0) corners.push(before, place[at], after);
      }
    }
    // Points on an open edge stay
    const open = new Set<number>();
    for (const [side, count] of sides) if (count < 2) open.add(Math.floor(side / NONE)).add(side % NONE);
    this.points = Uint32Array.from(points);
    this.strength = Float32Array.from(points, (i) => (open.has(i) ? 0 : amount[i] / near[i].size));
    this.first = new Uint32Array(points.length + 1);
    points.forEach((i, k) => (this.first[k + 1] = this.first[k] + near[i].size));
    this.neighbors = Uint32Array.from(points.flatMap((i) => [...near[i]]));
    this.corners = Uint32Array.from(corners);
    this.next = new Float32Array(points.length * 3);
    this.sums = new Float32Array(points.length * 4);
    this.detail = new Float32Array(corners.length);

    const relaxed = rest.slice();
    this.relax(relaxed);
    this.eachCorner(relaxed, (corner, k, frame) => {
      const p = points[k] * 3;
      const d = [rest[p] - relaxed[p], rest[p + 1] - relaxed[p + 1], rest[p + 2] - relaxed[p + 2]];
      for (let a = 0; a < 3; a++) this.detail[corner + a] = frame[a * 3] * d[0] + frame[a * 3 + 1] * d[1] + frame[a * 3 + 2] * d[2];
    });
  }

  smooth(points: Float32Array) {
    this.relax(points);
    const { sums, detail } = this;
    sums.fill(0);
    this.eachCorner(points, (corner, k, frame, weight) => {
      const a = detail[corner], b = detail[corner + 1], c = detail[corner + 2];
      const s = k * 4;
      sums[s] += weight * (frame[0] * a + frame[3] * b + frame[6] * c);
      sums[s + 1] += weight * (frame[1] * a + frame[4] * b + frame[7] * c);
      sums[s + 2] += weight * (frame[2] * a + frame[5] * b + frame[8] * c);
      sums[s + 3] += weight;
    });
    for (let k = 0; k < this.points.length; k++) {
      const total = sums[k * 4 + 3];
      if (total <= 0) continue;
      const p = this.points[k] * 3;
      for (let a = 0; a < 3; a++) points[p + a] += sums[k * 4 + a] / total;
    }
  }

  private relax(points: Float32Array) {
    const { next, strength, first, neighbors } = this;
    for (let round = 0; round < IRON_ROUNDS; round++) {
      for (let k = 0; k < this.points.length; k++) {
        const p = this.points[k] * 3;
        const x = points[p], y = points[p + 1], z = points[p + 2];
        let sx = 0, sy = 0, sz = 0, lengths = 0;
        for (let i = first[k]; i < first[k + 1]; i++) {
          const n = neighbors[i] * 3;
          const dx = points[n] - x, dy = points[n + 1] - y, dz = points[n + 2] - z;
          const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
          sx += dx * length;
          sy += dy * length;
          sz += dz * length;
          lengths += length;
        }
        const share = lengths > 0 ? strength[k] / lengths : 0;
        next[k * 3] = x + sx * share;
        next[k * 3 + 1] = y + sy * share;
        next[k * 3 + 2] = z + sz * share;
      }
      for (let k = 0; k < this.points.length; k++) {
        const p = this.points[k] * 3;
        points[p] = next[k * 3];
        points[p + 1] = next[k * 3 + 1];
        points[p + 2] = next[k * 3 + 2];
      }
    }
  }

  private frame = new Float32Array(9);
  /** The way the skin faces at each face corner: along it, across it and out of it, and the corner's angle */
  private eachCorner(points: Float32Array, visit: (corner: number, k: number, frame: Float32Array, weight: number) => void) {
    const { corners, frame } = this;
    for (let c = 0; c < corners.length; c += 3) {
      const b = corners[c] * 3, p = this.points[corners[c + 1]] * 3, n = corners[c + 2] * 3;
      let ax = points[b] - points[p], ay = points[b + 1] - points[p + 1], az = points[b + 2] - points[p + 2];
      let bx = points[p] - points[n], by = points[p + 1] - points[n + 1], bz = points[p + 2] - points[n + 2];
      const la = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1), lb = 1 / (Math.sqrt(bx * bx + by * by + bz * bz) || 1);
      ax *= la; ay *= la; az *= la;
      bx *= lb; by *= lb; bz *= lb;
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const ln = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= ln; ny *= ln; nz *= ln;
      let tx = ax + bx, ty = ay + by, tz = az + bz;
      const lt = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
      tx *= lt; ty *= lt; tz *= lt;
      frame[0] = tx; frame[1] = ty; frame[2] = tz;
      frame[3] = ny * tz - nz * ty; frame[4] = nz * tx - nx * tz; frame[5] = nx * ty - ny * tx;
      frame[6] = nx; frame[7] = ny; frame[8] = nz;
      visit(c, corners[c + 1], frame, Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz))));
    }
  }
}

/** Rounds the skin's flat faces off (one Catmull-Clark step, then onto the smooth surface it leads to) */
class Surface {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly triangles: Uint32Array;
  /** Four points for each small face: a corner of the old one, the middle of a side, of the face, of the other side */
  private quads: Uint32Array;
  private ends: Uint32Array;
  private around: Float32Array;
  private fine: Float32Array;
  private sum: Float32Array;

  constructor(private points: number, private faces: Uint16Array) {
    const sides = new Map<number, number>();
    const ends: number[] = [];
    const faceCount = faces.length / 4;
    const quads: number[] = [];
    const sideOf = (a: number, b: number) => {
      const key = Math.min(a, b) * NONE + Math.max(a, b);
      let side = sides.get(key);
      if (side === undefined) {
        side = ends.push(a, b, NONE, NONE) / 4 - 1;
        sides.set(key, side);
      }
      return side;
    };
    for (let f = 0; f < faceCount; f++) {
      const n = faces[f * 4 + 3] === NONE ? 3 : 4;
      const own = Array.from({ length: n }, (_, i) => sideOf(faces[f * 4 + i], faces[f * 4 + ((i + 1) % n)]));
      for (const side of own) ends[side * 4 + (ends[side * 4 + 2] === NONE ? 2 : 3)] = f;
      for (let i = 0; i < n; i++) quads.push(faces[f * 4 + i], own[i], f, own[(i + n - 1) % n]);
    }
    const middles = points + ends.length / 4;
    for (let q = 0; q < quads.length; q += 4) {
      quads[q + 1] += points;
      quads[q + 2] += middles;
      quads[q + 3] += points;
    }
    this.quads = Uint32Array.from(quads);
    this.ends = Uint32Array.from(ends);
    const total = middles + faceCount;
    this.position = new Float32Array(total * 3);
    this.normal = new Float32Array(total * 3);
    this.fine = new Float32Array(total * 3);
    this.sum = new Float32Array(total * 3);
    // How many small faces meet at each point; an open edge's points stay where they are
    this.around = new Float32Array(total);
    for (const point of this.quads) this.around[point]++;
    for (let e = 0; e < ends.length; e += 4) {
      if (ends[e + 3] === NONE) for (const point of [ends[e], ends[e + 1], points + e / 4]) this.around[point] = 0;
    }
    this.triangles = new Uint32Array((quads.length / 4) * 6);
    for (let q = 0, t = 0; q < quads.length; q += 4, t += 6) this.triangles.set([quads[q], quads[q + 1], quads[q + 2], quads[q], quads[q + 2], quads[q + 3]], t);
  }

  /** Works out the rounded surface and which way it faces */
  round(from: Float32Array) {
    const { points, faces, ends, quads, around, fine, sum, position, normal } = this;
    const sideCount = ends.length / 4;
    const middles = (points + sideCount) * 3;
    // The middle of each face, then of each side
    for (let f = 0, o = middles; f < faces.length; f += 4, o += 3) {
      const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
      if (faces[f + 3] === NONE) for (let i = 0; i < 3; i++) fine[o + i] = (from[a + i] + from[b + i] + from[c + i]) / 3;
      else {
        const d = faces[f + 3] * 3;
        for (let i = 0; i < 3; i++) fine[o + i] = (from[a + i] + from[b + i] + from[c + i] + from[d + i]) / 4;
      }
    }
    for (let e = 0, o = points * 3; e < ends.length; e += 4, o += 3) {
      const a = ends[e] * 3, b = ends[e + 1] * 3;
      if (ends[e + 3] === NONE) for (let i = 0; i < 3; i++) fine[o + i] = (from[a + i] + from[b + i]) / 2;
      else {
        const f = middles + ends[e + 2] * 3, g = middles + ends[e + 3] * 3;
        for (let i = 0; i < 3; i++) fine[o + i] = (from[a + i] + from[b + i] + fine[f + i] + fine[g + i]) / 4;
      }
    }
    // The old points settle between them. A side's plain middle is twice its rounded one, less its faces' average
    sum.fill(0);
    for (let q = 0; q < quads.length; q += 4) {
      const v = quads[q] * 3, a = quads[q + 1] * 3, f = quads[q + 2] * 3, b = quads[q + 3] * 3;
      for (let i = 0; i < 3; i++) sum[v + i] += 2 * (fine[a + i] + fine[b + i]) - fine[f + i];
    }
    for (let v = 0; v < points; v++) {
      const n = around[v];
      for (let i = v * 3; i < v * 3 + 3; i++) fine[i] = n ? (sum[i] / n + (n - 3) * from[i]) / n : from[i];
    }
    // Onto the smooth surface
    sum.fill(0);
    for (let q = 0; q < quads.length; q += 4) {
      const a = quads[q] * 3, b = quads[q + 1] * 3, c = quads[q + 2] * 3, d = quads[q + 3] * 3;
      for (let i = 0; i < 3; i++) {
        const pa = fine[a + i], pb = fine[b + i], pc = fine[c + i], pd = fine[d + i];
        sum[a + i] += 2 * (pb + pd) + pc;
        sum[b + i] += 2 * (pa + pc) + pd;
        sum[c + i] += 2 * (pb + pd) + pa;
        sum[d + i] += 2 * (pa + pc) + pb;
      }
    }
    for (let v = 0, p = 0; v < around.length; v++, p += 3) {
      const n = around[v];
      for (let i = p; i < p + 3; i++) position[i] = n ? (n * n * fine[i] + sum[i]) / (n * (n + 5)) : fine[i];
    }
    normal.fill(0);
    for (let q = 0; q < quads.length; q += 4) {
      const a = quads[q] * 3, b = quads[q + 1] * 3, c = quads[q + 2] * 3, d = quads[q + 3] * 3;
      const ux = position[c] - position[a], uy = position[c + 1] - position[a + 1], uz = position[c + 2] - position[a + 2];
      const wx = position[d] - position[b], wy = position[d + 1] - position[b + 1], wz = position[d + 2] - position[b + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const p of [a, b, c, d]) {
        normal[p] += nx;
        normal[p + 1] += ny;
        normal[p + 2] += nz;
      }
    }
  }

  /** Spreads other numbers (size for each point) over the finer surface */
  spread(from: Float32Array, size: number) {
    const { points, faces, ends } = this;
    const sideCount = ends.length / 4;
    const out = new Float32Array(this.around.length * size);
    out.set(from);
    for (let i = 0; i < size; i++) {
      for (let e = 0; e < sideCount; e++) out[(points + e) * size + i] = (from[ends[e * 4] * size + i] + from[ends[e * 4 + 1] * size + i]) / 2;
      for (let f = 0; f < faces.length / 4; f++) {
        const n = faces[f * 4 + 3] === NONE ? 3 : 4;
        let total = 0;
        for (let k = 0; k < n; k++) total += from[faces[f * 4 + k] * size + i];
        out[(points + sideCount + f) * size + i] = total / n;
      }
    }
    return out;
  }
}
