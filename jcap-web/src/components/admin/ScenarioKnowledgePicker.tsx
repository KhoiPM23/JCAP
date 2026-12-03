import React, { useEffect, useMemo, useRef, useState } from 'react';
import { scenarioService } from '../../services/scenarioService';
import type { KnowledgeSearchItem } from '../../types/scenarioDetails';

export interface SelectedKnowledgeEntry {
  id?: number;
  repoId?: number;
  primaryText: string;
  reading?: string;
  meaning: string;
  exampleSentence?: string;
}

export function reorderKnowledgeList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length || fromIndex === toIndex) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function mergePickedVocabularies<T extends { vocabularyId?: number; word: string; reading?: string; meaning: string }>(
  existing: T[],
  picked: KnowledgeSearchItem[]
): T[] {
  const existingIds = new Set(
    existing.map((v) => v.vocabularyId).filter((id): id is number => Boolean(id && id > 0))
  );
  const existingWords = new Set(
    existing.map((v) => v.word.trim().toLowerCase()).filter(Boolean)
  );
  const additions: T[] = [];
  for (const item of picked) {
    const normWord = item.primaryText.trim().toLowerCase();
    if (!normWord) continue;
    if (item.id > 0 && existingIds.has(item.id)) continue;
    if (existingWords.has(normWord)) continue;
    if (item.id > 0) existingIds.add(item.id);
    existingWords.add(normWord);
    additions.push({
      vocabularyId: item.id > 0 && !item.isAiGenerated ? item.id : undefined,
      word: item.primaryText.trim(),
      reading: item.reading?.trim() || '',
      meaning: item.meaning.trim(),
    } as T);
  }
  return additions.length > 0 ? [...existing, ...additions] : existing;
}

export function mergePickedGrammars<T extends { grammarId?: number; pattern: string; meaning: string; exampleSentence?: string }>(
  existing: T[],
  picked: KnowledgeSearchItem[]
): T[] {
  const existingIds = new Set(
    existing.map((g) => g.grammarId).filter((id): id is number => Boolean(id && id > 0))
  );
  const existingPatterns = new Set(
    existing.map((g) => g.pattern.trim().toLowerCase()).filter(Boolean)
  );
  const additions: T[] = [];
  for (const item of picked) {
    const normPattern = item.primaryText.trim().toLowerCase();
    if (!normPattern) continue;
    if (item.id > 0 && existingIds.has(item.id)) continue;
    if (existingPatterns.has(normPattern)) continue;
    if (item.id > 0) existingIds.add(item.id);
    existingPatterns.add(normPattern);
    additions.push({
      grammarId: item.id > 0 && !item.isAiGenerated ? item.id : undefined,
      pattern: item.primaryText.trim(),
      meaning: item.meaning.trim(),
      exampleSentence: item.exampleSentence?.trim() || '',
    } as T);
  }
  return additions.length > 0 ? [...existing, ...additions] : existing;
}

interface ScenarioKnowledgePickerProps {
  type: 'vocab' | 'grammar';
  jlptLevel: 'N5' | 'N4' | 'N3';
  scenarioTitle: string;
  scenarioDescription: string;
  aiPersona?: string;
  missions?: string[];
  items: SelectedKnowledgeEntry[];
  onAddItems: (picked: KnowledgeSearchItem[]) => void;
  onRemoveItem: (index: number) => void;
  onReorderItem: (fromIndex: number, toIndex: number) => void;
}

const MIN_TARGET_COUNT = 1;
const MAX_TARGET_COUNT = 20;

export const ScenarioKnowledgePicker: React.FC<ScenarioKnowledgePickerProps> = ({
  type,
  jlptLevel,
  scenarioTitle,
  scenarioDescription,
  aiPersona = '',
  missions = [],
  items,
  onAddItems,
  onRemoveItem,
  onReorderItem,
}) => {
  const [query, setQuery] = useState('');
  const [searchAllLevels, setSearchAllLevels] = useState(false);
  const [targetCount, setTargetCount] = useState<number>(() =>
    Math.max(MIN_TARGET_COUNT, items.length)
  );
  const [hasCustomCount, setHasCustomCount] = useState(false);
  const [results, setResults] = useState<KnowledgeSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState<KnowledgeSearchItem[]>([]);
  const [suggestMeta, setSuggestMeta] = useState<{
    usedAi: boolean;
    fromRepositoryCount: number;
    fromAiExternalCount: number;
  } | null>(null);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [activeDragIdx, setActiveDragIdx] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      suggestAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setSearchAllLevels(false);
  }, [jlptLevel]);

  // Đồng bộ số lượng mục tiêu theo số mục hiện có:
  // - Nếu chưa tự chỉnh tay và có dữ liệu sẵn -> lấy đúng items.length (min 1)
  // - Nếu thêm thủ công vượt quá targetCount -> tự tăng targetCount để khớp tổng thực tế
  useEffect(() => {
    if (!hasCustomCount && items.length >= MIN_TARGET_COUNT) {
      setTargetCount(Math.min(MAX_TARGET_COUNT, items.length));
    } else if (items.length > targetCount) {
      setTargetCount(Math.min(MAX_TARGET_COUNT, items.length));
    }
  }, [items.length, hasCustomCount, targetCount]);

  // Số mục còn thiếu cần gợi ý thêm (VD: set 5, mới có 1 -> thiếu 4)
  const missingCount = Math.max(0, targetCount - items.length);

  const selectedRepoIds = useMemo(
    () => new Set(items.map((x) => x.repoId).filter((id): id is number => typeof id === 'number' && id > 0)),
    [items]
  );

  const selectedTexts = useMemo(
    () => new Set(items.map((x) => x.primaryText.trim().toLowerCase()).filter(Boolean)),
    [items]
  );

  const isItemAlreadySelected = (item: KnowledgeSearchItem) =>
    (item.id > 0 && selectedRepoIds.has(item.id)) ||
    selectedTexts.has(item.primaryText.trim().toLowerCase());

  // Close search dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced live search against central repository
  useEffect(() => {
    if (!isOpen && !query.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      const levelParam = searchAllLevels ? 'ALL' : jlptLevel;
      const res = await scenarioService.searchKnowledge(type, query, levelParam, 16);
      if (!active) return;
      if (res.success && res.data) {
        setResults(res.data);
      } else {
        setResults([]);
      }
      setIsSearching(false);
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [type, query, jlptLevel, searchAllLevels, isOpen]);

  const handleSmartSuggest = async () => {
    if (missingCount <= 0) {
      setSuggestError(`Đã đủ ${items.length}/${targetCount} mục. Hãy bấm nút "+" để tăng số lượng mục tiêu nếu muốn gợi ý thêm.`);
      return;
    }
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;

    setSuggestError(null);
    setIsSuggesting(true);
    const cleanMissions = missions.map((m) => m.trim()).filter(Boolean);
    const res = await scenarioService.suggestKnowledge(
      {
        scenarioTitle: scenarioTitle.trim() || `Hội thoại tiếng Nhật ${jlptLevel}`,
        scenarioDescription: scenarioDescription.trim(),
        aiPersona: aiPersona.trim() || undefined,
        missions: cleanMissions,
        jlptLevel,
        type,
        query: query.trim() || undefined,
        limit: missingCount,
        excludeIds: Array.from(selectedRepoIds),
        excludeTexts: Array.from(selectedTexts),
      },
      controller.signal
    );

    if (controller.signal.aborted) {
      return;
    }

    setIsSuggesting(false);
    suggestAbortRef.current = null;

    if (res.success && res.data) {
      const incoming = (res.data.items || []).slice(0, missingCount);
      setSuggestions(incoming);
      setSuggestMeta({
        usedAi: Boolean(res.data.usedAi),
        fromRepositoryCount: incoming.filter((i) => !i.isAiGenerated && i.id > 0).length,
        fromAiExternalCount: incoming.filter((i) => i.isAiGenerated || i.id <= 0).length,
      });
      if (incoming.length === 0) {
        setSuggestError('Không tìm thấy gợi ý mới phù hợp.');
      }
    } else if (!res.data?.cancelled) {
      setSuggestError(res.message || 'Không thể tải gợi ý thông minh.');
    }
  };

  const handleCancelSuggest = () => {
    if (suggestAbortRef.current) {
      suggestAbortRef.current.abort();
      suggestAbortRef.current = null;
    }
    setIsSuggesting(false);
    setSuggestions([]);
    setSuggestMeta(null);
    setSuggestError(null);
    setHasCustomCount(false);
    setTargetCount(items.length > 0 ? items.length : 3);
  };

  const canCancelSuggest =
    isSuggesting ||
    suggestions.length > 0 ||
    (items.length > 0 && targetCount > items.length) ||
    (items.length === 0 && hasCustomCount && targetCount !== 3);

  const handlePickItem = (item: KnowledgeSearchItem) => {
    if (isItemAlreadySelected(item)) return;
    onAddItems([item]);
    setSuggestions((prev) =>
      prev.filter((s) => !(s.id === item.id && s.primaryText === item.primaryText))
    );
  };

  const handlePickAllSuggestions = () => {
    const fresh = suggestions.filter((s) => !isItemAlreadySelected(s));
    if (fresh.length === 0) return;
    onAddItems(fresh);
    setSuggestions([]);
  };

  const handleIncrementCount = () => {
    setHasCustomCount(true);
    setSuggestError(null);
    setTargetCount((prev) => Math.min(MAX_TARGET_COUNT, Math.max(prev, items.length) + 1));
  };

  const isVocab = type === 'vocab';
  const titleText = isVocab ? 'Từ vựng trọng tâm' : 'Ngữ pháp trọng tâm';
  const isEmptyRequired = items.length === 0;
  const placeholderText = isVocab
    ? 'Tìm từ tiếng Nhật, cách đọc, hoặc nghĩa Việt (có/không dấu)...'
    : 'Tìm mẫu ngữ pháp (vd: ください, te mo ii, xin phep)...';

  return (
    <div
      ref={containerRef}
      className={`bg-paper-50 p-4 rounded-xl border space-y-3 transition-colors ${
        isEmptyRequired ? 'border-danger/40 ring-1 ring-danger/15' : 'border-line'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-ai" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            {isVocab ? (
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            )}
          </svg>
          <h3 className="text-xs font-bold text-sumi">
            {titleText} ({items.length})
          </h3>
          {isEmptyRequired ? (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-danger-soft text-danger border border-danger/30">
              Bắt buộc (≥ 1)
            </span>
          ) : (
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-ai-soft text-ai border border-ai/30"
              title="Ưu tiên chọn từ Kho học liệu; nếu Kho không đủ, AI sẽ tự động bổ sung kiến thức ngoài phù hợp"
            >
              Kho + AI
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleSmartSuggest}
          disabled={isSuggesting || missingCount <= 0}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
            missingCount <= 0
              ? 'bg-success-soft text-success border-success/30 cursor-default'
              : 'bg-ai-soft text-ai hover:bg-ai/20 border-ai/30 cursor-pointer disabled:opacity-50'
          }`}
          title={
            missingCount > 0
              ? `Gợi ý bổ sung ${missingCount} mục còn thiếu (hiện có ${items.length}/${targetCount})`
              : `Đã đủ ${items.length}/${targetCount} mục — bấm "+" để tăng số lượng mục tiêu nếu muốn gợi ý thêm`
          }
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          {isSuggesting
            ? 'Đang gợi ý...'
            : missingCount > 0
            ? `Gợi ý thông minh (${missingCount})`
            : `Đã đủ (${items.length}/${targetCount})`}
        </button>
      </div>

      {/* Search bar + Target count +1 & Cancel buttons */}
      <div className="space-y-2 relative">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-[130px]">
            <svg className="w-3.5 h-3.5 text-sumi-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
            </svg>
            <input
              type="text"
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              placeholder={placeholderText}
              className="w-full pl-8 pr-7 py-1.5 bg-paper-100 border border-line rounded-lg text-xs text-sumi placeholder:text-sumi-faint outline-none focus:bg-paper-50 focus:ring-1 focus:ring-ai focus:border-ai"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-sumi-faint hover:text-sumi-muted text-xs cursor-pointer"
                title="Xóa từ khóa tìm kiếm"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleIncrementCount}
            disabled={targetCount >= MAX_TARGET_COUNT}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-white bg-ai hover:bg-ai-hover transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            title="Thêm +1 vào số lượng gợi ý thông minh"
          >
            + Thêm
          </button>

          <button
            type="button"
            onClick={handleCancelSuggest}
            disabled={!canCancelSuggest}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-sumi-muted bg-paper-100 hover:bg-danger-soft hover:text-danger border border-line hover:border-danger/30 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            title={isSuggesting ? 'Hủy yêu cầu gợi ý thông minh đang chạy' : 'Hủy thao tác gợi ý thông minh'}
          >
            Hủy
          </button>
        </div>

        {/* Search Results Dropdown */}
        {isOpen && (
          <div className="border border-line rounded-xl bg-paper-50 shadow-lg max-h-60 overflow-y-auto divide-y divide-line z-30">
            <div className="px-3 py-1.5 bg-paper-100 flex items-center justify-between gap-2 text-[10px] text-sumi-muted">
              <span>
                {isSearching
                  ? 'Đang tìm trong Kho học liệu...'
                  : `Kết quả Kho (${results.length} · ${searchAllLevels ? 'Tất cả cấp độ' : jlptLevel})`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchAllLevels((v) => !v)}
                  className="font-semibold text-ai hover:underline cursor-pointer"
                >
                  {searchAllLevels ? `Lọc riêng ${jlptLevel}` : 'Mở rộng tất cả cấp'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="font-semibold text-sumi-muted hover:text-sumi cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>

            {!isSearching && results.length === 0 && (
              <div className="px-3 py-3 text-xs text-sumi-muted text-center">
                Không tìm thấy mục phù hợp trong Kho. Bạn có thể bấm &quot;Gợi ý thông minh&quot; để AI tự tìm bổ sung.
              </div>
            )}

            {results.map((item) => {
              const alreadyAdded = isItemAlreadySelected(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => handlePickItem(item)}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
                    alreadyAdded
                      ? 'bg-success-soft/50 opacity-65 cursor-default'
                      : 'hover:bg-ai-soft/60 cursor-pointer'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-sumi">{item.primaryText}</span>
                      {item.reading && (
                        <span className="text-[11px] text-sumi-muted">({item.reading})</span>
                      )}
                      {item.jlptLevel && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-paper-100 text-sumi">
                          {item.jlptLevel}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-sumi-muted line-clamp-1">{item.meaning}</p>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md flex-shrink-0 ${
                      alreadyAdded
                        ? 'bg-success-soft text-success'
                        : 'bg-ai-soft text-ai'
                    }`}
                  >
                    {alreadyAdded ? 'Đã chọn' : '+ Chọn'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* AI Suggestions Strip */}
      {suggestError && (
        <div className="text-[11px] text-warning bg-warning-soft border border-warning/30 px-2.5 py-1.5 rounded-lg">
          {suggestError}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="rounded-xl bg-ai-soft/60 border border-ai/30 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-sumi">
              {suggestMeta && suggestMeta.fromAiExternalCount > 0
                ? `Gợi ý (${suggestMeta.fromRepositoryCount} từ Kho + ${suggestMeta.fromAiExternalCount} AI bổ sung)`
                : `Gợi ý từ Kho ${suggestMeta?.usedAi ? '(AI lọc theo ngữ cảnh)' : '(Khớp ngữ cảnh)'}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePickAllSuggestions}
                className="text-[11px] font-bold text-ai hover:underline cursor-pointer"
              >
                + Thêm tất cả
              </button>
              <button
                type="button"
                onClick={() => setSuggestions([])}
                className="text-[11px] text-sumi-muted hover:text-sumi cursor-pointer"
              >
                Ẩn
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((sug, idx) => {
              const disabled = isItemAlreadySelected(sug);
              const isAiExternal = Boolean(sug.isAiGenerated) || sug.id <= 0;
              return (
                <button
                  key={`${sug.id}-${sug.primaryText}-${idx}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => handlePickItem(sug)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-left text-[11px] transition ${
                    disabled
                      ? 'bg-paper-100 text-sumi-faint border-line cursor-default'
                      : isAiExternal
                      ? 'bg-purple-50/80 dark:bg-purple-500/10 text-sumi border-purple-200 dark:border-purple-500/30 hover:border-purple-400 hover:bg-purple-50 cursor-pointer'
                      : 'bg-success-soft/40 text-sumi border-success/40 hover:border-success hover:bg-success-soft cursor-pointer'
                  }`}
                  title={sug.meaning}
                >
                  {isAiExternal ? (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300">
                      AI
                    </span>
                  ) : (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-success-soft text-success border border-success/30">
                      Kho
                    </span>
                  )}
                  <span className="font-bold">{sug.primaryText}</span>
                  <span className="text-sumi-muted max-w-[140px] truncate">{sug.meaning}</span>
                  <span className={`${isAiExternal ? 'text-purple-600 dark:text-purple-300' : 'text-success'} font-bold`}>+</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Items List (Kho + AI, drag-reorderable) */}
      <div className="space-y-1.5 max-h-72 overflow-y-auto overflow-x-hidden pr-1">
        {items.length === 0 ? (
          <div className="text-[11px] font-semibold text-danger bg-danger-soft/70 py-2.5 px-3 text-center border border-dashed border-danger/40 rounded-lg">
            ⚠️ Cần điền ít nhất 1 {isVocab ? 'từ vựng trọng tâm' : 'mẫu ngữ pháp trọng tâm'}. Hãy tìm trong Kho hoặc bấm &quot;Gợi ý thông minh ({missingCount})&quot; ở trên.
          </div>
        ) : (
          items.map((entry, idx) => (
            <div
              key={`${entry.repoId ?? 'ai'}-${entry.primaryText}-${idx}`}
              draggable={activeDragIdx === idx}
              onDragStart={() => setDragIdx(idx)}
              onDragEnd={() => {
                setDragIdx(null);
                setActiveDragIdx(null);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null && dragIdx !== idx) {
                  onReorderItem(dragIdx, idx);
                }
                setDragIdx(null);
                setActiveDragIdx(null);
              }}
              className={`flex items-start gap-2 bg-paper-100 px-2.5 py-2 rounded-xl border transition-all ${
                dragIdx === idx ? 'opacity-40 border-dashed border-ai' : 'border-line hover:border-line-strong'
              }`}
            >
              <span
                onMouseDown={() => setActiveDragIdx(idx)}
                onMouseUp={() => setActiveDragIdx(null)}
                className="text-sumi-faint hover:text-sumi-muted cursor-grab active:cursor-grabbing text-xs select-none pt-0.5 flex-shrink-0"
                title="Kéo để sắp xếp lại"
              >
                ⋮⋮
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-sumi">{entry.primaryText}</span>
                  {entry.reading && (
                    <span className="text-[11px] text-sumi-muted">({entry.reading})</span>
                  )}
                  {entry.repoId ? (
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-success-soft text-success border border-success/30">
                      Kho #{entry.repoId}
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 border border-purple-200/70">
                      ✨ AI bổ sung
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-sumi-muted mt-0.5 leading-snug">{entry.meaning}</p>
                {entry.exampleSentence && (
                  <p className="text-[10px] text-sumi-faint mt-0.5 italic line-clamp-1">{entry.exampleSentence}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemoveItem(idx)}
                className="w-5 h-5 flex items-center justify-center text-sumi-faint hover:text-red-500 hover:bg-red-50 rounded text-xs transition flex-shrink-0 cursor-pointer"
                title="Xóa khỏi kịch bản"
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
