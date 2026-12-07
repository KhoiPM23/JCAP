import type { LearnerExample, LearnerSource } from '../../types/learnerLearning';

type SourceMetadata = Omit<LearnerSource, 'externalId'>;

interface SourceGroup {
  key: string;
  source: SourceMetadata;
  contentRecords: Set<string | null>;
  examples: { number: number; externalId: string | null }[];
}

export function groupLearningSources(sources: LearnerSource[], examples: LearnerExample[]) {
  const groups = new Map<string, SourceGroup>();

  function getGroup({ externalId: _, ...source }: LearnerSource) {
    const key = JSON.stringify([
      source.name, source.version, source.sourceUrl, source.license, source.licenseUrl, source.attribution,
    ]);
    const existing = groups.get(key);
    if (existing) return existing;

    const group: SourceGroup = { key, source, contentRecords: new Set(), examples: [] };
    groups.set(key, group);
    return group;
  }

  for (const source of sources) {
    getGroup(source).contentRecords.add(source.externalId);
  }
  examples.forEach((example, index) => {
    if (example.source) {
      getGroup(example.source).examples.push({
        number: index + 1,
        externalId: example.source.externalId ?? example.externalId,
      });
    }
  });

  return [...groups.values()];
}
