import React, { useState } from 'react';
import type { FlashcardCardItem } from '../../../types/flashcard';
import { IconButton, JpText } from '../../jcap';
import { extractJapaneseSentence } from './sessionLogic';

const frontSize = (text: string) => (text.length > 14 ? ' xxs' : text.length > 8 ? ' xs' : text.length > 4 ? ' sm' : '');

const Example: React.FC<{ card: FlashcardCardItem; grammar: boolean }> = ({ card, grammar }) => {
  const { ja, vi } = extractJapaneseSentence(card.exampleSentence);
  if (!ja) return null;
  return (
    <span className={`b-ex${grammar ? ' g' : ''}`}>
      {grammar && <span className="b-lbl">Ví dụ</span>}
      <JpText text={ja} />
      {vi && <span className="b-ex-vi">{vi}</span>}
    </span>
  );
};

/**
 * Thẻ lật quanh trục ngang. Dựng lại (đổi key) khi sang thẻ khác nên thẻ mới trượt vào, không lật.
 * Các nút nghe và lưu nằm ngoài nút thẻ để không lồng nút trong nút.
 */
export const StudyCard: React.FC<{
  card: FlashcardCardItem;
  grammar: boolean;
  flipped: boolean;
  /** Thẻ thứ chẵn hay lẻ, để hiệu ứng trượt vào chạy lại */
  step: number;
  onFlip: () => void;
  onListen: () => void;
  onExample: () => void;
  onSave: () => void;
  phone: boolean;
}> = ({ card, grammar, flipped, step, onFlip, onListen, onExample, onSave, phone }) => {
  const [flips, setFlips] = useState(0);
  const hasExample = !!extractJapaneseSentence(card.exampleSentence).ja;
  const listenOff = grammar && !flipped;
  return (
    <div className={`kdeck e${step % 2}`}>
      <button
        type="button"
        className={`kcard${flipped ? ' flipped' : ''}${flips ? ` fa f${flips % 2}` : ''}`}
        aria-pressed={flipped}
        onClick={() => {
          setFlips((n) => n + 1);
          onFlip();
        }}
      >
        <span className="hole" aria-hidden="true" />
        <span className="inner">
          <span className="face front" aria-hidden={flipped}>
            <span className="b-lbl2">Mặt trước</span>
            <span className={`f-w jp${frontSize(card.frontText)}`} lang="ja">
              {card.frontText}
            </span>
            <span className="f-hd">{phone ? 'Chạm vào thẻ để lật' : 'Bấm vào thẻ hoặc phím Space để lật'}</span>
          </span>
          <span className={`face back ${grammar ? 'g' : 'v'}`} aria-hidden={!flipped}>
            <span className="b-lbl2">Mặt sau</span>
            {!grammar && card.readingOrFormation && card.readingOrFormation !== card.frontText && (
              <span className="b-rd jp" lang="ja">
                {card.readingOrFormation}
              </span>
            )}
            <span className={`b-w jp${grammar ? ' g' : ''}`} lang="ja">
              {card.frontText}
            </span>
            {grammar && card.readingOrFormation && (
              <span className="b-form">
                <span className="b-lbl">Cách kết hợp</span>
                <span className="jp" lang="ja">
                  {card.readingOrFormation}
                </span>
              </span>
            )}
            <span className={`b-m${card.meaning.length > 46 ? ' long' : ''}`}>{card.meaning}</span>
            {!grammar && card.partOfSpeech && <span className="b-pos">{card.partOfSpeech}</span>}
            <Example card={card} grammar={grammar} />
            {card.explanation && <span className="b-x">{card.explanation}</span>}
          </span>
        </span>
      </button>
      <div className="kc-tools" role="toolbar" aria-label="Công cụ thẻ">
        <IconButton size="sm" icon="volume_up" label={phone ? 'Nghe mẫu' : 'Nghe mẫu (A)'} disabled={listenOff} onClick={onListen} />
        {flipped && hasExample && <IconButton size="sm" icon="record_voice_over" label={phone ? 'Nghe câu ví dụ' : 'Nghe câu ví dụ (E)'} onClick={onExample} />}
        <IconButton
          size="sm"
          icon="bookmark"
          className={card.isBookmarked ? 'fcb-saved' : undefined}
          label={`${card.isBookmarked ? 'Bỏ lưu thẻ' : 'Lưu thẻ'}${phone ? '' : ' (B)'}`}
          active={!!card.isBookmarked}
          onClick={onSave}
        />
      </div>
    </div>
  );
};

export const RatingButtons: React.FC<{
  locked: boolean;
  hints: { again: string; good: string; easy: string };
  phone: boolean;
  onRate: (r: 'Again' | 'Good' | 'Easy') => void;
}> = ({ locked, hints, phone, onRate }) => (
  <>
    <div className="rate" role="group" aria-label="Bạn nhớ thẻ này thế nào">
      {(
        [
          ['Again', 'again', 'Cần học lại', hints.again, '1'],
          ['Good', 'good', 'Tốt', hints.good, '2'],
          ['Easy', 'easy', 'Dễ', hints.easy, '3'],
        ] as const
      ).map(([rating, cls, title, sub, key]) => (
        <button key={rating} type="button" className={`rb ${cls}`} aria-disabled={locked} onClick={() => !locked && onRate(rating)}>
          <span className="r-t">{title}</span>
          <span className="r-s">{sub}</span>
          {!phone && <kbd aria-hidden="true">{key}</kbd>}
        </button>
      ))}
    </div>
    <p className={`rh${locked ? '' : ' hide'}`}>Lật thẻ để xem nghĩa trước khi đánh giá.</p>
  </>
);
