import React, { useState } from 'react';
import type { DetailEntry } from '../../hooks/useFlashcardBook';
import type { FlashcardCardItem } from '../../types/flashcard';
import { Button, Icon, IconButton, JpText, TextField } from '../jcap';
import { filterCards, type CardStatusFilter } from './bookLogic';
import { CardStatus } from './CardStatus';
import { shortDate } from './format';
import { speakJa } from './speech';

const PER_PAGE = 7;
const FILTERS: { value: CardStatusFilter; label: string; dot?: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'Due', label: 'Đến hạn', dot: 'due' },
  { value: 'Learning', label: 'Đã nhớ', dot: 'learn' },
  { value: 'New', label: 'Chưa học', dot: 'new' },
  { value: 'saved', label: 'Đã lưu' },
];

const statusOf = (c: FlashcardCardItem) =>
  c.srsState === 'Due' ? (
    <CardStatus kind="due">Đến hạn</CardStatus>
  ) : c.srsState === 'Learning' ? (
    <CardStatus kind="learn">{c.nextReviewAt ? `Ôn ${shortDate(c.nextReviewAt)}` : 'Đã nhớ'}</CardStatus>
  ) : (
    <CardStatus kind="new">Chưa học</CardStatus>
  );

const CardRow: React.FC<{ card: FlashcardCardItem; number: number; open: boolean; onToggle: () => void; onSave: () => void }> = ({
  card,
  number,
  open,
  onToggle,
  onSave,
}) => {
  const grammar = card.itemType === 'Grammar';
  const detailId = `fc-card-${card.itemType}-${card.itemId}`;
  const empty = !card.partOfSpeech && !card.explanation && !card.exampleSentence && !(grammar && card.readingOrFormation);
  return (
    <li className="cr">
      <span className="cr-n tnum">{String(number).padStart(2, '0')}</span>
      <span className="cr-w">
        <span className="jp" lang="ja">
          {card.frontText}
        </span>
        {!grammar && card.readingOrFormation && card.readingOrFormation !== card.frontText && (
          <span className="cr-r jp" lang="ja">
            {card.readingOrFormation}
          </span>
        )}
      </span>
      <span className="cr-m">{card.meaning}</span>
      {statusOf(card)}
      <span className="cr-a">
        <IconButton
          size="sm"
          icon={open ? 'expand_less' : 'expand_more'}
          label={`${open ? 'Thu gọn' : 'Xem thêm về'} ${card.frontText}`}
          aria-expanded={open}
          aria-controls={open ? detailId : undefined}
          onClick={onToggle}
        />
        <IconButton size="sm" icon="volume_up" label={`Nghe ${card.frontText}`} onClick={() => speakJa(card.frontText)} />
        <IconButton
          size="sm"
          icon="bookmark"
          className={card.isBookmarked ? 'fcb-saved' : undefined}
          label={card.isBookmarked ? `Bỏ lưu ${card.frontText}` : `Lưu ${card.frontText}`}
          active={card.isBookmarked}
          onClick={onSave}
        />
      </span>
      {open && (
        <div className="cr-d" id={detailId}>
          {card.partOfSpeech && !grammar && (
            <p>
              <b>Từ loại</b>
              {card.partOfSpeech}
            </p>
          )}
          {grammar && card.readingOrFormation && (
            <p>
              <b>Cách kết hợp</b>
              <span className="jp" lang="ja">
                {card.readingOrFormation}
              </span>
            </p>
          )}
          {card.explanation && (
            <p>
              <b>Giải thích</b>
              {card.explanation}
            </p>
          )}
          {card.exampleSentence && (
            <p>
              <b>Ví dụ</b>
              <JpText text={card.exampleSentence} />
            </p>
          )}
          {empty && <p className="mut">Thẻ này chưa có thêm thông tin.</p>}
        </div>
      )}
    </li>
  );
};

/** "Xem cả thẻ": lọc theo trạng thái, tìm trong bộ, 7 thẻ một trang, dòng mở rộng */
export const TopicCards: React.FC<{
  title: string;
  detail?: DetailEntry;
  onBack: () => void;
  onRetry: () => void;
  onSave: (card: FlashcardCardItem) => void;
}> = ({ title, detail, onBack, onRetry, onSave }) => {
  const [filter, setFilter] = useState<CardStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string[]>([]);
  const cards = detail?.status === 'ok' ? detail.data.cards : [];
  const found = filterCards(cards, filter, query);
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const at = Math.min(page, pages);
  const reset = () => {
    setFilter('all');
    setQuery('');
    setPage(1);
  };
  return (
    <section className="pg-r cards" aria-labelledby="fc-cards-title">
      <button type="button" className="back-b" onClick={onBack}>
        <Icon name="arrow_back" size={18} />
        Trang chủ đề
      </button>
      <h2 id="fc-cards-title" className="cd-t">
        <span>{title}</span>
        {detail?.status === 'ok' && <span className="cd-n tnum">{cards.length} thẻ</span>}
      </h2>
      {detail?.status === 'error' ? (
        <div className="fcb-inline-error" role="alert">
          <span>{detail.message}</span>
          <Button size="sm" icon="refresh" onClick={onRetry}>
            Thử lại
          </Button>
        </div>
      ) : detail?.status !== 'ok' ? (
        <div className="fcb-rows-loading" aria-busy="true" aria-label="Đang tải thẻ">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} className="jc-skel" />
          ))}
        </div>
      ) : (
        <>
          <div className="cd-f" role="radiogroup" aria-label="Lọc thẻ">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={filter === f.value}
                className={`cf${filter === f.value ? ' on' : ''}`}
                onClick={() => {
                  setFilter(f.value);
                  setPage(1);
                }}
              >
                {f.dot && <i className={`dot ${f.dot}`} aria-hidden="true" />}
                {f.label}
                <span className="tnum">{filterCards(cards, f.value, '').length}</span>
              </button>
            ))}
          </div>
          <TextField
            className="fcb-find"
            icon="search"
            type="search"
            aria-label="Tìm thẻ trong bộ này"
            placeholder="Tìm từ, cách đọc, nghĩa hoặc ví dụ"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            trailing={query ? <IconButton icon="close" label="Xoá ô tìm thẻ" size="sm" onClick={() => setQuery('')} /> : undefined}
          />
          {found.length > 0 ? (
            <>
              <ul className="cl2">
                {found.slice((at - 1) * PER_PAGE, at * PER_PAGE).map((c) => {
                  const key = `${c.itemType}-${c.itemId}`;
                  return (
                    <CardRow
                      key={key}
                      card={c}
                      number={cards.indexOf(c) + 1}
                      open={open.includes(key)}
                      onToggle={() => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]))}
                      onSave={() => onSave(c)}
                    />
                  );
                })}
              </ul>
              <div className="tpg">
                <Button variant="ghost" size="sm" icon="chevron_left" disabled={at <= 1} onClick={() => setPage(at - 1)}>
                  Trước
                </Button>
                <span className="tnum">
                  {(at - 1) * PER_PAGE + 1}–{Math.min(at * PER_PAGE, found.length)} trên {found.length} thẻ
                </span>
                <Button variant="ghost" size="sm" iconRight="chevron_right" disabled={at >= pages} onClick={() => setPage(at + 1)}>
                  Sau
                </Button>
              </div>
            </>
          ) : (
            <div className="pg-empty sm">
              <span className="fcb-round">
                <Icon name="filter_alt_off" size={28} />
              </span>
              <p>
                <b>{query.trim() ? `Không có thẻ nào khớp “${query.trim()}”` : 'Không có thẻ nào trong mục này'}</b>
              </p>
              <button type="button" className="more-b" onClick={reset}>
                Xem tất cả thẻ
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
