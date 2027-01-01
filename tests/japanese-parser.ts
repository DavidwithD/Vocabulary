import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { TokenizerBuilder } from '@patdx/kuromoji';
import { tokenizeText } from '../src/background/japanese';
import { createJaParser } from '../src/content/lemmatizer-ja';
import type { CefrWordData, JaToken, LemmatizedTerm } from '../src/types';

const source = readFileSync('data/cefr-words-ja.js', 'utf8');
export const wordData: CefrWordData = new Function(`${source}; return CEFR_WORDS_JA;`)();

async function loadArrayBuffer(name: string): Promise<ArrayBuffer> {
  return new Uint8Array(gunzipSync(readFileSync(`node_modules/@patdx/kuromoji/dict/${name}`))).buffer;
}

const tokenizer = await new TokenizerBuilder({ loader: { loadArrayBuffer } }).build();
const parser = createJaParser(Object.values(wordData).flat());

/** Analyze as the service worker does. */
export async function analyze(texts: string[]): Promise<JaToken[][]> {
  return texts.map((text) => tokenizeText(tokenizer, text));
}

export async function parse(text: string): Promise<LemmatizedTerm[]> {
  const [tokens] = await analyze([text]);
  return parser(tokens);
}
