import { useRef, useState, type FormEvent } from 'react';
import { Button, Icon } from '../../../components/jcap';
import type { SaveStudyPreferences, StudyLevel, StudyPreferences } from '../../../types/studyPlan';
import { weekdays } from './studyPlanPresentation';

interface Props {
  preferences: StudyPreferences | null;
  suggestedLevel?: StudyLevel;
  today: string;
  busy: boolean;
  error: string;
  onSave: (data: SaveStudyPreferences) => void;
  onCancel?: () => void;
}

export function StudyPlanPreferencesForm({ preferences, suggestedLevel, busy, error, onSave, onCancel }: Props) {
  const confirmation = useRef<HTMLDialogElement>(null);
  const [minutes, setMinutes] = useState(preferences?.minutesPerDay ?? 30);
  const initialMinute = preferences?.startMinute ?? 1200;
  const [time, setTime] = useState([Math.floor(initialMinute / 60), initialMinute % 60].map(n => String(n).padStart(2, '0')).join(':'));
  const [days, setDays] = useState(preferences?.days ?? [1, 3, 5]);
  const [formError, setFormError] = useState('');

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
      goal: 'balanced',
      targetLevel: suggestedLevel ?? 'N5',
      targetDate: null,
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
          <p>Chọn ngày và thời gian học. Lịch sẽ ưu tiên kỹ năng cần luyện trong hồ sơ năng lực của bạn.</p>
        </div>
        <Icon name="edit_calendar" size={27} className="sp-heading-icon" />
      </div>


      <fieldset disabled={busy} className="sp-settings-fields">
        <legend>Thời gian học</legend>
        <div className="sp-field-grid">
          <label className="sp-field">
            <span>Thời lượng mỗi ngày</span>
            <select value={minutes} onChange={event => setMinutes(Number(event.target.value))}>
              {[15, 30, 60].map(value =>
                <option value={value} key={value}>{value} phút</option>)}
            </select>
          </label>
          <label className="sp-field"><span>Giờ bắt đầu (Việt Nam) · nhắc trước 30 phút</span><input required type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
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
