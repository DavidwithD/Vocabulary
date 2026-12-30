// ============================================================
// Korean analysis with garu-ko, shared by all tabs
// ============================================================

import { Garu } from 'garu-ko/browser';
import type { KoToken } from '../types';

// The analyzer's time grows with the square of the length: 1,000 characters take 50 ms, 20,000 take 10 s
const MAX_PIECE_LENGTH = 1000;
// All that is left, or else up to the end of a sentence or line, a space, or anywhere
const PIECE_RE = new RegExp(
  [String.raw`$`, String.raw`(?:(?<=[.!?…])(?=\s)|(?=\n))`, String.raw`(?=\s)`, '']
    .map((end) => `.{1,${MAX_PIECE_LENGTH}}${end}`)
    .join('|'),
  'gsu'
);

let analyzer: Promise<Garu> | undefined;

function getAnalyzer(): Promise<Garu> {
  if (!analyzer) {
    // rollup.config.mjs copies the model next to this bundle
    analyzer = Garu.load({ modelUrl: chrome.runtime.getURL('dist/base.gmdl') });
    // Let a later request try again
    analyzer.catch(() => (analyzer = undefined));
  }
  return analyzer;
}

/** Split a text into stems, particles and endings, a piece at a time. */
export function analyzeText(garu: Pick<Garu, 'analyze'>, text: string): KoToken[] {
  let offset = 0; // In Unicode characters, as the analyzer counts
  return (text.match(PIECE_RE) ?? []).flatMap((piece) => {
    const { tokens } = garu.analyze(piece) as { tokens: KoToken[] };
    const pieceStart = offset;
    offset += [...piece].length;
    return tokens.map(({ text, pos, start }) => ({ text, pos, start: pieceStart + start }));
  });
}

/** Split Korean texts into stems, particles and endings. */
export async function analyzeKorean(texts: string[]): Promise<KoToken[][]> {
  const garu = await getAnalyzer();
  return texts.map((text) => analyzeText(garu, text));
}
