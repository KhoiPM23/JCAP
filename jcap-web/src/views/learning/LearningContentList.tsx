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
    <>
      <div className="lc-row lc-column-names" aria-hidden="true">
        <span>{kind === 'vocabularies' ? 'Từ và cách đọc' : 'Mẫu và cách đọc'}</span>
        <span>Nghĩa tiếng Việt</span>
      </div>
      <ul className="lc-list">
        {items.map(item => (
          <li key={item.id}>
            <Link className="lc-row" to={href(item.id)}>
              <div>
                <JpText text={item.text} className="lc-term" />
                {item.reading && <p className="lc-reading" lang="ja">{item.reading}</p>}
              </div>
              <div>
                <p>{item.meaning}</p>
                {(item.partOfSpeech || showLevel) && (
                  <div className="lc-tags">
                    {showLevel && <LevelBadge level={item.jlptLevel} />}
                    {item.partOfSpeech && <span>{item.partOfSpeech}</span>}
                  </div>
                )}
              </div>
              <Icon name="chevron_right" size={20} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
