import React from 'react';
import {
  type NotificationStyleType,
  STYLE_TYPE_META,
} from '../../services/mockNotificationStore';

/**
 * Chuyển đổi văn bản có chứa URL (http/https) thành đoạn văn có link bấm được
 */
function renderFormattedContent(text: string) {
  if (!text) return <span className="text-slate-400 italic">Chưa có nội dung thông báo...</span>;

  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const lines = text.split('\n');

  return lines.map((line, lineIdx) => {
    const parts = line.split(urlRegex);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, partIdx) => {
          if (part.match(urlRegex)) {
            return (
              <a
                key={partIdx}
                href={part}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C83E2B] font-semibold underline break-all hover:opacity-80 transition-opacity"
              >
                {part}
              </a>
            );
          }
          return <React.Fragment key={partIdx}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function formatPreviewDateTime(isoString?: string): string {
  if (!isoString || !isoString.trim()) return 'Ngay lập tức (Không giới hạn)';
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return isoString;
  }
}

export interface AnnouncementPopupCardProps {
  title: string;
  content: string;
  styleType: NotificationStyleType;
  placementLabel?: string;
  startAt?: string;
  endAt?: string;
  currentIndex?: number;
  totalCount?: number;
  onClose: () => void;
  onHide6Hours?: () => void;
  onHide24Hours?: () => void;
  isInlinePreview?: boolean;
}

/**
 * Giao diện thẻ xem trước Popup thông báo — đồng bộ 1:1 với modal thông báo thực tế bên Learner
 */
export const AnnouncementPopupCard: React.FC<AnnouncementPopupCardProps> = ({
  title,
  content,
  styleType,
  placementLabel,
  startAt,
  endAt,
  onClose,
  isInlinePreview = false,
}) => {
  const meta = STYLE_TYPE_META[styleType] || STYLE_TYPE_META.ANNOUNCEMENT;

  return (
    <div
      className={`w-full max-w-[440px] p-5 rounded-[18px] bg-[#FAF8F4] text-[#1A1D24] border border-[#E6E0D4] select-none font-sans ${
        isInlinePreview
          ? 'mx-auto shadow-lg'
          : 'shadow-[0_24px_60px_rgba(0,0,0,0.25)] animate-in fade-in zoom-in-95 duration-200'
      }`}
    >
      {/* Top Row: Tag + Placement + Close */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide"
            style={{
              color: meta.accentColor,
              backgroundColor: `color-mix(in srgb, ${meta.accentColor} 14%, transparent)`,
            }}
          >
            {meta.label}
          </span>
          {placementLabel && (
            <span className="text-[11px] text-[#646B78] font-medium truncate max-w-[210px]">
              {placementLabel}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Đóng"
          aria-label="Đóng"
          className="w-8 h-8 rounded-lg text-[#646B78] hover:bg-[#F2EFE8] hover:text-[#1A1D24] flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Title */}
      <h3 className="text-[18px] leading-[26px] font-bold text-[#1A1D24] mt-2.5 mb-3">
        {title?.trim() || meta.defaultTitle}
      </h3>

      {/* Content */}
      <div className="text-[14px] leading-[22px] text-[#1A1D24] whitespace-pre-line max-h-[240px] overflow-y-auto break-words">
        {renderFormattedContent(content)}
      </div>

      {/* Time box */}
      <div className="my-4 px-3 py-2.5 rounded-xl bg-[#F2EFE8] flex flex-col gap-1.5 text-[12.5px]">
        <div className="flex justify-between gap-2">
          <span className="text-[#646B78]">Bắt đầu</span>
          <strong className="text-[#1A1D24] font-semibold">{formatPreviewDateTime(startAt)}</strong>
        </div>
        {endAt && endAt.trim() !== '' && (
          <div className="flex justify-between gap-2">
            <span className="text-[#646B78]">Kết thúc</span>
            <strong className="text-[#1A1D24] font-semibold">{formatPreviewDateTime(endAt)}</strong>
          </div>
        )}
      </div>

      {/* Action button */}
      <button
        type="button"
        onClick={onClose}
        className="w-full h-[42px] rounded-xl bg-[#1A1D24] hover:opacity-90 text-[#FAF8F4] font-bold text-[14px] transition-opacity cursor-pointer"
      >
        Đã hiểu
      </button>
    </div>
  );
};
