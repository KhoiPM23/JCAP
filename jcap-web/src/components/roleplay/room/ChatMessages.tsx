import React, { useEffect, useState } from 'react';
import { Icon, JpText } from '../../jcap';
import type { SumiInkFeedbackDto } from '../../../types/roleplay';
import { TypewriterText } from '../TypewriterText';
import { RoomAvatar } from './RoomAvatar';

const prefersReducedMotion = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

export type TtsState = 'idle' | 'gen' | 'play';

/** Nội dung câu tiếng Nhật: HTML ruby khi bật furigana, chữ thường khi tắt */
const JpLine: React.FC<{ plain: string; rubyHtml: string | null }> = ({ plain, rubyHtml }) =>
  rubyHtml ? (
    <p lang="ja" className="jc-jp jc-jp--md" dangerouslySetInnerHTML={{ __html: rubyHtml }} />
  ) : (
    <JpText text={plain} size="md" as="p" />
  );

interface AiLineProps {
  persona: string;
  plain: string;
  rubyHtml: string | null;
  isLast: boolean;
  isTyping: boolean;
  onTypingDone: () => void;
  translation: string | null;
  showTranslation: boolean;
  translationCost: string | null;
  translationFlash?: React.ReactNode;
  furiOn: boolean;
  hasKanji: boolean;
  tts: TtsState;
  onListen: () => void;
  onToggleTranslation: () => void;
  onToggleFuri: () => void;
}

export const AiLine: React.FC<AiLineProps> = ({
  persona,
  plain,
  rubyHtml,
  isLast,
  isTyping,
  onTypingDone,
  translation,
  showTranslation,
  translationCost,
  translationFlash,
  furiOn,
  hasKanji,
  tts,
  onListen,
  onToggleTranslation,
  onToggleFuri,
}) => {
  const [typing, setTyping] = useState(() => isTyping && !prefersReducedMotion());
  useEffect(() => {
    if (isTyping && prefersReducedMotion()) onTypingDone();
    setTyping(isTyping && !prefersReducedMotion());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTyping]);
  const finish = () => {
    setTyping(false);
    onTypingDone();
  };

  return (
    <div className={`ht-ai${isLast ? ' last' : ''}${typing ? ' typing' : ''}`}>
      <span className="ht-aav">
        <RoomAvatar className="ava xs" />
      </span>
      <div className="col">
        <span className="nm">{persona}</span>
        <div className="box" onClick={typing ? finish : undefined} title={typing ? 'Bấm để hiện cả câu' : undefined}>
          {typing ? (
            <p lang="ja" className="jc-jp jc-jp--md">
              <TypewriterText text={plain} baseSpeedMs={35} onComplete={finish} />
            </p>
          ) : (
            <JpLine plain={plain} rubyHtml={rubyHtml} />
          )}
          {!typing && showTranslation && translation && <p className="vi">{translation}</p>}
        </div>
        {!typing && (
          <div className="tools">
            {tts === 'idle' && (
              <button type="button" className="ht-tool" onClick={onListen}>
                <Icon name="volume_up" size={18} />
                Nghe lại
              </button>
            )}
            {tts === 'gen' && (
              <button type="button" className="ht-tool on" aria-busy="true" onClick={onListen}>
                <span className="so-spin" aria-hidden="true" />
                Đang tạo giọng…
              </button>
            )}
            {tts === 'play' && (
              <button type="button" className="ht-tool on" aria-label="Dừng phát" onClick={onListen}>
                <Icon name="stop" size={18} />
                <span className="so-wv" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                Đang phát…
              </button>
            )}
            {translation && (
              <span className="so-flw">
                <button
                  type="button"
                  className="ht-tool"
                  aria-pressed={showTranslation}
                  title="Lần đầu miễn phí, các lần sau -5đ Tự chủ (tối đa -20đ)"
                  onClick={onToggleTranslation}
                >
                  <Icon name="translate" size={18} />
                  {showTranslation ? 'Ẩn dịch' : 'Dịch'}
                  {!showTranslation && translationCost && <span className="cost">{translationCost}</span>}
                </button>
                {translationFlash}
              </span>
            )}
            {hasKanji && (
              <button type="button" className="ht-tool" aria-pressed={furiOn} onClick={onToggleFuri}>
                {furiOn ? 'Ẩn Furi' : 'Furi'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface MyLineProps {
  plain: string;
  rubyHtml: string | null;
  selected: boolean;
  pending: boolean;
  verdict: 'good' | 'warn' | 'bad' | null;
  isTyped: boolean;
  clarity: number | null;
  furiOn: boolean;
  hasKanji: boolean;
  hasUserAudio: boolean;
  userAudioPlaying: boolean;
  sensei: SumiInkFeedbackDto | null;
  senseiOpen: boolean;
  onPick: () => void;
  onToggleFuri: () => void;
  onPlayUserAudio: () => void;
  onToggleSensei: () => void;
  onLoadLine: (text: string) => void;
}

const senseiTag = (s: SumiInkFeedbackDto) =>
  s.stainType === 'TameguchiSlip' || s.stainType === 'error' ? 'Lưu ý: Thể văn (Lệch vai vế)' : 'Gợi ý: Văn phong (Sắc thái)';

const senseiWhy = (s: SumiInkFeedbackDto) => {
  if (s.message) return s.message;
  if (s.stainType === 'TameguchiSlip' || s.stainType === 'error') return 'Đối phương ở vị thế xã hội cao hơn, bạn nên dùng thể lịch sự (です/ます/敬語).';
  if (s.stainType === 'OverKeigo') return 'Đối thoại thường ngày, dùng kính ngữ quá mức có thể tạo khoảng cách xa cách.';
  return 'Lưu ý về sắc thái biểu đạt hoặc vai vế xã hội.';
};

export const MyLine: React.FC<MyLineProps> = ({
  plain,
  rubyHtml,
  selected,
  pending,
  verdict,
  isTyped,
  clarity,
  furiOn,
  hasKanji,
  hasUserAudio,
  userAudioPlaying,
  sensei,
  senseiOpen,
  onPick,
  onToggleFuri,
  onPlayUserAudio,
  onToggleSensei,
  onLoadLine,
}) => {
  const alt = sensei?.suggestedAlternative ? sensei.suggestedAlternative.replace(/^(gợi ý\s*:\s*)+/i, '').trim() : '';
  return (
    <div className={`ht-me${selected ? ' sel' : ''}`}>
      <div className="col">
        <span className="nm">
          Bạn
          {verdict === 'warn' && <span className="ht-chip warn">Lưu ý</span>}
          {verdict === 'bad' && <span className="ht-chip bad">Cần sửa</span>}
        </span>
        <button type="button" className="box" aria-pressed={selected} aria-label="Xem đánh giá câu này" onClick={onPick} disabled={pending}>
          {rubyHtml ? (
            <span lang="ja" className="jc-jp jc-jp--md" dangerouslySetInnerHTML={{ __html: rubyHtml }} />
          ) : (
            <JpText text={plain} size="md" />
          )}
        </button>
        {pending ? (
          <div className="tools">
            <span className="ht-src" role="status">
              <span className="so-spin sm" aria-hidden="true" />
              Đang chấm câu này…
            </span>
          </div>
        ) : (
          <div className="tools">
            <span className="ht-src">
              <Icon name={isTyped ? 'keyboard' : 'mic'} size={16} />
              {isTyped ? 'Gõ phím' : clarity != null ? `${clarity}% rõ` : 'Nói'}
            </span>
            {hasKanji && (
              <button type="button" className="ht-tool" aria-pressed={furiOn} onClick={onToggleFuri}>
                {furiOn ? 'Ẩn Furi' : 'Furi'}
              </button>
            )}
            <button type="button" className="ht-tool" onClick={onPick}>
              <Icon name="analytics" size={18} />
              Đánh giá
            </button>
            {hasUserAudio && (
              <button type="button" className={`ht-tool${userAudioPlaying ? ' on' : ''}`} onClick={onPlayUserAudio}>
                <Icon name={userAudioPlaying ? 'stop' : 'graphic_eq'} size={18} />
                {userAudioPlaying ? 'Đang phát…' : 'Giọng bạn'}
              </button>
            )}
          </div>
        )}
        {sensei && (
          <>
            <button type="button" className="ht-sensei-btn" aria-expanded={senseiOpen} onClick={onToggleSensei}>
              <Icon name="school" size={16} />
              {senseiTag(sensei)}
            </button>
            {senseiOpen && (
              <div className="ht-sensei">
                <p className="hd">
                  <span>Trợ lý Sensei · Gợi ý điều chỉnh sắc thái</span>
                  <button type="button" className="so-icb sm" aria-label="Đóng" onClick={onToggleSensei}>
                    <Icon name="close" size={18} />
                  </button>
                </p>
                <p className="why">{senseiWhy(sensei)}</p>
                {alt && (
                  <>
                    <p className="lb">Mẫu câu chuẩn tự nhiên</p>
                    <JpText text={alt} size="md" as="p" />
                    <button type="button" className="ht-tool solid" onClick={() => onLoadLine(alt)}>
                      <Icon name="input" size={18} />
                      Nạp câu này
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export type PresenceState = 'idle' | 'think' | 'talk' | 'bow';

export const Presence: React.FC<{ persona: string; state: PresenceState }> = ({ persona, state }) => (
  <div className={`so-pres ${state}`} role="status" aria-live="polite">
    <span className="pav">
      <RoomAvatar />
    </span>
    <span className="pt">
      <b>{persona}</b> {state === 'think' ? 'đang suy nghĩ…' : state === 'talk' ? 'đang nói…' : 'đang chờ bạn trả lời'}
    </span>
    <span className="pd" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  </div>
);
