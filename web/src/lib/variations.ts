// Finds the other pose a variation refers to. Variations name poses as "English Name (Sanskrit)", sometimes
// shortened or with a note in place of the Sanskrit. A port of the iPhone app's matcher in PoseDetailView.
import type { Pose } from "./models";

/** A pose's lowercased name, plus the name without its notes, like "(Tiger Curl)" or the "(Prayer Twist)" in "Revolved Chair (Prayer Twist) Pose" */
function namesOf(pose: Pose): string[] {
  const name = pose.nameEnglish.toLowerCase();
  const names = [name];
  const note = name.lastIndexOf(" (");
  if (name.endsWith(")") && note >= 0) names.push(name.slice(0, note));
  let depth = 0;
  const withoutNotes = [...name]
    .filter((c) => {
      if (c === "(") depth++;
      else if (c === ")") depth = Math.max(depth - 1, 0);
      else return depth === 0;
      return false;
    })
    .join("")
    .split(" ")
    .filter(Boolean)
    .join(" ");
  if (!names.includes(withoutNotes)) names.push(withoutNotes);
  return names;
}

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whether the phrase appears as whole words, so "Warrior I" isn't found in "Warrior III" */
const containsWords = (text: string, phrase: string) => text.includes(phrase) && new RegExp(`(?<!\\w)${escape(phrase)}(?!\\w)`).test(text);

/** The Sanskrit in a variation's first parentheses, as letters only, when there is some */
function sanskritNote(text: string): string | undefined {
  const match = text.match(/\(([^)]*)\)/);
  return match && match[1].includes("asana") ? letters(match[1]) : undefined;
}

export function findVariationPose(variation: string, pose: Pose, poses: Pose[]): Pose | undefined {
  const text = variation.toLowerCase();
  const others = poses.filter((p) => p.id !== pose.id);
  const othersNames = others.map((p) => [p, namesOf(p)] as const);

  // 1. Starts with a pose's name, alone or followed by parentheses. The longest name wins ("Warrior III" over
  // "Warrior I"), and the Sanskrit tells apart poses sharing a name
  let named: Pose[] = [];
  let namedLength = 0;
  for (const [candidate, names] of othersNames) {
    for (const name of names) {
      if (text !== name && !text.startsWith(`${name} (`)) continue;
      if (name.length > namedLength) {
        named = [candidate];
        namedLength = name.length;
      } else if (name.length === namedLength && !named.some((p) => p.id === candidate.id)) {
        named.push(candidate);
      }
    }
  }
  if (named.length) return named.find((p) => p.nameSanskrit && text.includes(p.nameSanskrit.toLowerCase())) ?? named[0];

  // 2. Sanskrit in parentheses that only one pose has
  const bySanskrit = others.filter((p) => {
    const sanskrit = p.nameSanskrit.toLowerCase();
    return sanskrit && sanskrit !== "n/a" && text.includes(`(${sanskrit})`);
  });
  if (bySanskrit.length === 1) return bySanskrit[0];

  // 3. A name missing its last word ("Tabletop" for Tabletop Pose), unless that word is a variant letter or
  // numeral like the "D" or "II" that sets poses apart
  const english = text.split(" (")[0];
  const shortened = othersNames
    .filter(([, names]) => names.some((name) => {
      if (!name.startsWith(`${english} `)) return false;
      const rest = name.slice(english.length + 1);
      return !rest.includes(" ") && !/^([a-d]|[ivx]+)$/.test(rest);
    }))
    .map(([p]) => p)
    .sort((a, b) => a.nameEnglish.length - b.nameEnglish.length);
  if (shortened.length) return shortened[0];

  // 4. The longest pose name in the text, unless it describes this pose ("Tree Pose with hands in mudra").
  // Sanskrit in the text that isn't the pose's marks a different pose
  if (namesOf(pose).some((name) => containsWords(text, name))) return undefined;
  const ownSanskrit = sanskritNote(text);
  return others
    .filter((candidate) => {
      if (!containsWords(text, candidate.nameEnglish.toLowerCase())) return false;
      const sanskrit = candidate.nameSanskrit.toLowerCase() === "n/a" ? "" : letters(candidate.nameSanskrit);
      if (!ownSanskrit || !sanskrit) return true;
      return ownSanskrit.includes(sanskrit) || sanskrit.includes(ownSanskrit);
    })
    .sort((a, b) => b.nameEnglish.length - a.nameEnglish.length)[0];
}
