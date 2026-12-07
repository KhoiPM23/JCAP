import { Link } from 'react-router-dom';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import type { LearningContentKind, LearnerContentRow } from '../../types/learnerLearning';
import { LevelBadge } from './LearningShared';

export function LearningContentList({ items, kind, href, showLevel = false }: {
  items: LearnerContentRow[];
  kind: LearningContentKind;
  href: (id: number) => string;
  showLevel?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-paper-50 shadow-jc-sm">
      <div
        className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto] gap-6 border-b border-line bg-paper-100 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-sumi-muted sm:grid"
        aria-hidden="true"
      >
        <span>{kind === 'vocabularies' ? 'Từ và cách đọc' : 'Mẫu và cách đọc'}</span>
        <span>Nghĩa tiếng Việt</span>
        <span className="w-20 text-right">Chi tiết</span>
      </div>

      <ul className="m-0 divide-y divide-line p-0 list-none">
        {items.map(item => (
          <li key={item.id}>
            <Link
              className="group grid grid-cols-1 items-center gap-3 px-6 py-4 text-sumi no-underline transition-colors hover:bg-paper-100/80 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto] sm:gap-6"
              to={href(item.id)}
            >
              <div className="min-w-0">
                <JpText
                  text={item.text}
                  className="block text-xl font-semibold leading-relaxed text-sumi transition-colors group-hover:text-ai"
                />
                {item.reading && (
                  <p className="m-0 mt-0.5 font-jp text-xs text-sumi-muted" lang="ja">
                    {item.reading}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <p className="m-0 text-sm font-medium leading-relaxed text-sumi">
                  {item.meaning}
                </p>
                {item.partOfSpeech && (
                  <span className="mt-1.5 inline-flex rounded-md bg-paper-200 px-2 py-0.5 text-[11px] font-medium text-sumi-muted">
                    {item.partOfSpeech}
                  </span>
                )}
                {showLevel && <div className="mt-1.5"><LevelBadge level={item.jlptLevel} /></div>}
              </div>

              <span className="inline-flex items-center justify-end gap-1 text-xs font-semibold text-ai opacity-80 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100">
                <span className="hidden sm:inline">Chi tiết</span>
                <Icon name="chevron_right" size={18} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
