// ============================================================
// Splitting long texts for the analyzers, whose time grows with the square of the length
// ============================================================

const MAX_PIECE_LENGTH = 1000;

/**
 * Create a function that splits a text into pieces that add up to the same text. A piece is all
 * that is left, or else ends at the last place that fits one of the patterns, or anywhere.
 */
export function createPieceSplitter(ends: string[]): (text: string) => string[] {
  const pieceRe = new RegExp(['$', ...ends, ''].map((end) => `.{1,${MAX_PIECE_LENGTH}}${end}`).join('|'), 'gsu');
  return (text) => text.match(pieceRe) ?? [];
}
