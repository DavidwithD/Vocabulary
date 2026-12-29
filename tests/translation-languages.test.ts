import { describe, it, expect } from 'vitest';
import { matchLanguage } from '../src/translation-languages';

describe('matchLanguage', () => {
  it.each([
    ['ja', 'ja'],
    ['pt-BR', 'pt'],
    ['zh-CN', 'zh'],
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['fi', ''],
  ])('maps %s to "%s"', (browser, expected) => {
    expect(matchLanguage(browser)).toBe(expected);
  });
});
