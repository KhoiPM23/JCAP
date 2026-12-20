import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../components/jcap';
import { roleplayResultService } from '../../../services/roleplayResultService';
import { OMIKUJI_VI, type OmikujiStage } from './detailLogic';

/**
 * Hộp quẻ Omikuji (HANDOFF 9m "Phần thưởng"): hộp gỗ lục giác SVG, vùng cố định 280×196 + dòng chữ 36px.
 * Trạng thái: chưa rút (lắc mời bấm) → đang xóc → ra quẻ (que trồi ra, lá quẻ bay ra) → tự nhận Credit (`saved`)
 * → đã nhận; lỗi thì có Thử lại. Số Credit do server tính, giao diện không tự tính.
 */
export interface OmikujiBoxProps {
  resultId: number;
  rank?: string;
  credits?: number;
  claimedAt?: string | null;
  claimAction?: string | null;
  onClaimed: (credits: number, balance: number, alreadyClaimed: boolean) => void;
  onStageChange?: (stage: OmikujiStage) => void;
}

const reduced = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

const DOTS = Array.from({ length: 10 }, (_, k) => {
  const a = (k * Math.PI * 2) / 10 - Math.PI / 2;
  const r = 70 + (k % 2) * 26;
  return { '--dx': `${Math.round(Math.cos(a) * r)}px`, '--dy': `${Math.round(Math.sin(a) * r)}px`, background: k % 2 ? 'var(--kq-spark-2)' : 'var(--kq-spark-1)' } as React.CSSProperties;
});

export const OmikujiBox: React.FC<OmikujiBoxProps> = ({ resultId, rank, credits, claimedAt, claimAction, onClaimed, onStageChange }) => {
  const [stage, setStage] = useState<OmikujiStage>(claimedAt ? 'claimed' : 'unclaimed');
  const [action, setAction] = useState<string | null>(claimAction ?? null);
  const [drawnRank, setDrawnRank] = useState<string | undefined>(rank);
  const [justDrawn, setJustDrawn] = useState(false);
  const timers = useRef<number[]>([]);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ids = { woodF: `${uid}woodF`, woodV: `${uid}woodV`, hole: `${uid}hole`, blur: `${uid}blur` };

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => {
    onStageChange?.(stage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, reduced() ? 0 : ms));
  };

  const claim = async () => {
    setStage('claiming');
    const res = await roleplayResultService.claimOmikuji(resultId, 'saved');
    if (!res.success || !res.data) {
      setStage('error');
      return;
    }
    setAction(res.data.action);
    if (res.data.rank) setDrawnRank(res.data.rank);
    setStage('claimed');
    onClaimed(res.data.credits, res.data.creditBalance, res.data.alreadyClaimed);
  };

  const draw = () => {
    if (stage !== 'unclaimed') return;
    setJustDrawn(true);
    setStage('shaking');
    later(() => {
      setStage('revealed');
      later(() => void claim(), 900);
    }, 1400);
  };

  const effectiveRank = drawnRank ?? rank;
  const vi = (effectiveRank && OMIKUJI_VI[effectiveRank]) || '';
  const showSlip = stage !== 'unclaimed' && stage !== 'shaking';
  const live = stage === 'shaking' ? 'Đang xóc quẻ' : stage === 'claiming' ? 'Đang cộng Credit' : '';

  return (
    <div className="kb-omk" role="group" aria-labelledby={`${uid}om`}>
      <h3 className="kb-vh" id={`${uid}om`}>
        Quẻ Omikuji
      </h3>
      <div className={`kb-stage is-${stage}`}>
        <button
          type="button"
          className="kb-box"
          aria-label={stage === 'unclaimed' ? `Lắc hộp để rút quẻ Omikuji, thưởng 3 đến 15 Credit` : 'Hộp quẻ Omikuji'}
          disabled={stage !== 'unclaimed'}
          onClick={draw}
        >
          <svg viewBox="0 0 120 176" width="120" height="176" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id={ids.woodF} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" className="gs-a" />
                <stop offset=".45" className="gs-b" />
                <stop offset="1" className="gs-c" />
              </linearGradient>
              <linearGradient id={ids.woodV} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" className="gv-a" />
                <stop offset="1" className="gv-b" />
              </linearGradient>
              <clipPath id={ids.hole} clipPathUnits="userSpaceOnUse">
                <rect x="0" y="-80" width="120" height="111.6" />
                <ellipse cx="60" cy="31.6" rx="7.5" ry="3.4" />
              </clipPath>
              <filter id={ids.blur} x="-30%" y="-200%" width="160%" height="500%">
                <feGaussianBlur stdDeviation="3" />
              </filter>
            </defs>
            <ellipse className="sh" cx="60" cy="164" rx="44" ry="6" filter={`url(#${ids.blur})`} />
            <g className="bx">
              <path className="wd" d="M18 33 Q18 31 20 31.4 L40 39 L40 152 L20 145 Q18 144.4 18 142.5 Z" />
              <path className="shd-l" d="M18 33 Q18 31 20 31.4 L40 39 L40 152 L20 145 Q18 144.4 18 142.5 Z" />
              <path className="wd" d="M102 33 Q102 31 100 31.4 L80 39 L80 152 L100 145 Q102 144.4 102 142.5 Z" />
              <path className="shd-r" d="M102 33 Q102 31 100 31.4 L80 39 L80 152 L100 145 Q102 144.4 102 142.5 Z" />
              <rect className="wd" x="40" y="39" width="40" height="113" />
              <rect x="40" y="39" width="40" height="113" fill={`url(#${ids.woodF})`} />
              <path className="grain" d="M44 46 C46 70 43 96 45 120 S44 140 45 150" />
              <path className="grain" d="M76 44 C74 66 77 92 75 118 S76 138 75 150" />
              <path className="grain lt" d="M25 40 C27 70 24 100 26 140" />
              <path className="grain lt" d="M95 40 C93 72 96 104 94 140" />
              <path className="edge" d="M40 39.5 L40 151.5" />
              <path className="edge" d="M80 39.5 L80 151.5" />
              <path className="base" d="M15 143 L40 152 L80 152 L105 143 L105 149 Q105 150.5 103.5 151 L80 159.5 L40 159.5 L16.5 151 Q15 150.5 15 149 Z" />
              <path
                className="top"
                fill={`url(#${ids.woodV})`}
                d="M17 32.2 Q16.6 31 18 30.4 L39 23.6 Q40 23.2 41 23.2 L79 23.2 Q80 23.2 81 23.6 L102 30.4 Q103.4 31 103 32.2 L81 39.6 Q80 40 79 40 L41 40 Q40 40 39 39.6 Z"
              />
              <path className="top-hl" d="M22 31.4 L40.5 25.4 L79.5 25.4 L98 31.4" />
              <ellipse className="hole" cx="60" cy="31.6" rx="7.5" ry="3.4" />
              <ellipse className="hole-in" cx="60" cy="32.2" rx="5.6" ry="2.2" />
              <g clipPath={`url(#${ids.hole})`}>
                <g className="stk">
                  <rect className="wood" x="56.5" y="18" width="7" height="64" rx="3.5" />
                  <path className="wood-ln" d="M60 24 L60 80" />
                  <rect className="tip" x="56.5" y="18" width="7" height="11" rx="3.5" />
                </g>
              </g>
              <path className="cord" d="M18.5 44 L40 51.5 L80 51.5 L101.5 44" />
              <rect className="lbl" x="47.5" y="62" width="25" height="76" rx="3" />
              <text className="lbt" x="60" y="68" writingMode="tb" lang="ja">
                おみくじ
              </text>
              <circle className="seal" cx="60" cy="131.5" r="3.4" />
            </g>
          </svg>
        </button>
        {showSlip && effectiveRank && (
          <div className="kb-slip" aria-hidden="true">
            <span className="hd" lang="ja">
              御神籤
            </span>
            <b lang="ja">{effectiveRank}</b>
            <span className="vi">{vi}</span>
            {stage === 'claimed' && action === 'tied' && <span className="knot" />}
          </div>
        )}
        {showSlip && justDrawn && (
          <div className="kb-sparks" aria-hidden="true">
            {DOTS.map((style, i) => (
              <i key={i} style={style} />
            ))}
          </div>
        )}
      </div>
      <p className="kb-vh" aria-live="polite">
        {live}
      </p>
      <div className="kb-cap">
        {stage === 'error' ? (
          <p className="kb-err" role="alert">
            <span>Chưa cộng được Credit.</span>
            <Button variant="ghost" size="sm" icon="refresh" onClick={() => void claim()}>
              Thử lại
            </Button>
          </p>
        ) : (
          <p className={`ti${showSlip ? '' : ' is-empty'}`}>
            {showSlip ? `Quẻ ${vi}` : 'Rút quẻ'}
          </p>
        )}
      </div>
    </div>
  );
};
