import React from 'react';
import type { FlashcardCardItem, FlashcardSession } from '../../../types/flashcard';
import { Alert, Button, Icon } from '../../jcap';
import { formatDuration, formatVnDateTime } from '../format';

export type EndKind = 'complete' | 'pause' | 'extra' | 'mini';

const HEAD: Record<EndKind, { icon: string; cls: string; title: string }> = {
  complete: { icon: 'check', cls: '', title: 'Xong phiên ôn rồi' },
  pause: { icon: 'pause', cls: ' pause', title: 'Phiên ôn đã tạm dừng' },
  extra: { icon: 'visibility', cls: ' free', title: 'Đã xem hết thẻ' },
  mini: { icon: 'bolt', cls: '', title: 'Đã ôn xong các thẻ khó' },
};

export const StudyEnd: React.FC<{
  kind: EndKind;
  total: number;
  seen: number;
  recorded: number;
  left: number;
  waiting: number;
  counts: { again: number; good: number; easy: number };
  seconds?: number;
  leech: FlashcardCardItem[];
  demo: boolean;
  actions: React.ReactNode;
}> = (p) => {
  const head = HEAD[p.kind];
  const sum = p.counts.again + p.counts.good + p.counts.easy;
  const part = (n: number) => (sum ? (1000 * n) / sum : 0);
  const time = p.seconds ? ` trong ${formatDuration(p.seconds)}` : '';
  const text =
    p.kind === 'pause'
      ? 'Thẻ bạn đã đánh giá được ghi nhận. Bạn có thể tiếp tục phiên này ngay hoặc sau từ Lịch sử.'
      : p.kind === 'extra'
        ? `Bạn đã xem ${p.seen} thẻ${time}.`
        : p.kind === 'mini'
          ? 'Ôn nhanh thẻ khó không đổi lịch ôn.'
          : `Bạn đã ôn ${p.total} thẻ${time}.`;
  return (
    <section className="pg-r ss-end" aria-labelledby="fc-end-title">
      <span className={`end-ic${head.cls}`} aria-hidden="true">
        <Icon name={head.icon} size={32} />
      </span>
      <h2 id="fc-end-title" className="ss-et">
        {head.title}
      </h2>
      <p className="ss-es" role="status">
        {text}
      </p>
      {p.kind === 'pause' && (
        <div className={`end-p${p.waiting > 0 ? ' three' : ''}`}>
          <div>
            <b className="tnum">{p.recorded}</b>
            <span>Thẻ đã ghi nhận</span>
          </div>
          <div>
            <b className="tnum">{p.left}</b>
            <span>Thẻ chưa ôn</span>
          </div>
          {p.waiting > 0 && (
            <div>
              <b className="tnum">{p.waiting}</b>
              <span>Thẻ chờ ôn lại</span>
            </div>
          )}
        </div>
      )}
      {p.kind !== 'extra' && (
        <>
          <div className="end-r">
            {(
              [
                ['again', 'Cần học lại', p.counts.again],
                ['good', 'Tốt', p.counts.good],
                ['easy', 'Dễ', p.counts.easy],
              ] as const
            ).map(([cls, label, n]) => (
              <div key={cls} className={`er ${cls}`}>
                <b className="tnum">{n}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <div className="end-bar" aria-hidden="true">
            <svg viewBox="0 0 1000 8" preserveAspectRatio="none" width="100%" height="8">
              <rect className="sb0" width="1000" height="8" rx="4" />
              <rect className="b-again" width={part(p.counts.again)} height="8" rx="4" />
              <rect className="b-good" x={part(p.counts.again)} width={part(p.counts.good)} height="8" rx="4" />
              <rect className="b-easy" x={part(p.counts.again) + part(p.counts.good)} width={part(p.counts.easy)} height="8" rx="4" />
            </svg>
          </div>
          <p className="end-tot">
            Tổng số lượt đánh giá: <b className="tnum">{sum}</b>
          </p>
        </>
      )}
      {p.kind === 'extra' && (
        <p className="end-note">
          <Icon name="info" size={20} />
          <span>Ôn thêm tự do không thay đổi lịch ôn của thẻ.</span>
        </p>
      )}
      {p.demo && p.kind !== 'pause' && <Alert tone="info">Đây là bộ mẫu học thử, kết quả không được lưu.</Alert>}
      {p.kind !== 'extra' && p.leech.length > 0 && (
        <div className="leech">
          <h3 className="lc-t">
            <Icon name="flag" size={20} fill />
            <span>Cần chú ý {p.leech.length} thẻ</span>
          </h3>
          <p className="lc-s">Bạn chọn “Cần học lại” quá 2 lần trong phiên này.</p>
          <ul>
            {p.leech.map((c) => (
              <li key={`${c.itemType}-${c.itemId}`}>
                <span className="jp" lang="ja">
                  {c.frontText}
                </span>
                <span>{c.meaning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="end-a">{p.actions}</div>
    </section>
  );
};

/** Bốn màn khi phiên không có thẻ nào để học */
export const StudyEmpty: React.FC<{
  session: FlashcardSession | null;
  error: string | null;
  canExtra: boolean;
  unlocking: boolean;
  unlockError: string | null;
  onUnlock: () => void;
  onExtra: () => void;
  onRetry: () => void;
  onBack: () => void;
}> = (p) => {
  const reason = p.session?.emptyReason;
  const quota = reason === 'QuotaExhausted' ? p.session?.quota : null;
  const next = p.session?.nextDueAtWhenEmpty ? formatVnDateTime(p.session.nextDueAtWhenEmpty) : '';
  const view = p.error
    ? { icon: 'cloud_off', title: 'Chưa bắt đầu được phiên ôn', text: p.error }
    : quota
      ? { icon: 'hourglass_empty', title: 'Đã hết hạn mức thẻ mới hôm nay', text: `Bộ này còn ${p.session?.remainingNewCardsInSource ?? 0} thẻ chưa học. Hạn mức tự làm mới lúc 00:00.` }
      : reason === 'NoDueCards'
        ? { icon: 'event_available', title: 'Hiện chưa có thẻ nào đến hạn ôn tập', text: 'Thẻ đã học chưa đến ngày ôn lại. Ôn thêm tự do không đổi lịch ôn.' }
        : reason === 'AllCompleted'
          ? { icon: 'task_alt', title: 'Bạn đã học hết toàn bộ thẻ trong bộ này', text: 'Thẻ nào đến hạn sẽ hiện ở trang chủ đề.' }
          : { icon: 'inbox', title: 'Không có thẻ nào trong phiên học', text: 'Hãy quay lại và chọn bộ khác.' };
  const showExtra = !p.error && p.canExtra;
  return (
    <section className="pg-r ss-end ss-empty" aria-labelledby="fc-empty-title">
      <span className="end-ic empty" aria-hidden="true">
        <Icon name={view.icon} size={32} />
      </span>
      <h2 id="fc-empty-title" className="ss-et">
        {view.title}
      </h2>
      {p.session?.setTitle && <p className="ss-es">{p.session.setTitle}</p>}
      <p className="ss-es" role="status">
        {view.text}
      </p>
      {quota && (
        <div className="end-p three">
          <div>
            <b className="tnum">
              {quota.studiedNewCardsToday}/{quota.totalAllowedNewCardsToday}
            </b>
            <span>Hạn mức đã dùng</span>
          </div>
          <div>
            <b className="tnum">{p.session?.remainingNewCardsInSource ?? 0}</b>
            <span>Thẻ chưa học</span>
          </div>
          <div>
            <b className="tnum">{quota.userCreditBalance}</b>
            <span>Số dư Credit</span>
          </div>
        </div>
      )}
      {(reason === 'NoDueCards' || reason === 'AllCompleted') && next && (
        <p className="end-note">
          <Icon name="event" size={20} />
          <span>Đến hạn kế tiếp: {next}</span>
        </p>
      )}
      {p.unlockError && <Alert tone="danger">{p.unlockError}</Alert>}
      <div className="end-a">
        {p.error && (
          <Button variant="primary" icon="refresh" onClick={p.onRetry}>
            Thử lại
          </Button>
        )}
        {quota && (
          <Button variant="primary" icon="add" loading={p.unlocking} onClick={p.onUnlock}>
            Mở thêm +{quota.unlockBatchSize} thẻ ({quota.unlockCreditCost} Credit)
          </Button>
        )}
        {showExtra && (
          <Button variant="secondary" icon="all_inclusive" onClick={p.onExtra}>
            Ôn thêm tự do
          </Button>
        )}
        <Button variant={!p.error && !quota && !showExtra ? 'primary' : 'ghost'} icon="arrow_back" onClick={p.onBack}>
          Quay lại
        </Button>
      </div>
    </section>
  );
};
