import React from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, Icon, JpText } from '../../jcap';
import type { RoleplayMessageDto } from '../../../types/roleplay';
import type { ScenarioGrammar, ScenarioVocabulary } from '../../../types/scenarioDetails';
import { cleanPedagogicMeaning, sanitizeDisplayJapanese, stripRubyToPlainJapanese } from '../../../utils/japaneseSanitizer';
import { getFeedbackStatus } from '../../../utils/roleplayPracticeHelpers';

export type NotesTab = 'notes' | 'eval' | 'vocab' | 'gram';

export const NOTES_TABS: Array<{ id: NotesTab; label: string; icon: string; title: string }> = [
  { id: 'notes', label: 'Ghi chép', icon: 'edit_note', title: 'Ghi chép của buổi' },
  { id: 'eval', label: 'Đánh giá', icon: 'analytics', title: 'Đánh giá lượt nói' },
  { id: 'vocab', label: 'Từ vựng', icon: 'translate', title: 'Từ vựng trọng tâm' },
  { id: 'gram', label: 'Ngữ pháp', icon: 'menu_book', title: 'Ngữ pháp trọng tâm' },
];

export type MissionStatus = 'done' | 'current' | 'todo';

export interface MissionItem {
  key: string;
  label: string;
  desc?: string;
  status: MissionStatus;
  just: boolean;
}

/** Trạng thái đánh giá của một câu: good | warn | bad */
export type Verdict = 'good' | 'warn' | 'bad';

export const verdictOf = (msg: RoleplayMessageDto): Verdict => {
  const s = getFeedbackStatus(msg.linguisticFeedback);
  if (s === 'warning') return 'warn';
  if (s === 'error') return 'bad';
  return 'good';
};

/** Có câu diễn đạt tự nhiên hơn khác hẳn câu của học viên */
export const naturalAlternativeOf = (msg: RoleplayMessageDto): string | null => {
  const alt = msg.linguisticFeedback?.naturalAlternative;
  if (!alt) return null;
  const strip = (t: string) => t.replace(/[\s。、！？.!?]/g, '');
  if (strip(alt) === strip(msg.japaneseText || '')) return null;
  return alt.replace(/ごちそうさました/g, 'ごちそうさまでした');
};

const rhythmLabel = (moraRate: number) => (moraRate < 3.8 ? 'Chậm' : moraRate <= 7.0 ? 'Vừa phải' : 'Nhanh');

interface EvalProps {
  userMessages: RoleplayMessageDto[];
  selected: RoleplayMessageDto | null;
  onSelect: (id: number) => void;
  getUserAudioUrl: (msg: RoleplayMessageDto) => string | null;
  playingUserAudioId: number | null;
  onPlayUserAudio: (id: number, url: string) => void;
  isSamplePlaying: (text: string) => boolean;
  onPlaySample: (text: string) => void;
  isNaturalPlaying: boolean;
  onPlayNatural: (text: string) => void;
  onCopyNatural: (text: string) => void;
}

const EvalTab: React.FC<EvalProps> = ({
  userMessages,
  selected,
  onSelect,
  getUserAudioUrl,
  playingUserAudioId,
  onPlayUserAudio,
  isSamplePlaying,
  onPlaySample,
  isNaturalPlaying,
  onPlayNatural,
  onCopyNatural,
}) => {
  if (!selected || userMessages.length === 0) {
    return (
      <EmptyState icon="forum" title="Chưa có lượt nói">
        Nói hoặc gõ câu đầu tiên ở trang Hội thoại. Bấm vào một câu bất kỳ của bạn để xem đánh giá chi tiết.
      </EmptyState>
    );
  }
  const pos = Math.max(0, userMessages.findIndex((m) => m.id === selected.id));
  const fb = selected.linguisticFeedback;
  const sd = fb?.speechDelivery;
  const isTyped = Boolean(sd?.isTextInput);
  const verdict = verdictOf(selected);
  const vk: Record<Verdict, [string, string]> = { good: ['Tự nhiên', 'check_circle'], warn: ['Lưu ý', 'info'], bad: ['Cần sửa', 'error'] };
  const natural = naturalAlternativeOf(selected);
  const plainText = sanitizeDisplayJapanese(selected.japaneseText || '');
  const userAudio = getUserAudioUrl(selected);
  const clarity =
    sd?.pronunciationClarityScore != null
      ? Math.round(sd.pronunciationClarityScore)
      : typeof sd?.speechConfidence === 'number'
        ? Math.round(sd.speechConfidence * 100)
        : null;
  const pron = sd?.pronunciationIssues?.filter(Boolean) ?? [];
  const samplePlaying = isSamplePlaying(selected.japaneseText);
  const userPlaying = playingUserAudioId === selected.id;

  return (
    <div className="so-eval">
      <div className="so-tnav">
        <button type="button" className="so-icb" aria-label="Câu trước" disabled={pos <= 0} onClick={() => onSelect(userMessages[pos - 1].id)}>
          <Icon name="chevron_left" size={20} />
        </button>
        <span className="tn">
          Câu {pos + 1} / {userMessages.length} của bạn
        </span>
        <button
          type="button"
          className="so-icb"
          aria-label="Câu sau"
          disabled={pos >= userMessages.length - 1}
          onClick={() => onSelect(userMessages[pos + 1].id)}
        >
          <Icon name="chevron_right" size={20} />
        </button>
      </div>
      <div className="ht-eval">
        <div className="ht-es">
          <p className="lb">
            Câu của bạn
            <span className="so-srcchip">
              <Icon name={isTyped ? 'keyboard' : 'mic'} size={16} />
              {isTyped ? 'Nhập bàn phím' : 'Nói qua micro'}
            </span>
          </p>
          <JpText text={plainText} size="md" as="p" />
          {selected.vietnameseMeaning && selected.vietnameseMeaning.trim() !== plainText.trim() && <p className="vi">{selected.vietnameseMeaning}</p>}
        </div>

        {fb ? (
          <p className="ht-verd">
            <span className={`ht-v ${verdict}`}>
              <Icon name={vk[verdict][1]} size={18} />
              {vk[verdict][0]}
            </span>
            {fb.summary && <span className="tx">{fb.summary}</span>}
          </p>
        ) : (
          <p className="ht-auto">Câu này đang được chấm.</p>
        )}

        {natural ? (
          <div className="ht-nat">
            <p className="lb">Cách diễn đạt tự nhiên hơn</p>
            <JpText text={stripRubyToPlainJapanese(natural)} size="md" as="p" />
            <div className="acts">
              <button type="button" className={`ht-tool${isNaturalPlaying ? ' on' : ''}`} onClick={() => onPlayNatural(natural)}>
                <Icon name="volume_up" size={18} />
                {isNaturalPlaying ? 'Đang đọc…' : 'Nghe câu mẫu'}
              </button>
              <button type="button" className="ht-tool" onClick={() => onCopyNatural(natural)}>
                <Icon name="content_copy" size={18} />
                Chép câu mẫu
              </button>
            </div>
          </div>
        ) : fb && verdict === 'good' ? (
          <p className="so-native">
            <Icon name="verified" size={20} />
            Câu nói của bạn đã tự nhiên như người bản xứ.
          </p>
        ) : null}

        <div className="ht-ab">
          <p className="lb">So sánh phát âm</p>
          {isTyped && (
            <p className="so-keynote">
              <Icon name="keyboard" size={18} />
              Lượt này nhập phím (không ghi âm). Hãy dùng nút Nói để nghe lại và so sánh phát âm.
            </p>
          )}
          {!isTyped && userAudio && (
            <button type="button" className={`so-pl${userPlaying ? ' on' : ''}`} aria-pressed={userPlaying} onClick={() => onPlayUserAudio(selected.id, userAudio)}>
              <span className="pi">
                <Icon name={userPlaying ? 'stop' : 'play_arrow'} size={18} />
              </span>
              <span>Giọng bạn</span>
              <span className="wave" aria-hidden="true" />
            </button>
          )}
          <button type="button" className={`so-pl${samplePlaying ? ' on' : ''}`} aria-pressed={samplePlaying} onClick={() => onPlaySample(selected.japaneseText)}>
            <span className="pi">
              <Icon name={samplePlaying ? 'stop' : 'play_arrow'} size={18} />
            </span>
            <span>Mẫu Tokyo</span>
            <span className="wave" aria-hidden="true" />
          </button>
          {!isTyped && sd && (
            <>
              <dl className="so-pm">
                <div>
                  <dt>Độ rõ giọng nói</dt>
                  <dd className="tn">{clarity != null ? `${clarity}%` : '—'}</dd>
                </div>
                <div>
                  <dt>Lưu loát</dt>
                  <dd className="tn">{sd.turnFluencyScore != null ? `${Math.round(sd.turnFluencyScore)}/100` : '—'}</dd>
                </div>
                <div>
                  <dt>Nhịp điệu</dt>
                  <dd>{sd.moraRate != null ? rhythmLabel(sd.moraRate) : '—'}</dd>
                </div>
              </dl>
              {(sd.paceAssessment || sd.latencyAssessment) && (
                <ul className="so-notes2">
                  {sd.paceAssessment && (
                    <li>
                      <Icon name="speed" size={16} />
                      <span>{sd.paceAssessment}</span>
                    </li>
                  )}
                  {sd.latencyAssessment && (
                    <li>
                      <Icon name="timer" size={16} />
                      <span>{sd.latencyAssessment}</span>
                    </li>
                  )}
                </ul>
              )}
              {pron.length > 0 && (
                <div className="so-pron">
                  <p className="lb">Điểm cần chú ý về phát âm</p>
                  <ul>
                    {pron.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {sd?.turnAutonomyScore != null && (
          <p className="ht-auto">
            Độ tự chủ lượt này: <b className="tn">{sd.turnAutonomyScore}</b>/100
            {sd.autonomyAssessment ? ` · ${sd.autonomyAssessment}` : ''}
          </p>
        )}
        <p className="ht-note">Phân tích chi tiết ngữ pháp, trợ từ và từ vựng có ở trang Kết quả phiên.</p>
      </div>
    </div>
  );
};

export interface NotesPageProps extends EvalProps {
  tab: NotesTab;
  onTabChange: (tab: NotesTab) => void;
  missions: MissionItem[];
  completedCount: number;
  totalCount: number;
  fixes: Array<{ messageId: number; no: number; tag: string; tone: Verdict; text: string }>;
  vocabularies: ScenarioVocabulary[];
  grammars: ScenarioGrammar[];
  savedVocabIds: Set<number>;
  savedGrammarIds: Set<number>;
  onToggleVocab: (v: ScenarioVocabulary) => void;
  onToggleGrammar: (g: ScenarioGrammar) => void;
  onSpeak: (text: string) => void;
  /** Phần đầu trang (bìa kịch bản) do trang cha vẽ */
  scene: React.ReactNode;
}

const vocabText = (v: ScenarioVocabulary) => {
  const word = sanitizeDisplayJapanese(v.word || '');
  const reading = (v.reading || '').trim();
  return reading && reading !== word && /[一-龯]/.test(word) ? `{${word}|${reading}}` : word;
};

export const NotesPage: React.FC<NotesPageProps> = (props) => {
  const { tab, onTabChange, missions, completedCount, totalCount, fixes, vocabularies, grammars, savedVocabIds, savedGrammarIds, onToggleVocab, onToggleGrammar, onSpeak, scene } = props;
  const tabTitle = NOTES_TABS.find((t) => t.id === tab)?.title ?? '';

  const tabButtons = NOTES_TABS.map((t) => (
    <button key={t.id} type="button" className={`so-et${tab === t.id ? ' on' : ''}`} aria-pressed={tab === t.id} onClick={() => onTabChange(t.id)}>
      <Icon name={t.icon} size={18} />
      <span>{t.label}</span>
    </button>
  ));

  return (
    <>
      <section className="so-page notes" aria-label="Trang ghi chép">
        {scene}
        <header className="so-ph">
          <span className="k" lang="ja">
            メモ
          </span>
          <b>{tabTitle}</b>
        </header>
        <nav className="so-mtabs" aria-label="Mục ghi chép">
          {tabButtons}
        </nav>
        <div className="so-pb">
          {tab === 'notes' && (
            <div className="so-notes">
              <section className="so-sec" aria-labelledby="so-mis-h">
                <div className="so-mh">
                  <h3 id="so-mis-h">Nhiệm vụ hội thoại</h3>
                  <p className="cnt">
                    <b className="tn">
                      {completedCount}/{totalCount}
                    </b>{' '}
                    hoàn thành
                  </p>
                </div>
                {totalCount > 0 && (
                  <div
                    className="so-mbar"
                    style={{ gridTemplateColumns: `repeat(${totalCount}, 1fr)` }}
                    role="progressbar"
                    aria-label="Tiến độ nhiệm vụ"
                    aria-valuemin={0}
                    aria-valuemax={totalCount}
                    aria-valuenow={completedCount}
                  >
                    {missions.map((m) => (
                      <i key={m.key} className={`sg ${m.status}`} />
                    ))}
                  </div>
                )}
                <ol className="so-mlist">
                  {missions.map((m, i) => (
                    <li key={m.key} className={`so-ms ${m.status}${m.just ? ' just' : ''}`} aria-current={m.status === 'current' ? 'step' : undefined}>
                      <span className="mk" aria-hidden="true">
                        {m.status === 'done' ? <Icon name="check" size={16} /> : <span className="tn">{i + 1}</span>}
                      </span>
                      <span className="lb">
                        <span className="nm">{m.label}</span>
                        {m.status === 'current' && m.desc && <span className="ds">{m.desc}</span>}
                      </span>
                      <span className={`st ${m.status}`}>
                        {m.status === 'done' ? (m.just ? 'Vừa xong' : 'Đã xong') : m.status === 'current' ? 'Đang làm' : 'Chưa làm'}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
              <section className="so-sec">
                <div className="so-sh">
                  <h3>Câu cần sửa</h3>
                  {fixes.length > 0 ? <span className="tn">{fixes.length}</span> : <span className="empty">Chưa có câu nào</span>}
                </div>
                {fixes.length > 0 && (
                  <ul className="so-fixes">
                    {fixes.map((f) => (
                      <li key={f.messageId}>
                        <button
                          type="button"
                          className="so-fix"
                          aria-label={`Xem cách sửa câu ${f.no}`}
                          onClick={() => {
                            props.onSelect(f.messageId);
                            onTabChange('eval');
                          }}
                        >
                          <span className="bd">
                            <span className="hd">
                              <span className="n">Câu {f.no}</span>
                              <span className={`tag${f.tone === 'bad' ? ' bad' : ''}`}>{f.tag}</span>
                            </span>
                            <JpText text={f.text} size="sm" />
                          </span>
                          <span className="go">
                            Xem cách sửa
                            <Icon name="chevron_right" size={18} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {tab === 'eval' && <EvalTab {...props} />}

          {tab === 'vocab' && (
            <>
              {vocabularies.length === 0 ? (
                <EmptyState icon="translate" title="Chưa có từ vựng cho cấp độ này." compact />
              ) : (
                <div className="so-vgrid">
                  {vocabularies.map((v) => {
                    const meaning = v.meaning || '';
                    const pos = meaning.match(/\[(.*?)\]/)?.[1];
                    const saved = savedVocabIds.has(v.id);
                    return (
                      <article key={v.id} className="so-vcard">
                        <JpText text={vocabText(v)} size="lg" as="p" />
                        {pos && <p className="pos">{pos}</p>}
                        <p className="vi">{cleanPedagogicMeaning(meaning)}</p>
                        <div className="acts">
                          <button type="button" className="ht-tool" onClick={() => onSpeak(v.word)}>
                            <Icon name="volume_up" size={18} />
                            Nghe
                          </button>
                          <button type="button" className="ht-tool" aria-pressed={saved} onClick={() => onToggleVocab(v)}>
                            <Icon name="bookmark" size={18} fill={saved} />
                            {saved ? 'Bỏ lưu' : 'Lưu vào Flashcard'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              <Link className="so-link" to="/flashcards/bookmarks?level=All&type=All">
                <Icon name="collections_bookmark" size={20} />
                Kho Flashcard đã lưu
                <span>Mở xem</span>
              </Link>
            </>
          )}

          {tab === 'gram' && (
            <>
              {grammars.length === 0 ? (
                <EmptyState icon="menu_book" title="Chưa có cấu trúc ngữ pháp cho cấp độ này." compact />
              ) : (
                <div className="so-glist">
                  {grammars.map((g) => {
                    const formula = (g.meaning || '').match(/\[(.*?)\]/)?.[1];
                    const saved = savedGrammarIds.has(g.id);
                    return (
                      <article key={g.id} className="so-gcard">
                        <p className="p" lang="ja">
                          {g.pattern}
                        </p>
                        {formula && <p className="f">{formula}</p>}
                        <p className="vi">{cleanPedagogicMeaning(g.meaning || '')}</p>
                        {g.exampleSentence && (
                          <>
                            <p className="lb">Ví dụ mẫu</p>
                            <JpText text={sanitizeDisplayJapanese(g.exampleSentence)} size="md" as="p" />
                          </>
                        )}
                        <div className="acts">
                          {g.exampleSentence && (
                            <button type="button" className="ht-tool" onClick={() => onSpeak(g.exampleSentence || '')}>
                              <Icon name="volume_up" size={18} />
                              Nghe
                            </button>
                          )}
                          <button type="button" className="ht-tool" aria-pressed={saved} onClick={() => onToggleGrammar(g)}>
                            <Icon name="bookmark" size={18} fill={saved} />
                            {saved ? 'Bỏ lưu' : 'Lưu'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </section>
      <nav className="so-etabs" aria-label="Mục ghi chép">
        {tabButtons}
      </nav>
    </>
  );
};
