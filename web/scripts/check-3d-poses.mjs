// Lists the library's poses the 3D teacher can't do yet, and those she knows that have left the library. A sequence
// with a pose she doesn't know has no Watch button, so model new poses soon after adding them:
//
//   node scripts/check-3d-poses.mjs
//
// It reads seo/poses.json, so run export-poses.mjs first (which also runs this at the end). How to model a pose is
// in ~/Movies/YogaGeek/source/v5-any-pose/ADD-A-POSE.md.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const library = JSON.parse(readFileSync(resolve(web, "seo/poses.json"), "utf8")).map((pose) => pose.id);
const known = Object.keys(JSON.parse(readFileSync(resolve(web, "public/flow/live/poses.json"), "utf8")).library);
const missing = library.filter((id) => !known.includes(id));
const gone = known.filter((id) => !library.includes(id));
console.log(missing.length ? `No 3D version yet for ${missing.length} of ${library.length} poses:\n  ${missing.join("\n  ")}` : `The 3D teacher knows all ${library.length} poses`);
if (gone.length) console.log(`No longer in the library:\n  ${gone.join("\n  ")}`);
