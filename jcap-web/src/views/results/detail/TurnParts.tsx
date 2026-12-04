import React from 'react';
import { AudioPlayer, Button, FeedbackItem, Icon, IconButton, JpText } from '../../../components/jcap';
import { Collapse } from '../../../components/results/Collapse';
import type { RoleplayMessageDto } from '../../../types/roleplay';
import { alignFuriganaWithOriginal, sanitizeDisplayJapanese } from '../../../utils/japaneseSanitizer';
import { LEVEL_VIEW, hintText, isVoiceTurn, issueTitle, metricsLine, rubyHtmlToBraces, type UserTurn } from './detailLogic';
import type { usePlayback } from './usePlayback';

type Playback = ReturnType<typeof usePlayback>;

/** Câu Nhật có furigana cho JpText ({漢字|かんじ}); không có furigana thì câu gốc đã làm sạch */
export function jpWithFurigana(m: Pick<RoleplayMessageDto, 'japaneseText' | 'furiganaHtml'>): string {
  const plain = sanitizeDisplayJapanese(m.japaneseText || '');
  if (!m.furiganaHtml) return plain;
  const braces = rubyHtmlToBraces(alignFuriganaWithOriginal(m.furiganaHtml, m.japaneseText));
  return braces || plain;
}

const detailTone = (t: string): 'success' | 'warning' | 'error' | 'tip' => {
  const s = (t || '').toLowerCase();
  return s === 'success' ? 'success' : s === 'error' ? 'error' : s === 'warning' ? 'warning' : 'tip';
};

export const userRecording = (m: RoleplayMessageDto): string | undefined => {
  const d = m.linguisticFeedback?.speechDelivery;
  const fromDelivery = d?.audioUrl && !d.audioUrl.startsWith('blob:') ? d.audioUrl : undefined;
  return m.userAudioUrl || fromDelivery || undefined;
};

/** Phần đánh giá đầy đủ của một lượt (mở/thu) */
export const TurnEvaluation: React.FC<{
  turn: UserTurn;
  playback: Playback;
  onCopy: (text: string) => void;
  withSummary?: boolean;
}> = ({ turn, playback, onCopy, withSummary }) => {
  const fb = turn.message.linguisticFeedback;
  const d = fb?.speechDelivery;
  const voice = isVoiceTurn(d);
  const natural = fb?.naturalAlternative?.trim();
  const said = (turn.message.japaneseText || '').trim();
  const sameAsSaid = natural && natural.replace(/[\s。、！？.!?]/g, '') === said.replace(/[\s。、！？.!?]/g, '');
  const rec = userRecording(turn.message);
  const sample = natural || said;
  const key = `t${turn.message.id}`;
  return (
    <div className="kd-ev">
      {withSummary && fb?.summary && <p className="sum">{fb.summary}</p>}
      {(fb?.details ?? []).map((it, i) => (
        <FeedbackItem key={i} tone={detailTone(it.type)} title={it.aspect || 'Nhận xét'}>
          {it.comment}
        </FeedbackItem>
      ))}
      {withSummary && natural && !sameAsSaid && (
        <FeedbackItem
          tone="tip"
          title="Cách nói tự nhiên hơn"
          suggestion={{ jp: natural }}
          onPlay={() => playback.playText(`${key}-nat`, natural)}
          onCopy={() => onCopy(natural)}
        />
      )}
      {withSummary && natural && sameAsSaid && (
        <p className="kd-natok">
          <Icon name="check_circle" size={18} fill />
          Đã chuẩn tự nhiên
        </p>
      )}
      {fb?.culturalTip && (
        <FeedbackItem tone="tip" title="Mẹo văn hoá">
          {fb.culturalTip}
        </FeedbackItem>
      )}
      <p className="kd-vm tn">{metricsLine(d)}</p>
      {voice && (
        <div className="kd-pl">
          {rec && (
            <AudioPlayer
              variant="bar"
              label="Bản thu của bạn"
              playing={playback.playing === `${key}-rec`}
              progress={playback.progress[`${key}-rec`] ?? 0}
              duration={playback.duration[`${key}-rec`] ?? (d?.speakingDurationSeconds ? Math.round(d.speakingDurationSeconds) : undefined)}
              onToggle={() => playback.playUrl(`${key}-rec`, rec)}
            />
          )}
          {sample && (
            <AudioPlayer
              variant="bar"
              label="Mẫu bản xứ Tokyo"
              playing={playback.playing === `${key}-tts`}
              onToggle={() => playback.playText(`${key}-tts`, sample)}
            />
          )}
        </div>
      )}
    </div>
  );
};

/** Một thẻ "điều nên sửa" (tầng 2) */
export const IssueCard: React.FC<{
  index: number;
  turn: UserTurn;
  open: boolean;
  onToggle: () => void;
  playback: Playback;
  onCopy: (text: string) => void;
}> = ({ index, turn, open, onToggle, playback, onCopy }) => {
  const fb = turn.message.linguisticFeedback;
  const lv = LEVEL_VIEW[turn.status];
  const hint = hintText(fb?.speechDelivery);
  const natural = fb?.naturalAlternative?.trim();
  const sample = natural || turn.message.japaneseText;
  const evId = `kb-is-ev-${turn.message.id}`;
  return (
    <li className="kb-is">
      <div className="ih">
        <span className="no">{index}</span>
        <div>
          <p className="it">{issueTitle(fb)}</p>
          <p className="im">
            <span>Lượt {turn.n}</span>
            <span className={`kd-lvw ${lv.cls}`}>{lv.word}</span>
            {hint && <span className="tn">{hint}</span>}
          </p>
        </div>
      </div>
      {turn.prompt && (
        <p className="ctx">
          Nhân vật hỏi: <span lang="ja">{sanitizeDisplayJapanese(turn.prompt.japaneseText)}</span>
          {turn.prompt.vietnameseMeaning && <span> ({turn.prompt.vietnameseMeaning})</span>}
        </p>
      )}
      <div className="kb-cmp">
        <div className="said">
          <p className="lb">
            <Icon name="record_voice_over" size={16} />
            Bạn đã nói
          </p>
          <JpText text={jpWithFurigana(turn.message)} furigana size="md" />
          {turn.message.vietnameseMeaning && <p className="vi">{turn.message.vietnameseMeaning}</p>}
        </div>
        {natural && (
          <div className="better">
            <p className="lb">
              <Icon name="check_circle" size={16} fill />
              Nên nói
            </p>
            <JpText text={natural} size="md" />
          </div>
        )}
      </div>
      {fb?.summary && (
        <p className="kb-why">
          <Icon name="lightbulb" size={20} />
          <span>{fb.summary}</span>
        </p>
      )}
      <div className="acts">
        <IconButton
          icon={playback.playing === `is${turn.message.id}` ? 'stop' : 'volume_up'}
          label="Nghe câu mẫu"
          variant="ghost"
          size="sm"
          onClick={() => playback.playText(`is${turn.message.id}`, sample)}
        />
        <IconButton icon="content_copy" label="Chép câu" variant="ghost" size="sm" onClick={() => onCopy(sample)} />
        <Button variant="ghost" size="sm" icon="expand_more" aria-expanded={open} aria-controls={evId} onClick={onToggle}>
          {open ? 'Thu gọn' : 'Xem đánh giá đầy đủ'}
        </Button>
      </div>
      <Collapse open={open} id={evId} className="kb-col-is">
        <TurnEvaluation turn={turn} playback={playback} onCopy={onCopy} />
      </Collapse>
    </li>
  );
};
