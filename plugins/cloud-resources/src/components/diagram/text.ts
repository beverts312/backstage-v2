/** Roughly the width of text, without measuring it, for a font size of 1. */
const CHARACTER_WIDTH = 0.56;

export const textWidth = (text: string, fontSize: number) =>
  text.length * fontSize * CHARACTER_WIDTH;

/** The text, shortened if it is likely to be wider than this. */
export function fitText(text: string, fontSize: number, width: number): string {
  if (textWidth(text, fontSize) <= width) {
    return text;
  }
  const length = Math.floor(width / (fontSize * CHARACTER_WIDTH)) - 1;
  return length > 0 ? `${text.slice(0, length).trimEnd()}…` : '';
}
