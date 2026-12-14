import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal, SegmentedControl } from '../../jcap';
import { voicevoxService, type VoiceOption } from '../../../services/voicevoxService';

interface SummaryProps {
  title: string;
  level: string;
  done: number;
  total: number;
  turns: number;
  progressLabel?: string;
  turnsLabel?: string;
}

const Summary: React.FC<SummaryProps> = ({ title, level, done, total, turns, progressLabel = 'Tiến độ nhiệm vụ', turnsLabel = 'Số lượt hội thoại' }) => (
  <>
    <p className="so-msub">
      Kịch bản: {title} (JLPT {level})
    </p>
    <dl className="so-msum">
      <div>
        <dt>{progressLabel}</dt>
        <dd className="tn">
          {done} / {total}
        </dd>
      </div>
      <div>
        <dt>{turnsLabel}</dt>
        <dd className="tn">{turns} lượt</dd>
      </div>
    </dl>
  </>
);

interface EndModalProps extends SummaryProps {
  open: boolean;
  allDone: boolean;
  naturallyConcluded: boolean;
  isAdmin: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Kết thúc sớm (cảnh báo) hoặc Hoàn thành phiên (khi đã xong mọi nhiệm vụ) */
export const EndSessionModal: React.FC<EndModalProps> = ({ open, allDone, naturallyConcluded, isAdmin, busy, onCancel, onConfirm, ...sum }) => {
  if (!open) return null;
  const finished = allDone || naturallyConcluded;
  return (
    <Modal
      open
      className="so-ov-modal"
      title={finished ? 'Hoàn thành phiên luyện tập' : 'Kết thúc phiên sớm?'}
      icon={finished ? 'task_alt' : 'warning'}
      tone={finished ? 'success' : 'warning'}
      onClose={busy ? undefined : onCancel}
      footer={
        <div className="so-mfoot">
          <button type="button" className="so-btn" onClick={onCancel} disabled={busy}>
            Tiếp tục nói chuyện
          </button>
          <button type="button" className={`so-btn ${finished ? 'ok' : 'danger'}`} onClick={onConfirm} disabled={busy} aria-busy={busy}>
            {busy && <span className="so-spin sm" aria-hidden="true" />}
            {busy ? 'Đang kết thúc…' : 'Xác nhận kết thúc'}
          </button>
        </div>
      }
    >
      <Summary {...sum} />
      {finished ? (
        <>
          {naturallyConcluded && (
            <p className="so-good">
              <Icon name="celebration" size={18} />
              Cuộc hội thoại đã kết thúc trọn vẹn và tự nhiên (+ điểm ấn tượng).
            </p>
          )}
          <p>Bấm xác nhận để lưu kết quả và xem đánh giá.</p>
        </>
      ) : (
        <p>
          {isAdmin
            ? 'Phiên kiểm thử kịch bản sẽ dừng lại và chuyển sang trang kết quả.'
            : 'Phiên dừng tại đây và được chấm với phần đã nói. Credit đã dùng không được hoàn lại.'}
        </p>
      )}
    </Modal>
  );
};

interface PauseModalProps extends SummaryProps {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
  description?: string;
  confirmLabel?: string;
  stayLabel?: string;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  open,
  onStay,
  onLeave,
  description = 'Tiến độ và hội thoại đã được tự động lưu. Bạn có thể quay lại tiếp tục từ trang kịch bản.',
  confirmLabel = 'Tạm dừng và rời phòng',
  stayLabel = 'Ở lại luyện tiếp',
  ...sum
}) => {
  if (!open) return null;
  return (
    <Modal
      open
      title="Tạm dừng phiên luyện tập?"
      icon="pause_circle"
      tone="ai"
      onClose={onStay}
      footer={
        <div className="so-mfoot">
          <button type="button" className="so-btn" onClick={onStay}>
            {stayLabel}
          </button>
          <button type="button" className="so-btn pri" onClick={onLeave}>
            {confirmLabel}
          </button>
        </div>
      }
    >
      <Summary {...sum} progressLabel="Tiến độ hiện tại" turnsLabel="Số lượt đã nói" />
      <p>{description}</p>
    </Modal>
  );
};

const REGION_LABEL: Record<string, string> = {
  Tohoku: 'Tohoku',
  Kanto: 'Kanto',
  Kansai: 'Kansai',
  Chubu: 'Chubu',
  Kyushu: 'Kyushu',
  Shikoku: 'Shikoku',
  Chugoku: 'Chugoku',
  Hokkaido: 'Hokkaido',
  Other: 'Toàn quốc',
};

/** Gom tên vùng VOICEVOX về một nhóm vùng để lọc */
export const regionGroupOf = (region?: string): string => {
  const r = (region || '').toLowerCase();
  if (/tohoku|sendai|miyagi|aomori|akita|fukushima|shirakami/.test(r)) return 'Tohoku';
  if (/shikoku/.test(r)) return 'Shikoku';
  if (/kansai|kyoto|nara|osaka/.test(r)) return 'Kansai';
  if (/chubu|toyama|nagano|nagoya|hokuriku/.test(r)) return 'Chubu';
  if (/kyushu|oita|bungo/.test(r)) return 'Kyushu';
  if (/chugoku|hiroshima/.test(r)) return 'Chugoku';
  if (/mombetsu|hokkaido/.test(r)) return 'Hokkaido';
  if (/kanto|tokyo|saitama/.test(r)) return 'Kanto';
  return 'Other';
};

export const regionLabelOf = (region?: string) => REGION_LABEL[regionGroupOf(region)];

export const voiceNameOf = (v: VoiceOption) => {
  const style = v.styleVietnamese || v.styleName;
  return style ? `${v.speakerName} (${style})` : v.speakerName || v.displayName;
};

interface VoiceModalProps {
  open: boolean;
  voices: VoiceOption[];
  selectedVoiceId: number;
  recommendedVoiceId?: number;
  onClose: () => void;
  onApply: (voiceId: number) => void;
}

export const VoiceModal: React.FC<VoiceModalProps> = ({ open, voices, selectedVoiceId, recommendedVoiceId, onClose, onApply }) => {
  const [region, setRegion] = useState('all');
  const [current, setCurrent] = useState(selectedVoiceId);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = () => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {
        /* bỏ qua */
      }
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  useEffect(() => {
    if (open) {
      setCurrent(selectedVoiceId);
      setRegion('all');
    } else {
      stopPreview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedVoiceId]);

  useEffect(() => () => stopPreview(), []);

  const regionOptions = useMemo(() => {
    const present = new Set(voices.map((v) => regionGroupOf(v.region)));
    return [
      { value: 'all', label: 'Tất cả các vùng' },
      ...Object.keys(REGION_LABEL)
        .filter((k) => present.has(k))
        .map((k) => ({ value: k, label: REGION_LABEL[k] })),
    ];
  }, [voices]);

  const list = useMemo(() => {
    const filtered = region === 'all' ? voices : voices.filter((v) => regionGroupOf(v.region) === region);
    return [...filtered].sort((a, b) => Number(b.id === recommendedVoiceId) - Number(a.id === recommendedVoiceId));
  }, [voices, region, recommendedVoiceId]);

  const togglePreview = async (id: number) => {
    if (playingId === id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingId(id);
    try {
      const audio = await voicevoxService.playVoicePreview(id);
      audioRef.current = audio;
      if (audio) {
        audio.onended = () => setPlayingId((p) => (p === id ? null : p));
        audio.onerror = () => setPlayingId((p) => (p === id ? null : p));
      } else {
        setPlayingId(null);
      }
    } catch {
      setPlayingId(null);
    }
  };

  if (!open) return null;
  return (
    <Modal
      open
      size="lg"
      title="Đổi nhân vật và giọng đọc AI"
      icon="record_voice_over"
      tone="ai"
      onClose={onClose}
      footer={
        <div className="so-mfoot">
          <button type="button" className="so-btn" onClick={onClose}>
            Huỷ
          </button>
          <button
            type="button"
            className="so-btn pri"
            onClick={() => {
              stopPreview();
              onApply(current);
            }}
          >
            Áp dụng ngay
          </button>
        </div>
      }
    >
      <div className="so-regions">
        <SegmentedControl ariaLabel="Lọc theo vùng" size="sm" options={regionOptions} value={region} onChange={setRegion} />
      </div>
      <ul className="so-voices">
        {list.map((v) => {
          const on = v.id === current;
          const playing = playingId === v.id;
          return (
            <li key={v.id}>
              <button type="button" className={`so-voice${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setCurrent(v.id)}>
                <span className="r" aria-hidden="true" />
                <span className="tx">
                  <b>{voiceNameOf(v)}</b>
                  <span>
                    {regionLabelOf(v.region)}
                    {v.description ? ` · ${v.description}` : ''}
                  </span>
                </span>
                {v.id === recommendedVoiceId && <span className="rec">Khuyên dùng cho kịch bản</span>}
              </button>
              <button type="button" className={`so-vplay${playing ? ' on' : ''}`} aria-pressed={playing} onClick={() => void togglePreview(v.id)}>
                {playing ? (
                  <>
                    <Icon name="stop" size={18} />
                    <span className="so-wv" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                    Dừng
                  </>
                ) : (
                  <>
                    <Icon name="play_arrow" size={18} />
                    Nghe thử
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
};

/** Lớp phủ khi đang chốt phiên và chấm điểm */
export const FinishingOverlay: React.FC<{ open: boolean }> = ({ open }) => {
  if (!open) return null;
  return (
    <div className="jc-overlay so-ov so-fin" role="status" aria-live="polite">
      <div className="so-fin-c">
        <span className="seal xl" lang="ja" aria-hidden="true">
          済
        </span>
        <p className="t">Đang hoàn tất phiên luyện tập…</p>
        <p className="s">Hệ thống đang tổng hợp điểm và phân tích năng lực hội thoại của bạn.</p>
        <span className="so-bar" aria-hidden="true">
          <i />
        </span>
      </div>
    </div>
  );
};
