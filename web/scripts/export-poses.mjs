// Saves the pose library to seo/poses.json, and small copies of the pose photos to the site's poses/images/,
// for the public pose pages that search engines can read (see pose-pages.mjs). Run it again when poses change:
//
//   SERVICE_ACCOUNT_KEY=/path/to/serviceAccountKey.json node scripts/export-poses.mjs
//
// The library can't be read from outside the app (App Check), hence the service account. Photos already copied
// are kept; delete one to copy it again. Resizing uses macOS's sips.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const images = resolve(web, "../poses/images");
// Sizes for the pose's own page, and for links to it from other pages
const PHOTO = { width: 900, quality: 70 };
const THUMB = { width: 320, quality: 65 };

const keyPath = process.env.SERVICE_ACCOUNT_KEY;
if (!keyPath) throw new Error("Set SERVICE_ACCOUNT_KEY to the Firebase service account key file");
initializeApp({ credential: cert(keyPath) });

/** The pose's name in web addresses and photo files; ids can hold brackets and apostrophes */
const slug = (id) => id.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const strings = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim()) : []);
const text = (value) => (typeof value === "string" ? value.trim() : "");

/** Each muscle once, capitalized when stored in lowercase, as the app shows them (lib/models.ts) */
function muscles(value) {
  const list = (Array.isArray(value) ? strings(value).join(", ") : text(value)).split(",").map((m) => m.trim()).filter(Boolean);
  const seen = new Set();
  return list
    .filter((m) => !seen.has(m.toLowerCase()) && seen.add(m.toLowerCase()))
    .map((m) => (m === m.toLowerCase() ? m.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : m));
}

/** Storage links come in a few forms; downloads use the firebasestorage.googleapis.com form, as the app does */
function photoURL(value) {
  const match = text(value).match(/^(?:https:\/\/storage\.googleapis\.com\/|gs:\/\/)([^/]+)\/(.+)$/);
  if (!match) return text(value);
  let path = match[2];
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not percent-encoded after all
  }
  return `https://firebasestorage.googleapis.com/v0/b/${match[1]}/o/${encodeURIComponent(path)}?alt=media`;
}

const snapshot = await getFirestore().collection("new_poses").get();
const poses = snapshot.docs
  .map((doc) => {
    const data = doc.data();
    const mechanics = data.mechanics ?? {};
    return {
      id: doc.id,
      slug: slug(doc.id),
      name: text(data.nameEnglish),
      // Stored under this spelling
      sanskrit: text(data.nameSunskrit),
      pronunciation: text(data.pronunciation),
      audio: text(data.pronunciationAudioURL),
      benefit: text(data.benefit),
      cues: strings(data.sampleCues),
      alignment: text(mechanics.alignment_principle),
      engagement: text(mechanics.key_engagement),
      correction: text(mechanics.common_correction),
      muscles: muscles(data.muscleGroup),
      variations: strings(data.variations),
      categories: strings(data.category),
      difficulty: text(data.difficulty) || "Beginner",
      photo: photoURL(data.imageURL),
    };
  })
  .filter((pose) => pose.name)
  .sort((a, b) => a.name.localeCompare(b.name));

const clash = poses.find((pose, i) => poses.findIndex((other) => other.slug === pose.slug) !== i);
if (clash) throw new Error(`Two poses would share /poses/${clash.slug}/`);

mkdirSync(resolve(web, "seo"), { recursive: true });
writeFileSync(resolve(web, "seo/poses.json"), JSON.stringify(poses, null, 1) + "\n");
console.log(`Saved ${poses.length} poses to seo/poses.json`);

mkdirSync(images, { recursive: true });
let copied = 0;
const failed = [];
for (const pose of poses) {
  const photo = resolve(images, `${pose.slug}.jpg`);
  const thumb = resolve(images, `${pose.slug}-thumb.jpg`);
  if (existsSync(photo) && existsSync(thumb)) continue;
  const original = resolve(images, `${pose.slug}.original`);
  try {
    const response = await fetch(pose.photo);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    writeFileSync(original, Buffer.from(await response.arrayBuffer()));
    for (const [out, size] of [[photo, PHOTO], [thumb, THUMB]]) {
      execFileSync("sips", ["-Z", String(size.width), "-s", "format", "jpeg", "-s", "formatOptions", String(size.quality), original, "--out", out], { stdio: "ignore" });
    }
    copied++;
  } catch (error) {
    failed.push(`${pose.id}: ${error.message}`);
  } finally {
    rmSync(original, { force: true });
  }
}
console.log(`Copied ${copied} photos to poses/images/` + (failed.length ? `; couldn't copy ${failed.length}:\n  ${failed.join("\n  ")}` : ""));
// New poses need a 3D version too
await import("./check-3d-poses.mjs");
process.exit(failed.length ? 1 : 0);
