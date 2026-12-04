import React, { useEffect, useRef, useState } from 'react';
import { Button, Icon } from '../jcap';
import type { FeedbackTicket } from '../../services/feedbackService';
import { CATEGORIES, FILTERS, SUPPORT_CATEGORIES, statusView, supportTime } from './meta';
import type { CategoryFilter, TicketFilter, Viewer } from './thread';

export const TicketStatus: React.FC<{ ticket: FeedbackTicket; inLearnerList?: boolean; pill?: boolean }> = ({ ticket, inLearnerList, pill }) => {
  const s = statusView(ticket, inLearnerList);
  return (
    <span className={`sup-status ${s.tone} ${pill ? 'pill' : ''}`}>
      <Icon name={s.icon} size={pill ? 16 : 14} />
      {s.label}
    </span>
  );
};

export const TicketList: React.FC<{
  viewer: Viewer;
  /** Phiếu sau khi lọc */
  tickets: FeedbackTicket[];
  allIssues?: FeedbackTicket[];
  counts: Record<TicketFilter, number>;
  filter: TicketFilter;
  onFilter: (filter: TicketFilter) => void;
  category?: CategoryFilter;
  onCategory?: (category: CategoryFilter) => void;
  query?: string;
  onQuery?: (query: string) => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onNew?: () => void;
}> = ({ viewer, tickets, allIssues = [], counts, filter, onFilter, category = 'ALL', onCategory, query = '', onQuery, selectedId, onSelect, onNew }) => {
  const [catOpen, setCatOpen] = useState(false);
  const catRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!catOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!catRef.current?.contains(e.target as Node)) setCatOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCatOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [catOpen]);

  const activeCat = category !== 'ALL' ? CATEGORIES[category] : null;
  const countForCat = (c: CategoryFilter) =>
    c === 'ALL' ? allIssues.length : allIssues.filter((t) => t.category === c).length;

  const catOptions: { id: CategoryFilter; label: string; icon: string }[] = [
    { id: 'ALL', label: 'Tất cả dạng hỗ trợ', icon: 'filter_list' },
    ...SUPPORT_CATEGORIES.map((c) => ({ id: c, label: CATEGORIES[c].label, icon: CATEGORIES[c].icon })),
  ];

  return (
    <aside className="sup-list" aria-label="Danh sách phiếu hỗ trợ">
      {viewer === 'learner' ? (
        <button type="button" className="sup-new" onClick={onNew}>
          <Icon name="add" size={20} />
          Báo sự cố mới
        </button>
      ) : (
        <label className="jc-input sup-search">
          <Icon name="search" size={18} className="jc-input__icon" />
          <input
            className="jc-input__el"
            type="search"
            placeholder="Tìm mã phiếu hoặc tiêu đề"
            aria-label="Tìm theo mã phiếu hoặc tiêu đề"
            value={query}
            onChange={(e) => onQuery?.(e.target.value)}
          />
        </label>
      )}

      {onCategory && (
        <div ref={catRef} className={`sup-cat-filter ${catOpen ? 'is-open' : ''} ${category !== 'ALL' ? 'is-active' : ''}`}>
          <button
            type="button"
            className="sup-cat-trigger"
            aria-haspopup="listbox"
            aria-expanded={catOpen}
            aria-label="Lọc theo dạng hỗ trợ"
            onClick={() => setCatOpen((v) => !v)}
          >
            <Icon name={activeCat ? activeCat.icon : 'filter_list'} size={17} className="sup-cat-ic" />
            <span className="sup-cat-label">{activeCat ? activeCat.label : 'Tất cả dạng hỗ trợ'}</span>
            <span className="sup-cat-num">{countForCat(category)}</span>
            <Icon name="expand_more" size={18} className="sup-cat-chev" />
          </button>

          {catOpen && (
            <ul className="sup-cat-menu" role="listbox" aria-label="Chọn dạng hỗ trợ">
              {catOptions.map((opt) => {
                const selected = category === opt.id;
                const n = countForCat(opt.id);
                return (
                  <li key={opt.id} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`sup-cat-opt ${selected ? 'is-selected' : ''}`}
                      onClick={() => {
                        onCategory(opt.id);
                        setCatOpen(false);
                      }}
                    >
                      <span className="opt-ic" aria-hidden="true">
                        <Icon name={opt.icon} size={16} />
                      </span>
                      <span className="opt-tx">{opt.label}</span>
                      <span className="opt-n">{n}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <div className="sup-filters" role="radiogroup" aria-label="Lọc theo trạng thái">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} onClick={() => onFilter(f.id)}>
            {f.label} <span className="n">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {tickets.length === 0 ? (
        <div className="sup-none">
          <p>
            {query.trim()
              ? `Không có phiếu nào khớp với “${query.trim()}”.`
              : counts.ALL === 0 && category === 'ALL'
                ? 'Chưa có phiếu nào.'
                : 'Không có phiếu nào phù hợp bộ lọc.'}
          </p>
          {(counts.ALL > 0 || category !== 'ALL') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onFilter('ALL');
                onCategory?.('ALL');
                onQuery?.('');
              }}
            >
              Xem tất cả phiếu
            </Button>
          )}
        </div>
      ) : (
        <ul className="sup-rows">
          {tickets.map((t) => {
            const cat = CATEGORIES[t.category] ?? CATEGORIES.SYSTEM_BUG;
            const status = statusView(t, viewer === 'learner');
            const unseen = viewer === 'admin' && !t.adminSeenAt;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  className={`sup-row ${selectedId === t.id ? 'on' : ''} ${unseen ? 'unseen' : ''}`}
                  aria-current={selectedId === t.id}
                  aria-label={`${t.title}. ${cat.label}. ${status.label}. Cập nhật ${supportTime(t.updatedAt)}${unseen ? '. Chưa xem' : ''}`}
                  onClick={() => onSelect(t.id)}
                >
                  <span className="ic" title={cat.label} aria-hidden="true">
                    <Icon name={cat.icon} size={18} />
                  </span>
                  <span className="tx">
                    <span className="tt">{t.title}</span>
                    <span className="mt">
                      {viewer === 'admin' && <span className="code">{t.anonymousCode}</span>}
                      <TicketStatus ticket={t} inLearnerList={viewer === 'learner'} />
                      <span className="tm">{supportTime(t.updatedAt)}</span>
                    </span>
                  </span>
                  {unseen && <i className="dot" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
};
