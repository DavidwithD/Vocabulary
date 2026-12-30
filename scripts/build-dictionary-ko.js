import fs from 'node:fs';
import path from 'node:path';
import { CORRECTIONS } from './dictionary-ko-corrections.js';

const ROOT = path.resolve(import.meta.dirname, '..');
// The unpacked XML download from https://krdict.korean.go.kr (사전 전체 내려받기)
const SOURCE_DIR = path.join(ROOT, 'sources', 'krdict');
// Not committed here: the files are published on the `dictionaries` branch
const OUTPUT_DIR = path.join(ROOT, 'dictionaries');

// Our language code -> the source's name for it
const TARGETS = { zh: '중국어' };

const LEVEL_RANKS = { 초급: 0, 중급: 1, 고급: 2 };
const NO_LEVEL_RANK = 3;
const WORD_UNITS = new Set(['단어', '구']); // The others are idioms, proverbs and grammar patterns
const NOT_WORDS = new Set(['조사', '어미', '접사']); // Particles, endings and affixes
const NO_EQUIVALENT_RE = /^[(（]?无对应/;

const MAX_HOMOGRAPHS = 3;
const MAX_SYNONYMS = 2;
// Next to a beginner word, an advanced one with the same spelling only distracts: 왜 (why) is also 倭
const MAX_RANK_GAP = 1;

const SEPARATOR_RE = /[，,、;；](?![^(（]*[)）])/; // Not inside parentheses

// ── Parse the XML ───────────────────────────────────────────────

function decodeEntities(text) {
  const names = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
  const decode = (s) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => names[name]);
  return decode(decode(text)); // The source escapes some characters twice
}

function getFeature(xml, name) {
  const match = xml.match(new RegExp(`<feat att="${name}" val="([^"]*)"`));
  return match ? decodeEntities(match[1]).trim() : '';
}

function parseEntry(xml, targetName) {
  const meanings = [...xml.matchAll(/<Equivalent>.*?<\/Equivalent>/gs)]
    .map(([equivalent]) => equivalent)
    .filter((equivalent) => getFeature(equivalent, 'language') === targetName)
    .map((equivalent) => getFeature(equivalent, 'lemma'))
    .filter((meaning) => meaning && !NO_EQUIVALENT_RE.test(meaning));
  return {
    word: getFeature(xml, 'writtenForm').replaceAll(' ', ''),
    unit: getFeature(xml, 'lexicalUnit'),
    partOfSpeech: getFeature(xml, 'partOfSpeech'),
    rank: LEVEL_RANKS[getFeature(xml, 'vocabularyLevel')] ?? NO_LEVEL_RANK,
    homonymNumber: Number(getFeature(xml, 'homonym_number')),
    meanings,
  };
}

function parseEntries(targetName) {
  const files = fs.readdirSync(SOURCE_DIR).filter((name) => name.endsWith('.xml'));
  if (files.length === 0) throw new Error(`No XML files in ${SOURCE_DIR}`);
  return files.flatMap((name) => {
    const xml = fs.readFileSync(path.join(SOURCE_DIR, name), 'utf8');
    return [...xml.matchAll(/<LexicalEntry .*?<\/LexicalEntry>/gs)].map(([entry]) =>
      parseEntry(entry, targetName)
    );
  });
}

// ── Build and output ────────────────────────────────────────────

/** The synonyms of an entry's main meaning. */
function getSynonyms({ meanings }) {
  return meanings[0].replace(/。$/, '').split(SEPARATOR_RE).map((synonym) => synonym.trim()).filter(Boolean);
}

/** The text to show above a word: the main meaning, or that of each homograph. */
function formatMeanings(entries) {
  const sorted = entries.sort((a, b) => a.rank - b.rank || a.homonymNumber - b.homonymNumber);
  const synonyms = sorted
    .filter(({ rank }) => rank - sorted[0].rank <= MAX_RANK_GAP)
    .slice(0, MAX_HOMOGRAPHS)
    .map(getSynonyms);
  if (synonyms.length === 1) return synonyms[0].slice(0, MAX_SYNONYMS).join('，');
  return [...new Set(synonyms.map(([first]) => first))].join(' / ');
}

function build(target, targetName) {
  const entriesByWord = new Map();
  for (const entry of parseEntries(targetName)) {
    if (!WORD_UNITS.has(entry.unit) || NOT_WORDS.has(entry.partOfSpeech)) continue;
    if (entry.meanings.length === 0 || !/^[가-힣]+$/.test(entry.word)) continue;
    entriesByWord.set(entry.word, [...(entriesByWord.get(entry.word) ?? []), entry]);
  }

  const corrections = CORRECTIONS[target] ?? {};
  const unknown = Object.keys(corrections).filter((word) => !entriesByWord.has(word));
  if (unknown.length > 0) throw new Error(`Corrected words that aren't in the source: ${unknown.join(', ')}`);

  const words = [...entriesByWord.keys()].sort();
  const dictionary = Object.fromEntries(
    words.map((word) => [word, corrections[word] ?? formatMeanings(entriesByWord.get(word))])
  );
  const outputPath = path.join(OUTPUT_DIR, `ko-${target}.json`);
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(dictionary), 'utf8');
  console.log(`${words.length} words written to ${outputPath}`);
}

Object.entries(TARGETS).forEach(([target, targetName]) => build(target, targetName));
