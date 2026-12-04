import React, { useState } from 'react';
import type { FlashcardSetSummary } from '../../types/flashcard';
import { Button } from '../jcap';
import { percentLearned, topicKey, topicState, topicStateText } from './bookLogic';

const PER_PAGE = 12;

/** Mục lục: chủ đề của cấp đang mở, 12 dòng một trang */
export const TopicToc: React.FC<{
  heading: string;
  list: FlashcardSetSummary[];
  current: number;
  onOpen: (index: number) => void;
}> = ({ heading, list, current, onOpen }) => {
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const [page, setPage] = useState(Math.floor(Math.max(0, current) / PER_PAGE) + 1);
  const at = Math.min(page, pages);
  return (
    <section className="pg-r toc" aria-labelledby="fc-toc-title">
      <h2 id="fc-toc-title" className="pg-h jp" lang="ja">
        目次
      </h2>
      <p className="pg-hs">
        Mục lục {heading}, {list.length} chủ đề. Bấm một dòng để mở trang.
      </p>
      <div className="toc-c">
        {list.slice((at - 1) * PER_PAGE, at * PER_PAGE).map((s, k) => {
          const index = (at - 1) * PER_PAGE + k;
          const state = topicState(s);
          const mark = state === 'due' ? String(s.dueCards) : state === 'ok' ? 'Xong' : state === 'lr' ? `${percentLearned(s)}%` : '';
          return (
            <button key={topicKey(s)} type="button" className="kl" aria-label={`Trang ${index + 1}: ${s.topicTitle}, ${s.totalCards} thẻ, ${topicStateText(s)}`} onClick={() => onOpen(index)}>
              <span className="kl-p tnum">{index + 1}</span>
              <span className="kl-t">{s.topicTitle}</span>
              {s.contentType === 'Grammar' && <small className="kl-g">ngữ pháp</small>}
              <span className="kl-dots" aria-hidden="true" />
              <span className="tnum kl-n">{s.totalCards}</span>
              <span className={`km ${mark ? state : ''}`}>{mark}</span>
            </button>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="tpg">
          <Button variant="ghost" size="sm" icon="chevron_left" disabled={at <= 1} onClick={() => setPage(at - 1)}>
            Trang trước
          </Button>
          <span className="tnum">
            Trang mục lục {at}/{pages}
          </span>
          <Button variant="ghost" size="sm" iconRight="chevron_right" disabled={at >= pages} onClick={() => setPage(at + 1)}>
            Trang sau
          </Button>
        </div>
      )}
    </section>
  );
};
