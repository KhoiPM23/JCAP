import assert from 'node:assert/strict';
import test from 'node:test';
import type { LearnerExample, LearnerSource } from '../../types/learnerLearning';
import { groupLearningSources } from './learningSources.ts';

const source: LearnerSource = {
  name: 'Dictionary',
  version: '2026',
  sourceUrl: 'https://example.org/dictionary',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'Original authors',
  externalId: null,
};

function example(id: number, source: LearnerSource | null, externalId: string | null = null): LearnerExample {
  return { id, japaneseText: '猫がいます。', vietnameseTranslation: null, furigana: null, externalId, source };
}

test('groups one source across main content and examples while preserving record IDs', () => {
  const first = { ...source, externalId: 'entry-1' };
  const groups = groupLearningSources(
    [first, first, { ...source, externalId: 'entry-2' }],
    [example(14, { ...source, externalId: 'sentence-1' }), example(18, null), example(20, source, 'sentence-3')],
  );

  assert.equal(groups.length, 1);
  assert.deepEqual([...groups[0].contentRecords], ['entry-1', 'entry-2']);
  assert.deepEqual(groups[0].examples, [
    { number: 1, externalId: 'sentence-1' },
    { number: 3, externalId: 'sentence-3' },
  ]);
  assert.equal(groups[0].source.attribution, 'Original authors');
});

test('keeps distinct licenses, versions and credits visible even when names match', () => {
  const otherVersion = { ...source, version: '2025' };
  const otherLicense = { ...source, license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  const otherAttribution = { ...source, attribution: 'Example contributor' };
  const groups = groupLearningSources([source, otherVersion], [example(2, otherLicense), example(3, otherAttribution)]);

  assert.equal(groups.length, 4);
  assert.equal(new Set(groups.map(group => group.key)).size, 4);
  assert.deepEqual([...groups[0].contentRecords], [null]);
  assert.equal(groups[2].source.license, 'CC0');
  assert.equal(groups[3].source.attribution, 'Example contributor');
});

test('shows example-only sources and omits the section when no source is available', () => {
  const groups = groupLearningSources([], [example(1, null), example(2, source)]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].contentRecords.size, 0);
  assert.deepEqual(groups[0].examples, [{ number: 2, externalId: null }]);
  assert.deepEqual(groupLearningSources([], [example(1, null)]), []);
});
