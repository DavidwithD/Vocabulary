# F-18: Sentence Translations

## Problem

A word translated on its own often doesn't fit its sentence, and some sentences stay unclear even when every word is known.

## Solution

Show each sentence on its own line, with a translation above those that have an unknown or learning word.

## Details

### Settings

"Show above" in the popup chooses between words (the default, see [F-16](F-16-word-translations.md)) and sentences. The two are never shown together, because they need the same space. The switch, language and language pack are shared.

### Display

- In a paragraph with at least one translation, every sentence starts a new line. Other paragraphs stay as they are.
- Long translations wrap, so they are never cut off.
- When the last highlighted word of a sentence becomes familiar, its translation and the room for it disappear, so the text below moves up. The sentences stay on their own lines until the page is highlighted again.
- An empty element before each sentence makes the line break, and CSS draws the translation. The page's text is unchanged, but copied text has a line break between sentences.
- The same places as for words get no translations, such as menus, buttons, and flex or grid items. Neither does any text next to nested blocks.

### Loading

Paragraphs are translated when they are within one screen of the visible part, because Chrome translates one text at a time and a long page would hold up the part being read. With Google, it also avoids paying for text that is never reached. It also means that lines are usually added before they are visible. A long paragraph is translated ten sentences at a time, so its first ones show early.

### Finding sentences

`Intl.Segmenter` splits the text of a whole paragraph, so a sentence can run through links and other elements. Pieces are joined again after common abbreviations and initials ("Mr. Smith"), before a lowercase letter ("“Why?” she asked"), and when one has no letters ("1."). Footnote numbers are left out. After a single capital letter, a common first word such as "He" or "Then" starts a new sentence, so "in the U.S. He" is split but "J. Smith" is not.

### Limits

- Abbreviations that aren't in the list still end a sentence.
- A sentence that ends in a single capital letter is joined with the next one if that starts with a less common word: "vitamin C. Dogs".
- A large decorated first letter (drop cap) is shown at normal size while a paragraph has sentences on their own lines.
- In an area that scrolls separately from the page, paragraphs are only translated once they are visible.

## Dependencies

- [F-16: Word Translations](F-16-word-translations.md) — settings and which blocks have room
- [ADR-006](../decisions/006-built-in-translator.md) — why Chrome's built-in translator
- [ADR-011](../decisions/011-google-translate.md) — why Google is the default
