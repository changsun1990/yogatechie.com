// Writes how the body rests in each library pose (standing, in a lunge, on hands and knees, lying on the back…), from
// the 3D teacher's poses, for suggesting poses that are easy to move into from the one before (lib/poseSuggestions.ts
// and the app's PoseSuggestions.swift). Run it again when she learns new poses:
//
//   node scripts/pose-positions.mjs [path to the app's test_yoga_ios folder]
//
// Without the app's folder it writes only the website's copy.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const library = JSON.parse(readFileSync(resolve(web, "public/flow/live/poses.json"), "utf8")).library;

// The teacher's kinds of pose, in the order the files list them
const POSITIONS = ["stand", "lunge", "squat", "dog", "arm", "invert", "knees", "kneel", "seat", "supine", "prone", "shoulders"];
const byPosition = new Map(POSITIONS.map((position) => [position, []]));
for (const [id, pose] of Object.entries(library)) {
  if (!byPosition.has(pose.kind)) throw new Error(`${id} has a kind this script doesn't know: ${pose.kind}`);
  byPosition.get(pose.kind).push(id);
}
for (const ids of byPosition.values()) ids.sort();

const quoted = (id) => JSON.stringify(id);
const lines = (ids, indent) => {
  const out = [];
  let line = "";
  for (const id of ids.map(quoted)) {
    if (line && line.length + id.length + 2 > 110) {
      out.push(`${indent}${line}`);
      line = "";
    }
    line += line ? ` ${id},` : `${id},`;
  }
  if (line) out.push(`${indent}${line}`);
  return out.join("\n");
};

const ts = `// Made by scripts/pose-positions.mjs from the 3D teacher's poses: how the body rests in each library pose, for
// suggesting poses that are easy to move into from the one before. Run it again when she learns new poses
export const POSITIONS = ${JSON.stringify(POSITIONS).replace(/,/g, ", ")} as const;
export type Position = (typeof POSITIONS)[number];

export const POSE_POSITIONS: Record<Position, string[]> = {
${POSITIONS.map((position) => `  ${position}: [\n${lines(byPosition.get(position), "    ")}\n  ],`).join("\n")}
};
`;
writeFileSync(resolve(web, "src/lib/posePositions.ts"), ts);
console.log(`Wrote src/lib/posePositions.ts: ${Object.keys(library).length} poses`);

const app = process.argv[2];
if (app) {
  const swift = `//
//  PosePositions.swift
//  test_yoga_ios
//

// Made by the website's scripts/pose-positions.mjs from the 3D teacher's poses: how the body rests in each library
// pose, for suggesting poses that are easy to move into from the one before. Run it again when she learns new poses

extension PoseSuggestions.Position {
    static let poses: [PoseSuggestions.Position: [String]] = [
${POSITIONS.map((position) => `        .${position}: [\n${lines(byPosition.get(position), "            ")}\n        ],`).join("\n")}
    ]
}
`;
  const path = resolve(app, "Models/PosePositions.swift");
  writeFileSync(path, swift);
  console.log(`Wrote ${path}`);
}
