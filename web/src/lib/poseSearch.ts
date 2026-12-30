// Finds poses by English or Sanskrit name, forgiving the ways people actually type: any case, accents,
// hyphens and punctuation ("knees chest chin" finds Knees-Chest-Chin), words in any order, numbers for
// Roman numerals ("warrior 2"), the different ways Sanskrit is spelled in English letters ("shirshasana"
// finds Sirsasana), and small typos ("warrier"). A port of the iPhone app's PoseSearch.
import type { Pose } from "./models";

interface Names {
  /** English and Sanskrit words */
  words: string[];
  /** Each name run together, without spaces or punctuation */
  compact: string[];
  /** The Sanskrit words, and the Sanskrit name run together, by how they sound */
  sanskritSounds: string[];
  compactSanskritSound: string;
}

/** Comparing by Sanskrit sound only from this many letters, since short English words can sound like Sanskrit ("tree" like "tri") */
const MINIMUM_SOUND_LENGTH = 6;

/** Pose names number their variations with Roman numerals */
const ROMAN_NUMERALS: Record<string, string> = { "1": "i", "2": "ii", "3": "iii", "4": "iv" };

/** Lowercase words without accents or punctuation; "Runner's Lunge" → ["runners", "lunge"] */
function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => ROMAN_NUMERALS[word] ?? word);
}

const VOWELS = new Set(["a", "e", "i", "o", "u"]);

/** A Sanskrit word as it sounds, so Shirshasana and Sirsasana, Vrikshasana and Vrksasana, Utthita and Uttita match */
function sound(word: string): string {
  const letters = [...word.replaceAll("w", "v").replaceAll("ee", "i").replaceAll("oo", "u")];
  const result: string[] = [];
  letters.forEach((letter, index) => {
    const previous = result.at(-1);
    // The h in sh, ch, th, dh, bh, kh, ph, gh and jh
    if (letter === "h" && previous !== undefined && !VOWELS.has(previous)) return;
    // The i in "ri" before a consonant, which some spellings leave out: Parivritta, Parivrtta
    if (letter === "i" && previous === "r" && index + 1 < letters.length && !VOWELS.has(letters[index + 1])) return;
    // Doubled letters: Uttanasana, Utanasana
    if (letter === previous) return;
    result.push(letter);
  });
  return result.join("");
}

/** Whether a name word contains a search word. One or two letters ("ii") only count at the start of a word */
const wordMatches = (word: string, query: string) => (query.length <= 2 ? word.startsWith(query) : word.includes(query));

/** Short words must be typed exactly, or nearly every pose would match */
const allowedTypos = (word: string) => (word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

/**
 * The fewest typos (a missing, extra, wrong, or swapped letter each count as one) between `query` and the
 * start of `word`, since the rest of the word may not have been typed yet. Undefined when there are more than `limit`
 */
function typos(query: string, word: string, limit: number): number | undefined {
  if (limit <= 0 || !query || !word || word.length < query.length - limit) return undefined;
  let twoBack = new Array<number>(word.length + 1).fill(0);
  let previous = Array.from({ length: word.length + 1 }, (_, j) => j);
  let current = new Array<number>(word.length + 1).fill(0);
  for (let i = 1; i <= query.length; i++) {
    current[0] = i;
    for (let j = 1; j <= word.length; j++) {
      const wrong = query[i - 1] === word[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + wrong);
      if (i > 1 && j > 1 && query[i - 1] === word[j - 2] && query[i - 2] === word[j - 1]) {
        current[j] = Math.min(current[j], twoBack[j - 2] + 1);
      }
    }
    // Typos only add up from here, so stop once every way through is over the limit
    if (Math.min(...current) > limit) return undefined;
    [twoBack, previous, current] = [previous, current, twoBack];
  }
  return Math.min(...previous);
}

/** Names already broken into words, since search runs on every keystroke */
const namesCache = new Map<string, Names>();

function namesOf(pose: Pose): Names {
  const key = `${pose.nameEnglish}\n${pose.nameSanskrit}`;
  const cached = namesCache.get(key);
  if (cached) return cached;
  const english = words(pose.nameEnglish);
  const sanskrit = words(pose.nameSanskrit);
  const names: Names = {
    words: [...english, ...sanskrit],
    compact: [english.join(""), sanskrit.join("")],
    sanskritSounds: sanskrit.map(sound),
    compactSanskritSound: sound(sanskrit.join("")),
  };
  namesCache.set(key, names);
  return names;
}

/**
 * Poses matching `query`, best matches first; every pose when there's nothing to search for. Without `typos`, names
 * must have the words as typed, for a search that isn't for a name ("core" isn't a misspelled "corpse")
 */
export function searchPoses(query: string, poses: Pose[], { typos: allowingTypos = true } = {}): Pose[] {
  const queryWords = words(query);
  if (!queryWords.length) return poses;

  const library = poses.map(namesOf);
  const querySounds = queryWords.map((w) => (w.length >= MINIMUM_SOUND_LENGTH ? sound(w) : undefined));
  const compactQuery = queryWords.join("");
  const compactQuerySound = compactQuery.length >= MINIMUM_SOUND_LENGTH ? sound(compactQuery) : undefined;

  // Search words found somewhere in the library, as typed or by sound, are spelled the way the library spells
  // them, so they get fewer typos (otherwise "pose" would also find "Paschimottanasana")
  const vocabulary = new Set(library.flatMap((n) => n.words));
  const sounds = new Set(library.flatMap((n) => n.sanskritSounds));
  const correctlySpelled = new Set(
    queryWords.filter((word, i) => {
      if ([...vocabulary].some((v) => wordMatches(v, word))) return true;
      const s = querySounds[i];
      return s !== undefined && [...sounds].some((librarySound) => librarySound.includes(s));
    }),
  );

  /** Lower is a better match, undefined is no match */
  function score(names: Names): number | undefined {
    if (names.compact.some((c) => c.startsWith(compactQuery)) || (compactQuerySound && names.compactSanskritSound.startsWith(compactQuerySound))) return 0;
    if (names.compact.some((c) => c.includes(compactQuery)) || (compactQuerySound && names.compactSanskritSound.includes(compactQuerySound))) return 1;

    let total = 0;
    for (let i = 0; i < queryWords.length; i++) {
      const word = queryWords[i];
      const wordSound = querySounds[i];
      if (names.words.some((w) => wordMatches(w, word))) continue;
      if (wordSound && names.sanskritSounds.some((s) => s.includes(wordSound))) continue;
      const limit = !allowingTypos ? 0 : correctlySpelled.has(word) ? (word.length >= 8 ? 1 : 0) : allowedTypos(word);
      const candidates = names.words.map((w) => typos(word, w, limit));
      if (wordSound) candidates.push(...names.sanskritSounds.map((s) => typos(wordSound, s, limit)));
      const found = candidates.filter((c): c is number => c !== undefined);
      if (!found.length) return undefined;
      total += Math.min(...found);
    }
    return 2 + total;
  }

  return poses
    .map((pose, index) => ({ pose, score: score(library[index]), length: pose.nameEnglish.length + pose.nameSanskrit.length }))
    .filter((r): r is typeof r & { score: number } => r.score !== undefined)
    // Among equally good matches, shorter names are closer to what was typed; then by id, whatever order the poses
    // came in, as in the app
    .sort((a, b) => a.score - b.score || a.length - b.length || (a.pose.id < b.pose.id ? -1 : a.pose.id > b.pose.id ? 1 : 0))
    .map((r) => r.pose);
}
