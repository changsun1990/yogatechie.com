// Writes the public pose library that search engines can read: a page per pose at /poses/<id>/, a page per
// kind of pose and per level (/poses/standing/, /poses/beginner/), and /poses/ for all of them, plus the
// site's sitemap.xml and robots.txt. The app's own pages live after a "#", which search engines treat as one
// page, so these plain pages carry the library into search results and link into the app.
//
// It reads seo/poses.json (from export-poses.mjs) and runs with every build; on its own:
//
//   node scripts/pose-pages.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://yogatechie.com";
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(web, "..");
const library = resolve(root, "poses");
// Marks the folders this script writes, so it can clear out poses that left the library
const MARK = "<!-- Written by web/scripts/pose-pages.mjs from web/seo/poses.json; edit those, not this page -->";

const poses = JSON.parse(readFileSync(resolve(web, "seo/poses.json"), "utf8"));
const posesBySlug = new Map(poses.map((pose) => [pose.slug, pose]));

/** How each kind of pose is described and introduced on its own page; kinds not listed here get a plain page */
const KINDS = {
  "Standing": { adjective: "standing", slug: "standing", title: "Standing Yoga Poses", intro: "Standing poses build strength, stability and focus from the ground up, and give most flows their shape." },
  "Hip Opener": { adjective: "hip-opening", slug: "hip-openers", title: "Hip-Opening Yoga Poses", intro: "Hip openers stretch the hip flexors, outer hips and groins, which tighten with long hours of sitting." },
  "Balance": { adjective: "balancing", slug: "balancing", title: "Balancing Yoga Poses", intro: "Balancing poses train steadiness, ankle and core strength, and a calm, focused gaze." },
  "Core": { adjective: "core-strengthening", slug: "core", title: "Core Yoga Poses", intro: "Core poses strengthen the abdominals and back body that support every other posture." },
  "Seated": { adjective: "seated", slug: "seated", title: "Seated Yoga Poses", intro: "Seated poses fold, twist and open the hips close to the ground, and suit the slower end of a class." },
  "Twist": { adjective: "twisting", slug: "twists", title: "Yoga Twists", intro: "Twists rotate the spine, stretch the back and sides of the body, and make a natural bridge between other poses." },
  "Forward Bend": { adjective: "forward-bending", slug: "forward-bends", title: "Forward Bend Yoga Poses", intro: "Forward bends lengthen the hamstrings and back of the body and tend to be calming." },
  "Backbend": { adjective: "backbending", slug: "backbends", title: "Backbend Yoga Poses", intro: "Backbends open the front of the body and strengthen the back, from gentle Sphinx to full Wheel." },
  "Chest": { adjective: "chest-opening", slug: "chest-openers", title: "Chest-Opening Yoga Poses", intro: "Chest openers stretch the chest and shoulders and counter a rounded, desk-bound posture." },
  "Arm Balance": { adjective: "arm-balancing", slug: "arm-balances", title: "Arm Balance Yoga Poses", intro: "Arm balances lift the body on the hands, building upper-body and core strength, and confidence." },
  "Restorative": { adjective: "restorative", slug: "restorative", title: "Restorative Yoga Poses", intro: "Restorative poses are held long and supported, often with props, to rest and recover." },
  "Inversion": { adjective: "inverted", slug: "inversions", title: "Yoga Inversions", intro: "Inversions bring the hips above the heart, from Downward-Facing Dog to headstands and handstands." },
  "Bind": { adjective: "binding", slug: "binds", title: "Yoga Binds", intro: "Binds clasp the hands around the body, deepening twists and shoulder openers." },
  "Prone": { adjective: "prone", slug: "prone", title: "Prone Yoga Poses", intro: "Prone poses are done lying on the belly, often gentle backbends that strengthen the back." },
};
const LEVELS = {
  Beginner: { slug: "beginner", title: "Beginner Yoga Poses", intro: "Foundational poses to start with, and to come back to: each one with cues for getting into it safely." },
  Intermediate: { slug: "intermediate", title: "Intermediate Yoga Poses", intro: "Poses that ask for more strength, balance or flexibility, for when the foundations feel steady." },
  Advanced: { slug: "advanced", title: "Advanced Yoga Poses", intro: "Demanding arm balances, inversions and deep binds and backbends, best approached with experience." },
};
const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const kindOf = (name) => KINDS[name] ?? { adjective: name.toLowerCase(), slug: slugify(name), title: `${name} Yoga Poses`, intro: "" };
const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] ?? "");

/** "Warrior II is an intermediate standing, balancing and hip-opening pose." */
function introduction(pose) {
  const level = pose.difficulty.toLowerCase();
  const kinds = list(pose.categories.slice(0, 3).map((kind) => kindOf(kind).adjective));
  return `${pose.name} is ${/^[aeiou]/.test(level) ? "an" : "a"} ${level} ${kinds ? `${kinds} ` : ""}pose. Here's how to do it, what to engage, and how it helps.`;
}

// A page for each kind and level, in the order the library is browsed
const groups = [
  ...Object.entries(LEVELS).map(([level, info]) => ({ ...info, poses: poses.filter((p) => p.difficulty === level) })),
  ...[...new Set(poses.flatMap((p) => p.categories))]
    .map((kind) => ({ ...kindOf(kind), kind, poses: poses.filter((p) => p.categories.includes(kind)) }))
    .sort((a, b) => b.poses.length - a.poses.length),
].filter((group) => group.poses.length);
for (const group of groups) {
  if (posesBySlug.has(group.slug) || group.slug === "images") throw new Error(`/poses/${group.slug}/ would be both a pose and a list of poses`);
}

const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const poseURL = (pose) => `/poses/${pose.slug}/`;
const photo = (pose, size = "") => `/poses/images/${pose.slug}${size}.jpg`;
const appURL = (pose) => `/#/poses/${encodeURIComponent(pose.id)}`;
const fullName = (pose) => (pose.sanskrit ? `${pose.name} (${pose.sanskrit})` : pose.name);
/** A description of up to about 155 characters, cut at a word */
function summary(text, limit = 155) {
  if (text.length <= limit) return text;
  return text.slice(0, text.lastIndexOf(" ", limit - 1)).replace(/[,;:.]$/, "") + "…";
}

/** A variation names another pose in the library, by English or Sanskrit name, often as "Name (Sanskrit)" */
const posesByName = new Map();
for (const pose of poses) {
  for (const name of [pose.name, pose.sanskrit]) if (name) posesByName.set(name.toLowerCase(), pose);
}
function variationPose(variation) {
  const [, name, inner] = variation.match(/^(.*?)\s*(?:\((.*)\))?$/) ?? [];
  return posesByName.get((name ?? "").toLowerCase()) ?? (inner ? posesByName.get(inner.toLowerCase()) : undefined);
}

/** Poses to suggest next: those sharing the most kinds, then the same level */
function related(pose, count = 6) {
  return poses
    .filter((other) => other.id !== pose.id)
    .map((other) => ({ other, score: other.categories.filter((c) => pose.categories.includes(c)).length * 2 + (other.difficulty === pose.difficulty ? 1 : 0) }))
    .filter(({ score }) => score > 1)
    .sort((a, b) => b.score - a.score || a.other.name.localeCompare(b.other.name))
    .slice(0, count)
    .map(({ other }) => other);
}

function page({ path, title, description, image, body, breadcrumbs, scripts = "" }) {
  const url = SITE + path;
  const trail = breadcrumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + href }));
  return `<!DOCTYPE html>
${MARK}
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}" />
  <link rel="canonical" href="${url}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="YogaGeek" />
  <meta property="og:title" content="${escape(title)}" />
  <meta property="og:description" content="${escape(description)}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${SITE}${image}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="theme-color" content="#FAF7F2" />
  <link rel="icon" href="/images/icon-64.png" type="image/png" />
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@1,9..144,500&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/site.css" />
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail })}</script>
</head>
<body>

  <nav class="site-nav">
    <div class="wrap">
      <a class="brand" href="/"><img src="/images/icon-256.png" alt="" />YogaGeek</a>
      <div class="nav-links">
        <a class="hide-small" href="/poses/">Yoga poses</a>
        <a class="hide-tiny" href="/#/signin">Sign in</a>
        <a class="btn btn-primary btn-small" href="/">Open YogaGeek</a>
      </div>
    </div>
  </nav>

  <main class="library wrap">
    <nav class="crumbs" aria-label="Breadcrumb">
      ${breadcrumbs.map(([name, href], i) => (i < breadcrumbs.length - 1 ? `<a href="${href}">${escape(name)}</a><span aria-hidden="true">›</span>` : `<span aria-current="page">${escape(name)}</span>`)).join("\n      ")}
    </nav>
${body}
  </main>

  <footer class="site-footer">
    <div class="wrap">
      <a class="brand" href="/"><img src="/images/icon-256.png" alt="" />YogaGeek</a>
      <div class="footer-links">
        <a href="/">Open the app</a>
        <a href="/poses/">Yoga poses</a>
        <a href="/privacy.html">Privacy Policy</a>
        <a href="/terms.html">Terms of Service</a>
        <a href="mailto:support@yogatechie.com">Support</a>
      </div>
      <p>&copy; 2026 YogaGeek LLC. All rights reserved.</p>
    </div>
  </footer>

  <script src="/site-analytics.js" defer></script>${scripts}
</body>
</html>
`;
}

const card = (pose) => `<a class="library-card" href="${poseURL(pose)}">
          <img src="${photo(pose, "-thumb")}" alt="${escape(pose.name)}" width="320" height="175" loading="lazy" />
          <span><strong>${escape(pose.name)}</strong>${pose.sanskrit ? `<i>${escape(pose.sanskrit)}</i>` : ""}<small>${escape(pose.difficulty)}</small></span>
        </a>`;

/** The levels and kinds, to move between lists */
function filters(current) {
  const link = (href, label, here) => `<a href="${href}"${here ? ' aria-current="page"' : ""}>${escape(label)}</a>`;
  return `<nav class="library-filters" aria-label="Kinds of poses">
      ${link("/poses/", `All ${poses.length}`, current === "")}
      ${groups.map((g) => link(`/poses/${g.slug}/`, g.kind ?? g.title.replace(" Yoga Poses", ""), current === g.slug)).join("\n      ")}
    </nav>`;
}

function posePage(pose) {
  const name = escape(pose.name);
  const variations = pose.variations.map((variation) => {
    const match = variationPose(variation);
    return match && match.id !== pose.id ? `<li><a href="${poseURL(match)}">${escape(variation)}</a></li>` : `<li>${escape(variation)}</li>`;
  });
  const tags = [
    `<a class="tag-level" href="/poses/${LEVELS[pose.difficulty]?.slug ?? slugify(pose.difficulty)}/">${escape(pose.difficulty)}</a>`,
    ...pose.categories.map((kind) => `<a href="/poses/${kindOf(kind).slug}/">${escape(kind)}</a>`),
  ];
  const next = related(pose);
  const body = `
    <article>
      <header class="pose-hero">
        <img class="pose-photo" src="${photo(pose)}" alt="${escape(fullName(pose))} yoga pose" width="900" height="491" fetchpriority="high" />
        <div>
          <h1>${name}</h1>
          ${pose.sanskrit ? `<p class="pose-sanskrit"><em>${escape(pose.sanskrit)}</em>${pose.pronunciation ? ` <span>${escape(pose.pronunciation)}</span>` : ""}${pose.audio ? ` <button class="listen" type="button" data-audio="${escape(pose.audio)}" aria-label="Hear how to say ${escape(pose.sanskrit)}">▶ Listen</button>` : ""}</p>` : ""}
          <p class="pose-tags">${tags.join(" ")}</p>
          <p class="lead">${escape(introduction(pose))}</p>
          <div class="hero-cta">
            <a class="btn btn-primary" href="${appURL(pose)}">Add ${name} to a sequence</a>
            <a class="btn btn-outline" href="/poses/">Browse all poses</a>
          </div>
        </div>
      </header>

      <div class="pose-body">
        ${pose.cues.length ? `<section>
          <h2>How to do ${name}</h2>
          <p class="section-note">Cues to follow on the mat, or to read out when you teach.</p>
          <ol class="cue-list">
            ${pose.cues.map((cue) => `<li>${escape(cue)}</li>`).join("\n            ")}
          </ol>
        </section>` : ""}

        ${pose.alignment || pose.engagement || pose.correction ? `<section>
          <h2>Alignment</h2>
          ${pose.alignment ? `<p>${escape(pose.alignment)}</p>` : ""}
          ${pose.engagement ? `<h3>What to engage</h3>\n          <p>${escape(pose.engagement)}</p>` : ""}
          ${pose.correction ? `<h3>Common correction</h3>\n          <p>${escape(pose.correction)}</p>` : ""}
        </section>` : ""}

        ${pose.benefit || pose.muscles.length ? `<section>
          <h2>Benefits</h2>
          ${pose.benefit ? `<p>${escape(pose.benefit)}</p>` : ""}
          ${pose.muscles.length ? `<h3>Muscles worked</h3>\n          <ul class="muscle-list">${pose.muscles.map((m) => `<li>${escape(m)}</li>`).join("")}</ul>` : ""}
        </section>` : ""}

        ${variations.length ? `<section>
          <h2>Variations</h2>
          <ul class="variation-list">
            ${variations.join("\n            ")}
          </ul>
        </section>` : ""}

        <aside class="library-cta">
          <h2>Put ${name} into a <em>flow</em></h2>
          <p>Build a sequence with ${name} and ${poses.length - 1} other poses, add your own cues and breath, then practice it with a calm guided voice and timers. Exploring poses is free, and your first month of Premium is too.</p>
          <a class="btn btn-primary" href="${appURL(pose)}">Try it in YogaGeek</a>
        </aside>
      </div>

      ${next.length ? `<section class="library-related">
        <h2>Poses like ${name}</h2>
        <div class="library-grid">
        ${next.map(card).join("\n        ")}
        </div>
      </section>` : ""}
    </article>`;

  return page({
    path: poseURL(pose),
    title: `${fullName(pose)}: How to Do It, Cues & Benefits | YogaGeek`,
    description: summary(`How to do ${fullName(pose)}: step-by-step cues, alignment, a common correction and benefits. ${pose.benefit}`),
    image: photo(pose),
    breadcrumbs: [["Home", "/"], ["Yoga poses", "/poses/"], [pose.name, poseURL(pose)]],
    body,
    scripts: pose.audio ? `
  <script>
    // Plays the Sanskrit name the way the app does
    document.querySelectorAll("[data-audio]").forEach((button) => button.addEventListener("click", () => new Audio(button.dataset.audio).play()));
  </script>` : "",
  });
}

function listPage({ path, slug, title, heading, intro, list }) {
  const body = `
    <header class="library-head">
      <h1>${escape(heading)}</h1>
      <p class="lead">${escape(intro)}</p>
    </header>
    ${filters(slug)}
    <div class="library-grid">
        ${list.map(card).join("\n        ")}
    </div>
    <aside class="library-cta">
      <h2>Design your own <em>flow</em></h2>
      <p>Put any of these poses into a sequence, add your own cues and breath, and practice it with a calm guided voice and timers.</p>
      <a class="btn btn-primary" href="/">Try YogaGeek free</a>
    </aside>`;
  return page({
    path,
    title,
    description: summary(`${intro} ${list.length} poses, each with step-by-step cues, alignment, benefits and Sanskrit pronunciation.`),
    image: photo(list[0]),
    breadcrumbs: slug ? [["Home", "/"], ["Yoga poses", "/poses/"], [heading, path]] : [["Home", "/"], ["Yoga poses", "/poses/"]],
    body,
  });
}

function write(path, html) {
  const folder = resolve(root, `.${path}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(resolve(folder, "index.html"), html);
}

// Start clean, so a pose that left the library loses its page; the photos stay for export-poses.mjs to manage
for (const entry of existsSync(library) ? readdirSync(library, { withFileTypes: true }) : []) {
  const index = resolve(library, entry.name, "index.html");
  if (entry.isDirectory() && existsSync(index) && readFileSync(index, "utf8").includes(MARK)) rmSync(resolve(library, entry.name), { recursive: true });
}
if (existsSync(resolve(library, "index.html")) && readFileSync(resolve(library, "index.html"), "utf8").includes(MARK)) rmSync(resolve(library, "index.html"));

for (const pose of poses) write(poseURL(pose), posePage(pose));
write("/poses/", listPage({
  path: "/poses/",
  slug: "",
  title: `Yoga Poses: ${poses.length} Poses with Cues, Alignment & Benefits | YogaGeek`,
  heading: "Yoga poses",
  intro: `Every pose in YogaGeek's library, from Mountain Pose to arm balances: how to do each one, what to engage, how it helps, and how to say its Sanskrit name.`,
  list: poses,
}));
for (const group of groups) {
  write(`/poses/${group.slug}/`, listPage({
    path: `/poses/${group.slug}/`,
    slug: group.slug,
    title: `${group.title}: ${group.poses.length} Poses with Cues & Alignment | YogaGeek`,
    heading: group.title,
    intro: group.intro || `${group.title}, each with cues, alignment and benefits.`,
    list: group.poses,
  }));
}

// Everything search engines should find; the app's own pages are all the home page to them
const urls = ["/", "/poses/", ...groups.map((g) => `/poses/${g.slug}/`), ...poses.map(poseURL), "/iphone.html", "/privacy.html", "/terms.html", "/credits.html"];
writeFileSync(resolve(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((path) => `  <url><loc>${SITE}${path}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(resolve(root, "robots.txt"), `User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`);
console.log(`Wrote ${poses.length} pose pages, ${groups.length + 1} lists of poses, sitemap.xml and robots.txt`);
