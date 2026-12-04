import React, { useState } from 'react';
import { flashcardService } from '../../services/flashcardService';
import type { FlashcardQuota } from '../../types/flashcard';
import { Alert, Button, Modal } from '../jcap';

export interface QuotaTarget {
  setTitle: string;
  newCards: number;
  learnedCards: number;
  studyUrl: string;
  extraUrl?: string;
}

/** Hộp hạn mức thẻ mới: hết lượt, không đủ cho cả bộ, hoặc đã đủ sau khi mua thêm */
export const QuotaModal: React.FC<{
  target: QuotaTarget;
  quota: FlashcardQuota;
  onQuota: (q: FlashcardQuota) => void;
  onGo: (url: string) => void;
  onClose: () => void;
}> = ({ target, quota, onQuota, onGo, onClose }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const left = Math.max(0, quota.remainingNewCardsToday);
  const enough = left > 0 && target.newCards <= left;
  const out = left === 0;
  const now = Math.min(target.newCards, left);

  const unlock = async () => {
    setBusy(true);
    setResult(null);
    const res = await flashcardService.unlockExtraNewCards();
    setBusy(false);
    if (res.success && res.data) {
      onQuota(res.data);
      setResult({ ok: true, text: `Đã mở thêm ${res.data.unlockBatchSize} thẻ mới. Đã trừ ${res.data.unlockCreditCost} Credit.` });
    } else {
      const short = quota.userCreditBalance < quota.unlockCreditCost;
      setResult({
        ok: false,
        text: short ? `Không đủ Credit. Cần ${quota.unlockCreditCost} Credit, bạn đang có ${quota.userCreditBalance}.` : res.message || 'Không mở thêm được thẻ mới.',
      });
    }
  };

  return (
    <Modal
      title={out ? 'Đã hết hạn mức thẻ mới hôm nay' : enough ? 'Đủ hạn mức để học cả bộ' : 'Hạn mức không đủ cho cả bộ'}
      onClose={onClose}
      footer={
        <div className="fcb-modal-actions">
          {!out && (
            <Button variant="primary" icon="school" block onClick={() => onGo(target.studyUrl)}>
              {enough ? `Bắt đầu học ${now} thẻ` : `Tiếp tục học ${now} thẻ`}
            </Button>
          )}
          {!enough && (
            <Button variant={out ? 'primary' : 'secondary'} icon="add" block loading={busy} onClick={unlock}>
              Mở thêm +{quota.unlockBatchSize} thẻ ({quota.unlockCreditCost} Credit)
            </Button>
          )}
          {out && target.learnedCards > 0 && target.extraUrl && (
            <Button variant="secondary" icon="all_inclusive" block onClick={() => onGo(target.extraUrl!)}>
              Ôn thêm tự do
            </Button>
          )}
          <Button variant="ghost" block onClick={onClose}>
            {out ? 'Đóng' : 'Huỷ'}
          </Button>
        </div>
      }
    >
      <p className="dlg-k">{target.setTitle}</p>
      <div className="qm-r">
        <span>
          Hạn mức hôm nay{' '}
          <b className="tnum">
            {quota.studiedNewCardsToday}/{quota.totalAllowedNewCardsToday}
          </b>
        </span>
        <span>
          Số dư <b className="tnum qcr">{quota.userCreditBalance} Credit</b>
        </span>
      </div>
      {!out && !enough && (
        <div className="qm-3">
          <div>
            <b className="tnum">{now}</b>
            <span>Học lượt này</span>
          </div>
          <div>
            <b className="tnum">{target.newCards}</b>
            <span>Thẻ mới của bộ</span>
          </div>
          <div>
            <b className="tnum">{target.newCards - now}</b>
            <span>Còn lại sau đó</span>
          </div>
        </div>
      )}
      {out && (
        <p className="dlg-s">
          Bạn đã học hết {quota.totalAllowedNewCardsToday} thẻ mới hôm nay. Bộ này còn {target.newCards} thẻ mới. Hạn mức tự làm mới lúc 00:00; thẻ đến hạn ôn lại luôn miễn phí.
        </p>
      )}
      {result && <Alert tone={result.ok ? 'success' : 'danger'}>{result.text}</Alert>}
    </Modal>
  );
};

/** Chọn loại thẻ khi ôn mọi thẻ đến hạn */
export const DueModeModal: React.FC<{
  total: number;
  vocabulary: number;
  grammar: number;
  onPick: (kind: 'mixed' | 'vocabulary' | 'grammar') => void;
  onClose: () => void;
}> = ({ total, vocabulary, grammar, onPick, onClose }) => {
  const options = [
    { kind: 'mixed' as const, label: 'Hỗn hợp', hint: 'Trộn từ vựng và ngữ pháp.', count: total, best: true },
    { kind: 'vocabulary' as const, label: 'Chỉ từ vựng', hint: 'Chỉ các thẻ từ vựng đến hạn.', count: vocabulary },
    { kind: 'grammar' as const, label: 'Chỉ ngữ pháp', hint: 'Chỉ các thẻ ngữ pháp đến hạn.', count: grammar },
  ];
  return (
    <Modal
      title="Ôn thẻ đến hạn"
      onClose={onClose}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <p className="dlg-s">
        Bạn có <b className="tnum">{total}</b> thẻ đến hạn. Chọn loại thẻ muốn ôn trong phiên này.
      </p>
      <div className="dm-l" role="group" aria-label="Chọn loại thẻ">
        {options.map((o) => (
          <button key={o.kind} type="button" className={`dm${o.count ? '' : ' off'}`} disabled={!o.count} onClick={() => onPick(o.kind)}>
            <span className="dm-t">
              <b>{o.label}</b>
              <small>{o.hint}</small>
            </span>
            {o.best && <span className="tag rec">Khuyên dùng</span>}
            <span className="dm-n tnum">{o.count} thẻ</span>
          </button>
        ))}
      </div>
    </Modal>
  );
};
