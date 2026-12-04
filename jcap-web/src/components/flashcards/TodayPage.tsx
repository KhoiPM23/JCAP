import React from 'react';
import type { FlashcardQuota } from '../../types/flashcard';
import { Icon, ProgressBar } from '../jcap';
import type { TodayTask } from './bookLogic';

type DueState = 'due' | 'done' | 'fresh';

/** Dòng đầu danh sách: thẻ đến hạn (mở hộp chọn chế độ), đã ôn xong (không bấm), chưa học thẻ nào (mở Mục lục) */
export const DueRow: React.FC<{ state: DueState; total: number; onSelect: () => void }> = ({ state, total, onSelect }) => (
  <li className={`td-due ${state === 'due' ? 'on' : state}`}>
    <span className={state === 'done' ? 'ck on' : 'ck'} aria-hidden="true">
      {state === 'done' && <Icon name="check" size={15} />}
    </span>
    <button type="button" className="td-b" aria-disabled={state === 'done'} onClick={state === 'done' ? undefined : onSelect}>
      <b>{state === 'due' ? `Ôn ${total} thẻ` : 'Thẻ đến hạn'}</b> {state === 'due' ? 'đến hạn hôm nay' : state === 'done' ? 'đã ôn xong hôm nay' : 'chọn một bộ để bắt đầu'}
    </button>
    {state !== 'done' && <Icon name="chevron_right" size={20} className="td-go" />}
  </li>
);

export const TodoList: React.FC<{ tasks: TodayTask[]; onOpen: (topic: string) => void; first?: React.ReactNode }> = ({ tasks, onOpen, first }) => (
  <ul className="todo">
    {first}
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

export interface TodayPageProps {
  date: string;
  tasks: TodayTask[];
  quota: FlashcardQuota | null;
  due: { state: DueState; total: number };
  /** Điện thoại chỉ hiện dòng thẻ đến hạn và khung hạn mức, ở trang chủ đề */
  phoneVisible: boolean;
  onOpenTopic: (topic: string) => void;
  onBuy: () => void;
  /** Không truyền (chưa có bộ thẻ nào): không có dòng thẻ đến hạn */
  onDue?: () => void;
  footer?: React.ReactNode;
}

/** Trang trái "Việc hôm nay" */
export const TodayPage: React.FC<TodayPageProps> = ({ date, tasks, quota, due, phoneVisible, onOpenTopic, onBuy, onDue, footer }) => (
  <div className={`pg-l pg-today${phoneVisible ? '' : ' no-m'}`}>
    <p className="pg-date">{date}</p>
    <h2 className="pg-h jp" lang="ja">
      今日の復習
    </h2>
    <p className="pg-hs">Việc hôm nay</p>
    <TodoList tasks={tasks} onOpen={onOpenTopic} first={onDue && <DueRow state={due.state} total={due.total} onSelect={onDue} />} />
    {quota && <QuotaCard quota={quota} onBuy={onBuy} />}
    {footer}
  </div>
);
