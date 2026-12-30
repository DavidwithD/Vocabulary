// ============================================================
// Korean analysis with garu-ko, shared by all tabs
// ============================================================

import { Garu } from 'garu-ko/browser';
import type { KoToken } from '../types';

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

/** Split Korean texts into stems, particles and endings. */
export async function analyzeKorean(texts: string[]): Promise<KoToken[][]> {
  const garu = await getAnalyzer();
  return texts.map((text) => {
    const { tokens } = garu.analyze(text) as { tokens: KoToken[] };
    return tokens.map(({ text, pos, start }) => ({ text, pos, start }));
  });
}
