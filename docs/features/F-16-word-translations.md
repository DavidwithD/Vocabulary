# F-16: Word Translations

## Problem

Highlighting shows which words are unknown but not what they mean, so reading stops for every lookup.

## Solution

Show a short translation in small grey text above each unknown and learning word. It disappears when the word becomes familiar.

## Details

### Settings

The popup has a "Translate words" switch (off by default) and a "Translate into" list that starts with the browser's language. Turning it on downloads Chrome's language pack for the pair, once for all sites. Changing either language downloads the new pair. If the popup closes during a download, translation stays off and can be turned on again; the chosen language is kept.

### Dictionary

For Korean into Simplified Chinese, turning translation on also downloads a dictionary (about 0.5 MB, once). Its meanings are shown first; Chrome translates the words it lacks. Words with the same spelling show the main meaning of up to three of them: 배 gives 肚子 / 船 / 梨. Next to a beginner word, advanced ones are left out. Common words whose first meaning is misleading have a corrected one in `scripts/dictionary-ko-corrections.js`.

If the download fails, Chrome translates everything and the popup says so. Turning translation off and on tries again; pages that are already open use the dictionary after a reload.

### Display

- The translation is a CSS `::before` on the highlighted span, so page text, copying and highlight removal are unaffected.
- Blocks with a translation get a line height of 2.1, unless theirs is already taller. The spacing stays after a word becomes familiar, so text doesn't move while reading.
- Blocks that would cut off translations above their first row get a little top padding.
- Long translations are cut off so they don't cover the next word's.
- Navigation, buttons, labels, code, flex and grid items, and truncated text get no translations, because taller rows would break them. Text next to nested blocks, such as a list item with a sublist, gets none either, because the nested blocks would inherit the taller rows.
- Paragraphs and headings stacked above each other in a flex or grid container do get translations, because some sites lay out whole articles that way.
- Text in an inline-block gets translations too, because some sites wrap every paragraph in one. Inline-blocks with top padding, or in a row with others and nothing but separators such as "|" between them, get none, because they are usually buttons, badges or menu items. Neither do inline-blocks inside a flex or grid item or truncated text.
- If some words can't be translated, the popup shows why.
- Nothing is shown when the translation equals the word, as for most names.

### Limits

- Each word's base form is translated on its own, so the meaning may not fit the sentence: "clutching a lantern" gives the clutch of a car.
- The dictionary shows a word's first meaning, which may not be the one used: 훌쩍 gives 一口 (a gulp) in "four hours flew by".
- Chrome 138 or later on desktop is required.

## Dependencies

- [F-04: Learning State](F-04-learning-state.md) — which words get a translation
- [ADR-006](../decisions/006-built-in-translator.md) — why Chrome's built-in translator
- [ADR-009](../decisions/009-downloaded-dictionary.md) — why Korean to Chinese has a dictionary
