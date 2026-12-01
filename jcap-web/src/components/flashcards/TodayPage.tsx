import React from 'react';
import type { FlashcardQuota } from '../../types/flashcard';
import { Icon, ProgressBar } from '../jcap';
import type { TodayTask } from './bookLogic';

export const TodoList: React.FC<{ tasks: TodayTask[]; onOpen: (topic: string) => void }> = ({ tasks, onOpen }) => (
  <ul className="todo">
    {tasks.map((t) => (
      <li key={t.key} className={t.done ? 'done' : undefined}>
        <span className={t.done ? 'ck on' : 'ck'} aria-hidden="true">
          {t.done && <Icon name="check" size={15} />}
        </span>
        {/* Dòng đã xong chỉ để đọc */}
        <button type="button" className="td-b" disabled={t.done || !t.topic} onClick={() => t.topic && onOpen(t.topic)}>
          <b>{t.strong}</b> {t.text}
          {t.done && <span className="sr"> (đã xong)</span>}
        </button>
      </li>
    ))}
  </ul>
);

export const QuotaCard: React.FC<{ quota: FlashcardQuota; onBuy: () => void }> = ({ quota, onBuy }) => {
  const out = quota.remainingNewCardsToday <= 0;
  return (
    <div className="ql">
      <div className="ql-h">
        <span>Thẻ mới hôm nay</span>
        <b className="tnum">
          {quota.studiedNewCardsToday}/{quota.totalAllowedNewCardsToday}
        </b>
      </div>
      <ProgressBar size="sm" tone={out ? 'shu' : 'ai'} value={quota.studiedNewCardsToday} max={Math.max(1, quota.totalAllowedNewCardsToday)} />
      <p className="ql-s">
        {out ? 'Đã hết thẻ mới hôm nay.' : `Còn ${quota.remainingNewCardsToday} thẻ mới. Làm mới lúc 00:00.`}
        {out && (
          <>
            {' '}
            <button type="button" className="ql-b" onClick={onBuy}>
              Mở thêm +{quota.unlockBatchSize} thẻ ({quota.unlockCreditCost} Credit)
            </button>
          </>
        )}
      </p>
    </div>
  );
};

const STRIP = {
  due: { icon: 'event_repeat' },
  done: { icon: 'check_circle' },
  fresh: { icon: 'school' },
} as const;

/** Dải "Thẻ đến hạn": có thẻ (mở hộp chọn chế độ), đã ôn xong (không bấm), chưa học thẻ nào (mở Mục lục) */
export const DueStrip: React.FC<{ state: 'due' | 'done' | 'fresh'; total: number; onSelect?: () => void }> = ({ state, total, onSelect }) => (
  <button type="button" className={`pg-saved is-${state}`} aria-disabled={state === 'done' || !onSelect} onClick={state === 'done' ? undefined : onSelect}>
    <Icon name={STRIP[state].icon} size={22} fill />
    <span className="sv-t">
      <b>Thẻ đến hạn</b>
      <span className="sv-w">
        {state === 'due' ? `${total} thẻ` : state === 'done' ? 'Đã ôn xong hôm nay' : 'Bạn chưa có thẻ nào cần ôn. Chọn một bộ để bắt đầu.'}
      </span>
    </span>
    {state !== 'done' && onSelect && <Icon name="chevron_right" size={20} />}
  </button>
);

export interface TodayPageProps {
  date: string;
  tasks: TodayTask[];
  quota: FlashcardQuota | null;
  due: { state: 'due' | 'done' | 'fresh'; total: number };
  /** Điện thoại chỉ hiện khung hạn mức và dải đến hạn ở trang chủ đề */
  phoneVisible: boolean;
  onOpenTopic: (topic: string) => void;
  onBuy: () => void;
  /** Không truyền: dải chỉ để xem (chưa có bộ thẻ nào) */
  onDue?: () => void;
}

/** Trang trái "Việc hôm nay" */
export const TodayPage: React.FC<TodayPageProps> = ({ date, tasks, quota, due, phoneVisible, onOpenTopic, onBuy, onDue }) => (
  <div className={`pg-l pg-today${phoneVisible ? '' : ' no-m'}`}>
    <p className="pg-date">{date}</p>
    <h2 className="pg-h jp" lang="ja">
      今日の復習
    </h2>
    <p className="pg-hs">Việc hôm nay</p>
    <TodoList tasks={tasks} onOpen={onOpenTopic} />
    {quota && <QuotaCard quota={quota} onBuy={onBuy} />}
    <DueStrip state={due.state} total={due.total} onSelect={onDue} />
  </div>
);
