import { Link } from 'react-router-dom';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import type { LearningContentKind, LearnerContentRow } from '../../types/learnerLearning';
import { LevelBadge } from './LearningShared';
import './learningContents.css';

export function LearningContentList({ items, kind, href, showLevel = false }: {
  items: LearnerContentRow[];
  kind: LearningContentKind;
  href: (id: number) => string;
  showLevel?: boolean;
}) {
  return <>
    <div className="ll-column-headings" aria-hidden="true">
      <span>{kind === 'vocabularies' ? 'Từ và cách đọc' : 'Mẫu và cách đọc'}</span>
      <span>Nghĩa tiếng Việt</span>
    </div>
    <ul className="lc-content-list">
      {items.map(item => <li key={item.id}>
        <Link className="lc-content-row" to={href(item.id)}>
          <div className="ll-word">
            <JpText text={item.text} className="lc-row-japanese" />
            {item.reading && <p className="lc-row-reading" lang="ja">{item.reading}</p>}
          </div>
          <div className="ll-definition">
            <p className="lc-row-meaning">{item.meaning}</p>
            {item.partOfSpeech && <p className="lc-row-pos">{item.partOfSpeech}</p>}
            {showLevel && <div className="ll-result-level"><LevelBadge level={item.jlptLevel} /></div>}
          </div>
          <span className="lc-row-arrow"><Icon name="chevron_right" size={20} /></span>
        </Link>
      </li>)}
    </ul>
  </>;
}
