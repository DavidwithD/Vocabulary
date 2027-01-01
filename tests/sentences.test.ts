import { describe, it, expect } from 'vitest';
import { splitSentences } from '../src/content/sentences';

describe('splitSentences', () => {
  it.each([
    ['two sentences', 'It rained. We left.', ['It rained. ', 'We left.']],
    ['titles', 'Mr. Smith met Dr. Jones. They spoke.', ['Mr. Smith met Dr. Jones. ', 'They spoke.']],
    ['initials', 'J. K. Rowling wrote it. I read it.', ['J. K. Rowling wrote it. ', 'I read it.']],
    ['initials inside a sentence', 'A book by J. A. Smith. We read it.', ['A book by J. A. Smith. ', 'We read it.']],
    ['a capital at the end', 'She is taller than I. We took vitamin C. Then we ate in the U.S. He slept.',
      ['She is taller than I. ', 'We took vitamin C. ', 'Then we ate in the U.S. ', 'He slept.']],
    ['a quote inside a sentence', '“Why?” she asked. He left.', ['“Why?” she asked. ', 'He left.']],
    ['a numbered item', '1. The cat sat.', ['1. The cat sat.']],
    ['punctuation left at the end', 'He left. …', ['He left. …']],
    ['a line break', 'A title\nmore text', ['A title\n', 'more text']],
    ['nothing', '', []],
  ])('handles %s', (_name, text, sentences) => {
    expect(splitSentences(text, 'en')).toEqual(sentences);
  });

  it('splits Korean', () => {
    expect(splitSentences('비가 왔다. 우리는 떠났다.', 'ko')).toEqual(['비가 왔다. ', '우리는 떠났다.']);
  });

  it.each([
    ['a quote inside a sentence', '「元気ですか？」と彼は聞いた。次の文。', ['「元気ですか？」と彼は聞いた。', '次の文。']],
    ['a quote before って', '『行くよ。』って言った。', ['『行くよ。』って言った。']],
    ['a quote before a new sentence', '「行くよ。」とても嬉しかった。', ['「行くよ。」', 'とても嬉しかった。']],
  ])('handles %s in Japanese', (_name, text, sentences) => {
    expect(splitSentences(text, 'ja')).toEqual(sentences);
  });
});
