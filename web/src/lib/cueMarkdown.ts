// Custom cues are stored as Markdown, one cue per line, with bold and italic, like the iPhone app's CueMarkdown

export interface CuePiece {
  text: string;
  bold: boolean;
  italic: boolean;
}

/** Pieces of one cue, split by formatting: **bold**, *italic*, ***both***, and \* for a literal star */
export function cuePieces(cue: string): CuePiece[] {
  const pieces: CuePiece[] = [];
  let bold = false;
  let italic = false;
  let text = "";
  const flush = () => {
    if (text) pieces.push({ text, bold, italic });
    text = "";
  };
  for (let i = 0; i < cue.length; i++) {
    const char = cue[i];
    if (char === "\\" && i + 1 < cue.length) {
      text += cue[++i];
    } else if (char === "*" || char === "_") {
      let run = 1;
      while (cue[i + run] === char) run++;
      i += run - 1;
      flush();
      if (run >= 3) {
        bold = !bold;
        italic = !italic;
      } else if (run === 2) {
        bold = !bold;
      } else {
        italic = !italic;
      }
    } else {
      text += char;
    }
  }
  flush();
  return pieces;
}

/** A cue as plain text, for reading aloud; bullets are for the eye, not the voice */
export function plainCue(cue: string): string {
  const text = cuePieces(cue).map((p) => p.text).join("").trim();
  return text.startsWith("•") ? text.slice(1).trim() : text;
}
