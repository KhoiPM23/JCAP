import React from 'react';
import type { FlashcardCardItem } from '../../../types/flashcard';
import { Icon, JlptBadge, ProgressBar } from '../../jcap';
import type { Jlpt } from '../../jcap';

export interface StudyLeftProps {
  level?: string;
  typeText: string;
  total: number;
  mode: string;
  title: string;
  done: number;
  extra: boolean;
  counts: { again: number; good: number; easy: number };
  waiting: number;
  leech: number;
  upcoming: { card: FlashcardCardItem; number: number; again: boolean }[];
  ended: boolean;
  /** Phiên không có thẻ: chỉ giữ tên phiên */
  empty: boolean;
}

/** Trang trái khi đang ôn: tóm tắt phiên và các thẻ sắp tới */
export const StudyLeft: React.FC<StudyLeftProps> = (p) => (
  <div className="pg-l tl ssl">
    <p className="tl-k">
      {p.level && <JlptBadge level={p.level as Jlpt} size="sm" />}
      <span className="tag">{p.typeText}</span>
      {!p.empty && <span className="tnum">{p.total} thẻ</span>}
    </p>
    <h2 className="tl-h">
      <span className="jp" lang="ja">
        復習
      </span>
      <span>{p.mode}</span>
    </h2>
    <p className="tl-t">{p.title}</p>
    {!p.empty && (
      <div className="sum ss-p">
        <p className="sum-n">
          <b className="tnum">{p.done}</b>
          <span>
            / {p.total} {p.extra ? 'thẻ đã xem' : 'thẻ đã học'}
          </span>
        </p>
        <ProgressBar value={p.done} max={Math.max(1, p.total)} />
        {!p.extra && (
          <ul className="mix ss-t">
            {(
              [
                ['again', 'replay', 'Cần học lại', p.counts.again],
                ['good', 'thumb_up', 'Tốt', p.counts.good],
                ['easy', 'bolt', 'Dễ', p.counts.easy],
                ['wait', 'hourglass_top', 'Thẻ chờ ôn lại', p.waiting],
              ] as const
            ).map(([cls, icon, label, n]) => (
              <li key={cls} className={cls}>
                <Icon name={icon} size={19} />
                <span>{label}</span>
                <span className="mix-d" aria-hidden="true" />
                <b className="tnum">{n}</b>
              </li>
            ))}
          </ul>
        )}
        {!p.extra && p.leech > 0 && (
          <p className="ss-lc">
            <Icon name="flag" size={18} fill />
            <span>Cần chú ý {p.leech} thẻ</span>
          </p>
        )}
      </div>
    )}
    {!p.ended && p.upcoming.length > 0 && (
      <div className="ss-up">
        <p className="ss-uh">Sắp tới</p>
        <ol>
          {p.upcoming.map((u, i) => (
            <li key={i}>
              <span className="ss-un tnum">{u.number <= p.total ? u.number : ''}</span>
              <span className={`jp${u.card.frontText.length > 9 ? ' xs' : u.card.frontText.length > 6 ? ' sm' : ''}`} lang="ja">
                {u.card.frontText}
              </span>
              {u.again && <span className="tag warn">Lặp lại</span>}
            </li>
          ))}
        </ol>
      </div>
    )}
    {!p.ended && (
      <ul className="rules">
        {(p.extra
          ? ['Ôn thêm tự do chỉ lật và xem thẻ, không đổi lịch ôn.', 'Chuyển thẻ bằng nút “Thẻ trước”, “Thẻ tiếp theo”.']
          : ['Cần học lại: thẻ quay lại cuối phiên, tối đa 2 lần.', 'Lần thứ 3 thẻ vào danh sách Cần chú ý.']
        ).map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    )}
  </div>
);
