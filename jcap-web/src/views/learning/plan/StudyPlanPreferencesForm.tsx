import { useRef, useState, type FormEvent } from 'react';
import { Button, Icon } from '../../../components/jcap';
import type { SaveStudyPreferences, StudyGoal, StudyLevel, StudyPreferences } from '../../../types/studyPlan';
import { goals, weekdays } from './studyPlanPresentation';

interface Props {
  preferences: StudyPreferences | null;
  suggestedLevel?: StudyLevel;
  today: string;
  busy: boolean;
  error: string;
  onSave: (data: SaveStudyPreferences) => void;
  onCancel?: () => void;
}

export function StudyPlanPreferencesForm({ preferences, suggestedLevel, today, busy, error, onSave, onCancel }: Props) {
  const confirmation = useRef<HTMLDialogElement>(null);
  const [goal, setGoal] = useState<StudyGoal>(preferences?.goal ?? 'balanced');
  const [level, setLevel] = useState<StudyLevel>(preferences?.targetLevel ?? suggestedLevel ?? 'N5');
  const [minutes, setMinutes] = useState(preferences?.minutesPerDay ?? 30);
  const initialMinute = preferences?.startMinute ?? 1200;
  const [time, setTime] = useState([Math.floor(initialMinute / 60), initialMinute % 60].map(n => String(n).padStart(2, '0')).join(':'));
  const [days, setDays] = useState(preferences?.days ?? [1, 3, 5]);
  const [targetDate, setTargetDate] = useState(preferences?.targetDate ?? '');
  const [formError, setFormError] = useState('');

  const maxTarget = new Date(today);
  maxTarget.setUTCFullYear(maxTarget.getUTCFullYear() + 2);
  if (maxTarget.getUTCDate() !== Number(today.slice(-2))) maxTarget.setUTCDate(0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (days.length === 0) {
      setFormError('Chọn ít nhất một ngày học trong tuần.');
      return;
    }
    if (preferences && !preferences.pausedThrough) {
      confirmation.current?.showModal();
      return;
    }
    save();
  }

  function save() {
    if (busy) return;
    onSave({
      revision: preferences?.revision ?? null,
      goal,
      targetLevel: level,
      targetDate: targetDate || null,
      startMinute: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)),
      minutesPerDay: minutes,
      days: [...days].sort((a, b) => a - b),
      rebuildUpcomingDays: Boolean(preferences),
    });
  }

  return (<>
    <form className="sp-form lc-paper" onSubmit={submit} aria-labelledby="sp-preferences-title" aria-busy={busy}>
      <div className="sp-form-head">
        <div>
          <h2 id="sp-preferences-title">{preferences ? 'Chỉnh kế hoạch' : 'Tạo kế hoạch học'}</h2>
          <p>{preferences ? 'Khi lưu, các bài tự động chưa học sẽ được xếp lại từ hôm nay đến hết Chủ nhật theo các ngày học bạn chọn. Bài đã hoàn thành và bài bạn tự xếp được giữ lại.' : 'Chọn mục tiêu và thời gian bạn có thể dành cho mỗi buổi.'}</p>
        </div>
        <Icon name="edit_calendar" size={27} className="sp-heading-icon" />
      </div>

      <fieldset disabled={busy}>
        <legend>Mục tiêu học</legend>
        <div className="sp-goal-grid">
          {(Object.entries(goals) as [StudyGoal, typeof goals[StudyGoal]][]).map(([key, option]) => (
            <label key={key} className={goal === key ? 'sp-goal selected' : 'sp-goal'}>
              <input type="radio" name="goal" value={key} checked={goal === key} onChange={() => setGoal(key)} />
              <Icon name={option.icon} size={23} />
              <span><strong>{option.title}</strong><small>{option.summary}</small></span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={busy} className="sp-settings-fields">
        <legend>Thời gian và trình độ</legend>
        <div className="sp-field-grid">
          <label className="sp-field">
            <span>Trình độ mục tiêu</span>
            <select value={level} onChange={event => setLevel(event.target.value as StudyLevel)}>
              {(['N5', 'N4', 'N3'] as const).map(next => <option key={next}>{next}</option>)}
            </select>
          </label>
          <label className="sp-field">
            <span>Thời lượng mỗi ngày</span>
            <select value={minutes} onChange={event => setMinutes(Number(event.target.value))}>
              {[15, 30, 60].map(value =>
                <option value={value} key={value}>{value} phút</option>)}
            </select>
          </label>
          <label className="sp-field"><span>Giờ bắt đầu (Việt Nam) · nhắc trước 30 phút</span><input required type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
          <label className="sp-field sp-target-date">
            <span>Ngày mục tiêu <small>không bắt buộc</small></span>
            <input type="date" min={targetDate && targetDate < today ? targetDate : today} max={maxTarget.toISOString().slice(0, 10)} value={targetDate}
              onChange={event => setTargetDate(event.target.value)} />
          </label>
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>Ngày học trong tuần</legend>
        <div className="sp-weekdays">
          {weekdays.map((label, index) => {
            const day = index + 1;
            return (
              <label key={day} className={days.includes(day) ? 'selected' : undefined}>
                <input type="checkbox" checked={days.includes(day)}
                  aria-label={day === 7 ? 'Chủ nhật' : `Thứ ${day + 1}`}
                  onChange={event => {
                    setFormError('');
                    setDays(current => event.target.checked ? [...current, day] : current.filter(item => item !== day));
                  }} />
                <span>{label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {(formError || error) && <p className="sp-error" role="alert">{formError || error}</p>}
      <div className="sp-form-actions">
        {onCancel && <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Hủy</Button>}
        <Button type="submit" variant="primary" icon={preferences ? 'check' : 'event_available'} disabled={busy}>
          {busy ? 'Đang lưu…' : preferences ? 'Lưu thay đổi' : 'Tạo lịch tuần'}
        </Button>
      </div>
    </form>
    <dialog ref={confirmation} className="sp-dialog" aria-labelledby="reschedule-title" aria-describedby="reschedule-description">
      <h2 id="reschedule-title">Xếp lại lịch học?</h2>
      <p id="reschedule-description">Các bài tự động chưa học từ hôm nay đến hết Chủ nhật sẽ được xếp lại theo lựa chọn của bạn.</p>
      <footer className="sp-form-actions">
        <Button type="button" variant="ghost" onClick={() => confirmation.current?.close()}>Quay lại</Button>
        <Button type="button" variant="primary" onClick={() => {
          confirmation.current?.close();
          save();
        }}>Xếp lại lịch</Button>
      </footer>
    </dialog>
  </>);
}
