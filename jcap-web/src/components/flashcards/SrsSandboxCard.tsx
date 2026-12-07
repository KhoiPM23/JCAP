import React, { useState } from 'react';
import { flashcardService } from '../../services/flashcardService';
import { Icon } from '../jcap';

export interface SrsSandboxCardProps {
  onMutated: () => Promise<void>;
}

type BusyAction = 'day1' | 'day3' | 'day7' | 'reset' | null;

/** Khung công cụ Test SRS (Sandbox) thu gọn ở chân trang trái Sổ từ vựng */
export const SrsSandboxCard: React.FC<SrsSandboxCardProps> = ({ onMutated }) => {
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const busy = busyAction !== null;

  const handleSimulate = async (days: 1 | 3 | 7) => {
    setBusyAction(`day${days}` as BusyAction);
    setConfirmReset(false);
    setNotice(null);
    try {
      const res = await flashcardService.simulateDays(days);
      if (!res.success) {
        setNotice({ tone: 'err', text: res.message || 'Không thể giả lập thời gian.' });
        return;
      }
      await onMutated();
      setNotice({ tone: 'ok', text: res.message || `Đã giả lập tua nhanh ${days} ngày.` });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReset = async () => {
    setBusyAction('reset');
    setConfirmReset(false);
    setNotice(null);
    try {
      const res = await flashcardService.resetProgress();
      if (!res.success) {
        setNotice({ tone: 'err', text: res.message || 'Không thể đặt lại tiến độ.' });
        return;
      }
      await onMutated();
      setNotice({ tone: 'ok', text: res.message || 'Đã đặt lại toàn bộ tiến độ SRS và hạn mức.' });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="sbx-wrap">
      <section className={`sbx${open ? ' open' : ''}`} aria-label="Bộ công cụ kiểm thử SRS">
        <button
          type="button"
          className="sbx-hd"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sbx-title">
            <Icon name="science" size={16} />
            <span>Test SRS</span>
            <span className="sbx-tag">Sandbox</span>
          </span>
          <Icon name={open ? 'expand_less' : 'expand_more'} size={18} className="sbx-chev" />
        </button>

        {open && (
          <div className="sbx-bd">
            <p className="sbx-desc">Giả lập trôi thời gian cho lịch ôn SRS và hạn mức thẻ mới.</p>
            <div className="sbx-days">
              {([1, 3, 7] as const).map((days) => {
                const actionKey = `day${days}` as const;
                return (
                  <button
                    key={days}
                    type="button"
                    className="sbx-btn tnum"
                    disabled={busy}
                    onClick={() => void handleSimulate(days)}
                  >
                    <Icon name="fast_forward" size={15} />
                    <span>{busyAction === actionKey ? 'Đang chạy…' : `+${days} ngày`}</span>
                  </button>
                );
              })}
            </div>

            {!confirmReset ? (
              <button
                type="button"
                className="sbx-btn sbx-danger"
                disabled={busy}
                onClick={() => {
                  setNotice(null);
                  setConfirmReset(true);
                }}
              >
                <Icon name="restart_alt" size={16} />
                <span>{busyAction === 'reset' ? 'Đang đặt lại…' : 'Reset tiến độ'}</span>
              </button>
            ) : (
              <div className="sbx-cfm" role="alert">
                <p>Xóa toàn bộ tiến độ SRS, lịch sử ôn và hạn mức?</p>
                <div className="sbx-cfm-a">
                  <button
                    type="button"
                    className="sbx-btn sbx-danger-solid"
                    disabled={busy}
                    onClick={() => void handleReset()}
                  >
                    Xác nhận xóa
                  </button>
                  <button
                    type="button"
                    className="sbx-btn"
                    disabled={busy}
                    onClick={() => setConfirmReset(false)}
                  >
                    Huỷ
                  </button>
                </div>
              </div>
            )}

            {notice && (
              <div className={`sbx-msg ${notice.tone}`} role="status">
                <Icon name={notice.tone === 'ok' ? 'check_circle' : 'error'} size={15} />
                <span>{notice.text}</span>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
