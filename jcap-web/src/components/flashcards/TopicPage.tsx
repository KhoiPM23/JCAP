import React from 'react';
import type { DetailEntry } from '../../hooks/useFlashcardBook';
import type { FlashcardSetSummary } from '../../types/flashcard';
import { Button, Icon, JlptBadge } from '../jcap';
import type { Jlpt } from '../jcap';
import { topicActions, topicStateText, typeLabel } from './bookLogic';
import { formatVnDate } from './format';

export interface TopicPageProps {
  set: FlashcardSetSummary;
  position: number;
  count: number;
  detail?: DetailEntry;
  /** Lớp hoạt ảnh lật trang */
  turnClass: string;
  previousTitle: string;
  nextTitle: string;
  onPrevious: () => void;
  onNext: () => void;
  onRetry: () => void;
  onCards: () => void;
  onDue: () => void;
  onNew: () => void;
  onFree: () => void;
  onTest: () => void;
}

const jpClass = (text: string) => `jp${text.length > 7 ? ' xs' : text.length > 4 ? ' sm' : ''}`;

/** Trang phải: một chủ đề, 5 thẻ đầu, tiến độ và các nút */
export const TopicPage: React.FC<TopicPageProps> = (p) => {
  const s = p.set;
  const actions = topicActions(s);
  const known = Math.max(0, s.learnedCards - s.dueCards);
  const total = Math.max(1, s.totalCards);
  const finished = s.dueCards === 0 && s.newCards === 0 && s.totalCards > 0;
  return (
    <article className={`pg-r topic ${p.turnClass}`} aria-labelledby="fc-topic-title">
      <header className="tp-h">
        <p className="tp-k">
          <JlptBadge level={s.jlptLevel as Jlpt} size="sm" />
          <span className="tag">{typeLabel(s.contentType)}</span>
          <span className="tnum">{s.totalCards} thẻ</span>
        </p>
        <p className="tp-no tnum">
          Trang {p.position} / {p.count}
        </p>
      </header>
      <h2 id="fc-topic-title" className="tp-t">
        {s.topicTitle}
      </h2>
      {s.topicDescription && <p className="tp-d">{s.topicDescription}</p>}

      {p.detail?.status === 'ok' ? (
        <ol className="vocab">
          {p.detail.data.cards.slice(0, 5).map((c) => (
            <li key={`${c.itemType}-${c.itemId}`}>
              <span className={jpClass(c.frontText)} lang="ja">
                {c.frontText}
              </span>
              <span className="vm">{c.meaning}</span>
            </li>
          ))}
        </ol>
      ) : p.detail?.status === 'error' ? (
        <div className="fcb-inline-error" role="alert">
          <span>{p.detail.message}</span>
          <Button size="sm" icon="refresh" onClick={p.onRetry}>
            Thử lại
          </Button>
        </div>
      ) : (
        <ol className="vocab" aria-busy="true" aria-label="Đang tải thẻ">
          {[64, 48, 72, 56, 60].map((w, i) => (
            <li key={i}>
              <i className="jc-skel" style={{ width: 80, height: 18 }} />
              <i className="jc-skel" style={{ width: `${w}%`, height: 14 }} />
            </li>
          ))}
        </ol>
      )}
      <p className="tp-more">
        <button type="button" className="more-b" onClick={p.onCards}>
          Xem cả {s.totalCards} thẻ
        </button>
      </p>

      {/* Màn rộng: nút bên trái, tiến độ bên phải (CSS order); màn hẹp: tiến độ trên, nút dưới */}
      <div className="tp-pb">
        <div className="tp-sum">
          <svg className="sbar" viewBox="0 0 1000 4" preserveAspectRatio="none" width="100%" height="4" aria-hidden="true">
            <rect className="sb0" width="1000" height="4" rx="2" />
            <rect className="b-due" width={(1000 * s.dueCards) / total} height="4" rx="2" />
            <rect className="b-ok" x={(1000 * s.dueCards) / total} width={(1000 * known) / total} height="4" rx="2" />
          </svg>
          <div className="tp-st">
            <ul className="tp-n">
              {(
                [
                  ['d-due', s.dueCards, 'đến hạn'],
                  ['d-ok', known, 'đã nhớ'],
                  ['d-new', s.newCards, 'chưa học'],
                ] as const
              ).map(([dot, n, label]) => (
                <li key={dot} className={n ? undefined : 'z'}>
                  <span className={`lg-dot ${dot}`} aria-hidden="true" />
                  <b className="tnum">{n}</b> <span>{label}</span>
                </li>
              ))}
            </ul>
            <span className="sp" />
            {s.dueCards === 0 && (
              <span className={`st ${finished ? 'ok' : s.learnedCards ? 'lr' : 'new'}`}>
                {finished && <Icon name="task_alt" size={15} />}
                {topicStateText(s)}
              </span>
            )}
          </div>
          {s.dueCards === 0 && s.newCards === 0 && s.nextDueAt && (
            <p className="tp-next">
              <Icon name="event" size={16} />
              Đến hạn kế tiếp: {formatVnDate(s.nextDueAt)}
            </p>
          )}
        </div>

        <div className="tp-a">
          <div className="tp-m">
            {actions.due && (
              <Button variant="primary" icon="event_repeat" onClick={p.onDue}>
                Ôn {s.dueCards} thẻ đến hạn
              </Button>
            )}
            {actions.learnNew && (
              <Button variant={actions.newVariant} icon="school" onClick={p.onNew}>
                {actions.newLabel}
              </Button>
            )}
            {actions.free && (
              <Button variant={actions.freeVariant} icon="all_inclusive" onClick={p.onFree}>
                Ôn thêm tự do
              </Button>
            )}
            <Button className="book-quiz-action" icon="quiz" onClick={p.onTest}>
              Làm bài kiểm tra
            </Button>
          </div>
        </div>
      </div>
      {p.count > 1 && (
        <nav className="topic-turns" aria-label="Lật trang chủ đề">
          <button type="button" className="curl previous" onClick={p.onPrevious} aria-label={`Lật về trang trước: ${p.previousTitle}`}>
            <Icon name="arrow_back" size={18} />
            <span>{p.previousTitle}</span>
          </button>
          <button type="button" className="curl" onClick={p.onNext} aria-label={`Lật sang trang sau: ${p.nextTitle}`}>
            <span>{p.nextTitle}</span>
            <Icon name="arrow_forward" size={18} />
          </button>
        </nav>
      )}
    </article>
  );
};
