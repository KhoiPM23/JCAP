import { useState } from 'react';
import { Button } from '../../../components/jcap';
import type { StudyActivityOption, StudyKind } from '../../../types/studyPlan';
import { LevelBadge, useLearningResource } from '../LearningShared';
import { activities } from './studyPlanPresentation';

export function StudyPlanActivityPicker({ kind, selected, disabled, onKind, onSelect }: {
  kind: StudyKind;
  selected: string;
  disabled: boolean;
  onKind: (kind: StudyKind) => void;
  onSelect: (option: StudyActivityOption | null) => void;
}) {
  const [query, setQuery] = useState('');
  const params = new URLSearchParams({ kind });
  if (query.trim()) params.set('query', query.trim());
  const { data, error, loading, reload } = useLearningResource<StudyActivityOption[]>(`plan/activities?${params}`, query ? 240 : 0);
  return (
    <fieldset className="sp-activity-picker" disabled={disabled}>
      <legend>Chọn bài học</legend>
      <div className="sp-picker-controls">
        <label className="sp-field"><span>Hoạt động</span>
          <select value={kind} onChange={event => onKind(event.target.value as StudyKind)}>
            {(Object.keys(activities) as StudyKind[]).map(value => (
              <option key={value} value={value}>{activities[value].name}</option>
            ))}
          </select>
        </label>
        <label className="sp-field"><span>Tìm bài</span>
          <input type="search" maxLength={120} value={query} onChange={event => { setQuery(event.target.value); onSelect(null); }} />
        </label>
      </div>
      {loading && <p role="status">Đang tìm bài…</p>}
      {error && <div role="alert"><p>{error.message}</p>
        <Button type="button" variant="ghost" size="sm" onClick={reload}>Thử lại</Button></div>}
      {data?.length === 0 && <p>Chưa tìm thấy bài ở mức của kế hoạch.</p>}
      {data && data.length > 0 && <div className="sp-picker-options" role="radiogroup" aria-label="Bài học">
        {data.map(option => (
          <label key={option.key} className={selected === option.key ? 'selected' : undefined}>
            <input type="radio" name="study-activity" checked={selected === option.key} onChange={() => onSelect(option)} />
            <span>
              <strong>{option.title}</strong>
              <small>{option.reason}</small>
            </span>
            <span className="sp-picker-meta"><LevelBadge level={option.level} /><small>{option.estimatedMinutes} phút</small></span>
          </label>
        ))}
      </div>}
    </fieldset>
  );
}
