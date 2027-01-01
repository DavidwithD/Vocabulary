// ============================================================
// Japanese analysis with kuromoji, shared by all tabs
// ============================================================

import { TokenizerBuilder } from '@patdx/kuromoji';
import { readDictionaryFile } from '../storage/japanese-dictionary';
import type { JaToken } from '../types';
import { createPieceSplitter } from './text-pieces';

type Tokenizer = Awaited<ReturnType<TokenizerBuilder['build']>>;

// Without 、 or 。, 1,000 characters take 10 ms and 57,000 take 18 s. Split at the end of a sentence or line,
// or a comma or space.
const splitPieces = createPieceSplitter([String.raw`(?<=[。！？!?…\n])`, String.raw`(?<=[、，,\s])`]);

// The analyzer fails on these: half of an emoji, which pages leave when they shorten a text, and NUL
const UNREADABLE_RE = /[\0\p{Surrogate}]/gu;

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
  let end = 0;
  return splitPieces(text.replace(UNREADABLE_RE, '\uFFFD'))
    .flatMap((piece) => tokenizer.tokenize(piece))
    .map((token) => {
      const start = end;
      end += token.surface_form.length;
      return {
        text: text.slice(start, end), // Not the surface form, which lacks the unreadable characters
        // Words that aren't in the dictionary have no base form
        base: token.basic_form === '*' ? token.surface_form : token.basic_form,
        pos: [token.pos, token.pos_detail_1, token.pos_detail_2].join(),
      };
    });
}

/** Split Japanese texts into words, particles and endings. */
export async function analyzeJapanese(texts: string[]): Promise<JaToken[][]> {
  const tokenizer = await getTokenizer();
  return texts.map((text) => tokenizeText(tokenizer, text));
}
