import { readFileSync } from 'node:fs';
import { Garu } from 'garu-ko';
import { analyzeText } from '../src/background/korean';
import { createKoParser, withWordStart } from '../src/content/lemmatizer-ko';
import type { CefrWordData, KoToken, LemmatizedTerm } from '../src/types';

const source = readFileSync('data/cefr-words-ko.js', 'utf8');
export const wordData: CefrWordData = new Function(`${source}; return CEFR_WORDS_KO;`)();
export const words = Object.values(wordData).flat();

const garu = await Garu.load();
const parser = createKoParser(words);

/** Analyze as the service worker does. */
export async function analyze(texts: string[]): Promise<KoToken[][]> {
  return texts.map((text) => analyzeText(garu, text));
}

export async function parse(text: string, before = ''): Promise<LemmatizedTerm[]> {
  const [tokens] = await analyze([withWordStart(text, before)]);
  return parser(text, before, tokens);
}
