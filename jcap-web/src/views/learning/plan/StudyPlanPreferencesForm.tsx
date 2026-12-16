import { useState, type FormEvent } from 'react';
import { Button, Icon } from '../../../components/jcap';
import type { SaveStudyPreferences, StudyGoal, StudyLevel, StudyPreferences } from '../../../types/studyPlan';
import { goals, weekdays } from './studyPlanPresentation';

interface Props {
  preferences: StudyPreferences | null;
  today: string;
  busy: boolean;
  error: string;
  onSave: (data: SaveStudyPreferences) => void;
  onCancel?: () => void;
}

export function StudyPlanPreferencesForm({ preferences, today, busy, error, onSave, onCancel }: Props) {
  const [goal, setGoal] = useState<StudyGoal>(preferences?.goal ?? 'balanced');
  const [level, setLevel] = useState<StudyLevel>(preferences?.targetLevel ?? 'N5');
  const [minutes, setMinutes] = useState(preferences?.minutesPerDay ?? 20);
  const [days, setDays] = useState(preferences?.days ?? [1, 3, 5]);
  const [targetDate, setTargetDate] = useState(preferences?.targetDate ?? '');
  const [rebuild, setRebuild] = useState(false);
  const [formError, setFormError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (days.length === 0) {
      setFormError('Chọn ít nhất một ngày học trong tuần.');
      return;
    }
    onSave({
      revision: preferences?.revision ?? null,
      goal,
      targetLevel: level,
      targetDate: targetDate || null,
      minutesPerDay: minutes,
      days: [...days].sort((a, b) => a - b),
      rebuildUpcomingDays: rebuild,
    });
  }

  return (
    <form className="sp-form" onSubmit={submit} aria-labelledby="sp-preferences-title" aria-busy={busy}>
      <div className="sp-form-head">
        <div>
          <h2 id="sp-preferences-title">{preferences ? 'Chỉnh kế hoạch' : 'Tạo kế hoạch học'}</h2>
          <p>{preferences ? 'Cài đặt sẽ áp dụng từ tuần mới. Bạn cũng có thể xếp lại những ngày sắp tới.' : 'Chọn mục tiêu và thời gian bạn có thể dành cho mỗi buổi.'}</p>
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
              {Array.from({ length: 11 }, (_, index) => 10 + index * 5).map(value =>
                <option value={value} key={value}>{value} phút</option>)}
            </select>
          </label>
          <label className="sp-field sp-target-date">
            <span>Ngày mục tiêu <small>không bắt buộc</small></span>
            <input type="date" min={targetDate && targetDate < today ? targetDate : today} value={targetDate}
              onChange={event => setTargetDate(event.target.value)} />
          </label>
        </div>
        {((goal === 'conversation' && minutes < 15) || (goal === 'shadowing' && minutes < 12)) && (
          <p className="sp-notebook-note">Tăng thời lượng nếu bạn muốn có buổi luyện {goal === 'conversation' ? 'Hội thoại AI' : 'Shadowing'} trong lịch.</p>
        )}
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

      {preferences && (
        <label className="sp-rebuild">
          <input type="checkbox" checked={rebuild} disabled={busy} onChange={event => setRebuild(event.target.checked)} />
          <span><strong>Xếp lại từ ngày mai trong tuần này</strong>
            <small>Giữ các việc đã hoàn thành, đã bỏ qua hoặc do bạn chỉnh riêng.</small></span>
        </label>
      )}
      {(formError || error) && <p className="sp-error" role="alert">{formError || error}</p>}
      <div className="sp-form-actions">
        {onCancel && <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Hủy</Button>}
        <Button type="submit" variant="primary" icon={preferences ? 'check' : 'event_available'} disabled={busy}>
          {busy ? 'Đang lưu…' : preferences ? 'Lưu thay đổi' : 'Tạo lịch tuần'}
        </Button>
      </div>
    </form>
  );
}
