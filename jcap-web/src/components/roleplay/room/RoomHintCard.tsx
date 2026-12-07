import React, { useMemo } from 'react';
import { Icon, JpText } from '../../jcap';
import { deriveJapaneseCloze, extractJapaneseKeywords, sanitizeDisplayJapanese, stripRubyToPlainJapanese } from '../../../utils/japaneseSanitizer';

export type HintTier = 1 | 2 | 3;

/** Mức trừ Tự chủ của từng cấp: [lần đầu trong phiên, các lần sau] — giữ đúng quy tắc hiện hành */
export const HINT_COST: Record<HintTier, [number, number]> = { 1: [0, 10], 2: [15, 30], 3: [40, 60] };

const costText = (tier: HintTier) => {
  const [first, later] = HINT_COST[tier];
  return `Lần đầu ${first === 0 ? '0đ' : `-${first}đ`}, sau đó -${later}đ`;
};

interface RoomHintCardProps {
  /** Ý cần diễn đạt (tiếng Việt) */
  goal: string;
  keywords: string[];
  clozeSentence?: string;
  sample: string;
  sampleMeaning?: string;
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

export const RoomHintCard: React.FC<RoomHintCardProps> = ({
  goal,
  keywords,
  clozeSentence,
  sample,
  sampleMeaning,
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
  const cleanSample = sanitizeDisplayJapanese(sample || '');
  const kws = useMemo(() => {
    const list = keywords.length > 0 ? keywords : extractJapaneseKeywords(cleanSample);
    return list.map((k) => stripRubyToPlainJapanese(k)).filter(Boolean).slice(0, 4);
  }, [keywords, cleanSample]);
  const cloze = useMemo(
    () => clozeSentence || (cleanSample ? deriveJapaneseCloze(cleanSample, kws[0]) : ''),
    [clozeSentence, cleanSample, kws],
  );

  const levels: Array<{ tier: HintTier; name: string; body: React.ReactNode; text: string }> = [
    {
      tier: 1,
      name: 'Từ khoá',
      text: kws.join(' '),
      body: (
        <span className="kw">
          {kws.map((k, i) => (
            <JpText key={i} text={k} size="sm" />
          ))}
        </span>
      ),
    },
    { tier: 2, name: 'Khung câu', text: cloze, body: <JpText text={cloze} size="sm" as="p" /> },
    {
      tier: 3,
      name: 'Câu mẫu',
      text: cleanSample,
      body: (
        <>
          <JpText text={stripRubyToPlainJapanese(cleanSample)} size="sm" as="p" />
          {sampleMeaning && <p className="vi">{sampleMeaning}</p>}
        </>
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
        <button type="button" className="so-icb sm" aria-label="Đóng gợi ý" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </p>
      {goal && (
        <p className="so-goal">
          <Icon name="flag" size={16} />
          <span>
            <b>Ý cần diễn đạt:</b> {goal}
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
                  <p className="nm">{lv.name}</p>
                  {open ? lv.body : <p className="cost">{costText(lv.tier)}</p>}
                </div>
                {open && lv.text && (
                  <span className="acts so-flw">
                    {lv.tier !== 2 && (
                      <button type="button" className="ht-tool" aria-label={`Nghe ${lv.name.toLowerCase()}`} onClick={() => onListen(lv.tier === 1 ? kws.join('、') : lv.text)}>
                        <Icon name="volume_up" size={18} />
                      </button>
                    )}
                    <button type="button" className="ht-tool solid" onClick={() => onUse(lv.text, lv.tier)}>
                      Dùng câu này
                    </button>
                    {flashTier === lv.tier && flash}
                  </span>
                )}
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
