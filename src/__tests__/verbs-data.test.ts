import { readFileSync } from 'fs';
import { join } from 'path';
import verbs from '../data/verbs.json';

type VerbEntry = {
  reading: string;
  group: string;
  godanRow?: string;
  translation: string;
  jlpt: string;
  overrides?: Record<string, string>;
  examples?: { ja: string; en: string }[];
};

const verbEntries = Object.entries(verbs) as [string, VerbEntry][];

describe('Verb data integrity', () => {
  test('keeps one transitive headword for hanashikakeru', () => {
    expect(verbs['話しかける'].transitive).toBe(true);
    expect(Object.keys(verbs)).not.toContain('話し掛ける');
  });

  test('reads 窘める as たしなめる, keeps 嗜む and excludes 嗜める', () => {
    expect(verbs['窘める'].reading).toBe('たしなめる');
    expect(Object.keys(verbs)).toContain('嗜む');
    expect(Object.keys(verbs)).not.toContain('嗜める');
  });

  test('keeps 費やす and excludes its other spelling 費す', () => {
    expect(verbs['費やす'].reading).toBe('ついやす');
    expect(Object.keys(verbs)).not.toContain('費す');
  });

  test('has verbs', () => {
    expect(verbEntries.length).toBeGreaterThan(0);
  });

  test('all verbs have required fields', () => {
    for (const [, data] of verbEntries) {
      expect(data.reading).toBeTruthy();
      expect(['godan', 'ichidan', 'irregular']).toContain(data.group);
      expect(data.translation).toBeTruthy();
      expect(['N5', 'N4', 'N3', 'N2', 'N1']).toContain(data.jlpt);
    }
  });

  test('all godan verbs have godanRow', () => {
    const validRows = ['u', 'ku', 'gu', 'su', 'tsu', 'nu', 'bu', 'mu', 'ru'];
    for (const [, data] of verbEntries) {
      if (data.group === 'godan') {
        expect(validRows).toContain(data.godanRow);
      }
    }
  });

  test('godan verb readings end with u-row kana', () => {
    const uRowKana = 'うくぐすつぬぶむる';
    for (const [, data] of verbEntries) {
      if (data.group === 'godan') {
        const lastKana = data.reading[data.reading.length - 1];
        expect(uRowKana).toContain(lastKana);
      }
    }
  });

  test('ichidan verb readings end with る', () => {
    for (const [, data] of verbEntries) {
      if (data.group === 'ichidan') {
        expect(data.reading.endsWith('る')).toBe(true);
      }
    }
  });

  test('irregular verbs end with する or くる', () => {
    for (const [, data] of verbEntries) {
      if (data.group === 'irregular') {
        const endsCorrectly = data.reading.endsWith('する') || data.reading.endsWith('くる');
        expect(endsCorrectly).toBe(true);
      }
    }
  });

  test('no duplicate verbs', () => {
    const keys = Object.keys(verbs);
    const uniqueKeys = new Set(keys);
    expect(keys.length).toBe(uniqueKeys.size);
  });

  test('raw verbs json has no duplicate top-level keys', () => {
    const raw = readFileSync(join(process.cwd(), 'src/data/verbs.json'), 'utf8');
    const keys = Array.from(raw.matchAll(/^  "((?:[^"\\]|\\.)+)": \{/gm), (match) =>
      JSON.parse(`"${match[1]}"`)
    );
    const seen = new Set<string>();
    const duplicates = new Set<string>();

    for (const key of keys) {
      if (seen.has(key)) {
        duplicates.add(key);
      } else {
        seen.add(key);
      }
    }

    expect(Array.from(duplicates).sort()).toEqual([]);
    expect(keys.length).toBe(seen.size);
  });
});
