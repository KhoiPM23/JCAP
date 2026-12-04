import React from 'react';
import type { FlashcardSetSummary } from '../../types/flashcard';
import { topicKey, typeLabel } from './bookLogic';
import { PageMessage } from './FlashcardBook';

const LIMIT = 12;

/** Kết quả của ô tìm trên đầu trang: chỉ chủ đề, khớp theo tên hoặc mô tả */
export const BookSearchResults: React.FC<{
  query: string;
  found: FlashcardSetSummary[];
  onOpen: (set: FlashcardSetSummary) => void;
  onClear: () => void;
}> = ({ query, found, onOpen, onClear }) => (
  <section className="pg-r srch-p" aria-labelledby="fc-search-title">
    <h2 id="fc-search-title" className="pg-h">
      Kết quả cho “{query.trim()}”
    </h2>
    <p className="pg-hs tnum" role="status">
      {found.length} chủ đề{found.length > LIMIT ? `, hiện ${LIMIT} chủ đề đầu` : ''}
    </p>
    {found.slice(0, LIMIT).map((s) => (
      <button key={topicKey(s)} type="button" className="sr-r" onClick={() => onOpen(s)}>
        <span className={`lvb ${s.jlptLevel.toLowerCase()}`}>{s.jlptLevel}</span>
        <span className="sr-tw">
          <span className="sr-t">{s.topicTitle}</span>
          {s.topicDescription && <small className="sr-d">{s.topicDescription}</small>}
        </span>
        <span className="sr-m tnum">
          {typeLabel(s.contentType)}, {s.totalCards} thẻ
        </span>
      </button>
    ))}
    {found.length === 0 && (
      <PageMessage icon="search_off" title="Không tìm thấy chủ đề nào" text="Thử gõ tên chủ đề hoặc một phần mô tả. Muốn tìm một thẻ, mở bộ rồi dùng ô tìm trong “Xem cả thẻ”.">
        <button type="button" className="more-b" onClick={onClear}>
          Xoá tìm kiếm
        </button>
      </PageMessage>
    )}
  </section>
);
