import React, { useMemo, useState } from 'react';
import { Icon, JpText } from '../../jcap';
import {
  alignFuriganaWithOriginal,
  extractJapaneseKeywords,
  generateClientFuriganaHtml,
  sanitizeDisplayJapanese,
  stripRubyToPlainJapanese,
} from '../../../utils/japaneseSanitizer';

export type HintTier = 1 | 2 | 3;

/** Mức trừ Tự chủ của từng cấp: [lần đầu trong phiên, các lần sau] — giữ đúng quy tắc hiện hành */
export const HINT_COST: Record<HintTier, [number, number]> = { 1: [0, 10], 2: [15, 30], 3: [40, 60] };

const costText = (tier: HintTier) => {
  const [first, later] = HINT_COST[tier];
  return `Lần đầu ${first === 0 ? '0đ' : `-${first}đ`}, sau đó -${later}đ`;
};

/**
 * Chữ Nhật có furigana. Tắt Furi chỉ ẩn phần chữ nhỏ (rt) nhưng vẫn giữ chỗ,
 * để thẻ gợi ý không co giãn khi bật/tắt.
 */
const Jp: React.FC<{ text: string; html?: string; furi: boolean; size?: 'sm' | 'md'; block?: boolean }> = ({ text, html, furi, size = 'sm', block }) => {
  const plain = stripRubyToPlainJapanese(text);
  const ruby = alignFuriganaWithOriginal(html || generateClientFuriganaHtml(plain), plain);
  const Tag = block ? 'p' : 'span';
  return ruby && ruby.includes('<ruby>') ? (
    <Tag lang="ja" className={`jc-jp jc-jp--${size}${furi ? '' : ' furi-off'}`} dangerouslySetInnerHTML={{ __html: ruby }} />
  ) : (
    <JpText text={plain} size={size} as={Tag} />
  );
};

interface RoomHintCardProps {
  /** Nhiệm vụ đang làm (để học viên biết gợi ý phục vụ việc gì) */
  mission: string;
  /** Cấp 1 · Ý nói: câu tiếng Việt cần diễn đạt */
  meaning?: string;
  /** Cấp 2 · Từ then chốt (rỗng thì tự tách từ câu mẫu) */
  keywords: string[];
  /** Cấp 3 · Trọn câu: câu mẫu chuẩn Tokyo */
  sample: string;
  /** Furigana của câu mẫu do máy chủ trả (nếu có) */
  furiganaHtml?: string;
  /** Cấp cao nhất đã mở trong lượt này */
  openedTier: number;
  autonomyNow: number;
  loading: boolean;
  onReveal: (tier: HintTier) => void;
  onUse: (text: string, tier: HintTier) => void;
  onListen: (text: string) => void;
  onClose: () => void;
  /** Chip trừ điểm vừa phát sinh, hiện tại hàng của cấp vừa mở */
  flash?: React.ReactNode;
  flashTier?: number;
}

/**
 * Gợi ý 3 cấp theo logic của GraduatedHintCard:
 * Cấp 1 Ý nói (câu tiếng Việt) → Cấp 2 Từ then chốt (tối đa 3 từ, bấm để chèn) → Cấp 3 Trọn câu (câu mẫu Tokyo).
 */
export const RoomHintCard: React.FC<RoomHintCardProps> = ({
  mission,
  meaning,
  keywords,
  sample,
  furiganaHtml,
  openedTier,
  autonomyNow,
  loading,
  onReveal,
  onUse,
  onListen,
  onClose,
  flash,
  flashTier,
}) => {
  const [furi, setFuri] = useState(true);
  const cleanSample = sanitizeDisplayJapanese(sample || '');
  const kws = useMemo(() => {
    const list = keywords.length > 0 ? keywords : extractJapaneseKeywords(cleanSample);
    return list.map((k) => stripRubyToPlainJapanese(k)).filter(Boolean).slice(0, 3);
  }, [keywords, cleanSample]);
  const viText = meaning || mission || 'Diễn đạt ý theo bối cảnh';

  const flashAt = (tier: HintTier) => (flashTier === tier ? flash : null);

  const levels: Array<{ tier: HintTier; name: string; body: React.ReactNode; acts: React.ReactNode }> = [
    {
      tier: 1,
      name: 'Ý nói',
      body: <p className="vi-say">“{viText}”</p>,
      acts: flashAt(1),
    },
    {
      tier: 2,
      name: 'Từ then chốt',
      body: (
        <span className="kw">
          {kws.map((k, i) => (
            <span key={i} className="kwc">
              <button type="button" className="kwb" title="Chèn từ này vào ô nhập" onClick={() => onUse(k, 2)}>
                <Jp text={k} furi={furi} />
                <Icon name="add" size={14} />
              </button>
              <button type="button" className="kwl" aria-label={`Nghe ${k}`} onClick={() => onListen(k)}>
                <Icon name="volume_up" size={16} />
              </button>
            </span>
          ))}
        </span>
      ),
      acts: (
        <>
          {kws.length > 0 && (
            <button type="button" className="ht-tool" onClick={() => onListen(kws.join('、 '))}>
              <Icon name="volume_up" size={18} />
              Nghe từ khoá
            </button>
          )}
          {flashAt(2)}
        </>
      ),
    },
    {
      tier: 3,
      name: 'Trọn câu',
      body: <Jp text={cleanSample} html={furiganaHtml} furi={furi} block />,
      acts: cleanSample ? (
        <>
          <button type="button" className="ht-tool" aria-label="Nghe trọn câu" onClick={() => onListen(stripRubyToPlainJapanese(cleanSample))}>
            <Icon name="volume_up" size={18} />
          </button>
          <button type="button" className="ht-tool solid" onClick={() => onUse(cleanSample, 3)}>
            Dùng trọn câu
          </button>
          {flashAt(3)}
        </>
      ) : (
        flashAt(3)
      ),
    },
  ];

  return (
    <div className="ht-hint" role="region" aria-label="Gợi ý hội thoại">
      <p className="hd">
        <b>Gợi ý</b>
        <span>
          Điểm Tự chủ hiện tại: <b className="tn">{autonomyNow}</b>/100
        </span>
        {openedTier >= 2 && (
          <button
            type="button"
            className="ht-tool ht-furi"
            lang="ja"
            aria-pressed={furi}
            aria-label={furi ? 'Ẩn furigana' : 'Hiện furigana'}
            title={furi ? 'Ẩn furigana' : 'Hiện furigana'}
            onClick={() => setFuri((v) => !v)}
          >
            ふ
          </button>
        )}
        <button type="button" className="so-icb sm" aria-label="Đóng gợi ý" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </p>
      {mission && (
        <p className="so-goal">
          <Icon name="flag" size={16} />
          <span>
            <b>Nhiệm vụ:</b> {mission}
          </span>
        </p>
      )}
      {loading ? (
        <div className="so-hint-sk" role="status" aria-label="Đang tải gợi ý">
          <span />
          <span />
        </div>
      ) : (
        <ol>
          {levels.map((lv) => {
            const open = openedTier >= lv.tier;
            const next = openedTier + 1 === lv.tier;
            return (
              <li key={lv.tier} className={`ht-hl${open ? ' open' : next ? ' next' : ' locked'}`}>
                <span className="n tn">{lv.tier}</span>
                <div className="b">
                  <p className="nm">
                    Cấp {lv.tier} · {lv.name}
                  </p>
                  {open ? lv.body : <p className="cost">{costText(lv.tier)}</p>}
                </div>
                {open && <span className="acts so-flw">{lv.acts}</span>}
                {next && (
                  <button type="button" className="ht-tool reveal" onClick={() => onReveal(lv.tier)}>
                    Mở · {costText(lv.tier)}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
