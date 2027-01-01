// ============================================================
// Japanese analysis with kuromoji, shared by all tabs
// ============================================================

import { TokenizerBuilder } from '@patdx/kuromoji';
import { readDictionaryFile } from '../storage/japanese-dictionary';
import type { JaToken } from '../types';

type Tokenizer = Awaited<ReturnType<TokenizerBuilder['build']>>;

let tokenizer: Promise<Tokenizer> | undefined;

function getTokenizer(): Promise<Tokenizer> {
  if (!tokenizer) {
    tokenizer = new TokenizerBuilder({ loader: { loadArrayBuffer: readDictionaryFile } }).build();
    // Let a later request try again, e.g. once the popup has downloaded the dictionary
    tokenizer.catch(() => (tokenizer = undefined));
  }
  return tokenizer;
}

/** Split a text into words, particles and endings that add up to the same text. */
export function tokenizeText(tokenizer: Pick<Tokenizer, 'tokenize'>, text: string): JaToken[] {
  return tokenizer.tokenize(text).map((token) => ({
    text: token.surface_form,
    // Words that aren't in the dictionary have no base form
    base: token.basic_form === '*' ? token.surface_form : token.basic_form,
    pos: [token.pos, token.pos_detail_1, token.pos_detail_2].join(),
  }));
}

/** Split Japanese texts into words, particles and endings. */
export async function analyzeJapanese(texts: string[]): Promise<JaToken[][]> {
  const tokenizer = await getTokenizer();
  return texts.map((text) => tokenizeText(tokenizer, text));
}
