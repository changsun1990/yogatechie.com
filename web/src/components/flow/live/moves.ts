import type { Answer } from "./worker";

/** The worked-out moves of a flow, part by part, and one breath in each pose */
export class Moves {
  readonly turns: Float32Array;
  readonly shift = new Float32Array(3);
  private parts: Answer[] = [];

  constructor(joints: number) {
    this.turns = new Float32Array(joints * 4);
  }

  add(answer: Answer) {
    this.parts[answer.part] = answer;
  }
  seconds(part: number) {
    return this.parts[part].seconds;
  }

  /** Partway (0 to 1) through the move into a part's pose */
  move(part: number, along: number) {
    const { when } = this.parts[part];
    let i = 0;
    while (i < when.length - 2 && along >= when[i + 1]) i++;
    this.mix(part, i, i + 1, Math.min(Math.max((along - when[i]) / (when[i + 1] - when[i]), 0), 1));
  }

  /** In a part's pose, this far (0 to 1) into a breath */
  hold(part: number, breath: number) {
    const count = this.parts[part].shifts.length / 3;
    this.mix(part, count - 2, count - 1, breath);
  }

  private mix(part: number, a: number, b: number, t: number) {
    const { turns, shift } = this;
    const from = this.parts[part].turns, shifts = this.parts[part].shifts;
    const size = turns.length;
    for (let i = 0; i < size; i += 4) {
      const p = a * size + i, q = b * size + i;
      const same = from[p] * from[q] + from[p + 1] * from[q + 1] + from[p + 2] * from[q + 2] + from[p + 3] * from[q + 3] < 0 ? -t : t;
      let length = 0;
      for (let k = 0; k < 4; k++) {
        const value = from[p + k] * (1 - t) + from[q + k] * same;
        turns[i + k] = value;
        length += value * value;
      }
      length = Math.sqrt(length);
      for (let k = 0; k < 4; k++) turns[i + k] /= length;
    }
    for (let k = 0; k < 3; k++) shift[k] = shifts[a * 3 + k] + (shifts[b * 3 + k] - shifts[a * 3 + k]) * t;
  }
}
