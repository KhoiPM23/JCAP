import { useState } from 'react';
import { Button } from '../../../components/jcap';
import { useLearningResource } from '../LearningShared';
import { dayLabel } from './studyPlanPresentation';

const ranges = [
  ['all', 'Từ khi bắt đầu dùng app'],
  ['year', '1 năm gần nhất'],
  ['six-months', '6 tháng gần nhất'],
  ['three-months', '3 tháng gần nhất'],
  ['month', '1 tháng gần nhất'],
] as const;

interface ActivityHistory {
  from: string;
  through: string;
  unit: 'day' | 'week' | 'month';
  buckets: { startsOn: string; sessions: number }[];
}

export function StudyPlanTrajectory() {
  const [range, setRange] = useState<string>('all');
  const { data, loading, error, reload } = useLearningResource<ActivityHistory>(`plan/activity-history?range=${range}`);
  const dateLabel = (date: string) => dayLabel(date, { day: 'numeric', month: 'numeric', year: 'numeric' });

  return (
    <section className="sp-agenda" aria-labelledby="sp-process-title">
      <header className="sp-section-header">
        <div>
          <h2 id="sp-process-title">Hoạt động học tập</h2>
          <p>Số buổi luyện đã lưu từ Hội thoại AI, Shadowing, Flashcard và Quiz.</p>
        </div>
        <label className="sp-field sp-process-filter">
          <span>Khoảng thời gian</span>
          <select value={range} onChange={event => setRange(event.target.value)}>
            {ranges.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </header>
      {loading && <p className="sp-loading" role="status">Đang tổng hợp hoạt động…</p>}
      {error && <div className="sp-error-panel" role="alert">
        <p>{error.message}</p>
        <Button variant="ghost" onClick={reload}>Thử lại</Button>
      </div>}
      {data && !loading && !error && <>
        <p className="sp-notebook-note">{dateLabel(data.from)} – {dateLabel(data.through)}</p>
        {data.buckets.some(bucket => bucket.sessions > 0) ? (
          <ActivityLineChart key={range} data={data} />
        ) : <p className="sp-empty-inline">Chưa có buổi luyện nào trong khoảng này.</p>}
      </>}
    </section>
  );
}

function ActivityLineChart({ data }: { data: ActivityHistory }) {
  const [pickedDate, setPickedDate] = useState<string>();
  const max = Math.max(1, ...data.buckets.map(bucket => bucket.sessions));
  const step = Math.max(1, Math.ceil(max / 4));
  const ceiling = 4 * step;
  const points = data.buckets.map((bucket, index) => ({
    ...bucket,
    x: data.buckets.length === 1 ? 50 : 2 + (index * 96) / (data.buckets.length - 1),
    y: 100 - (bucket.sessions * 100) / ceiling,
    label: data.unit === 'month'
      ? dayLabel(bucket.startsOn, { month: 'numeric', year: 'numeric' })
      : dayLabel(bucket.startsOn, { day: 'numeric', month: 'numeric' }),
  }));
  const ticks = [0, 1, 2, 3, 4];
  const timeTicks = [...new Set(ticks.map(tick => Math.round(tick * (points.length - 1) / 4)))]
    .map(index => points[index]);
  const picked = points.find(point => point.startsOn === pickedDate);
  const periodLabel = { day: 'Ngày', week: 'Tuần bắt đầu từ', month: 'Tháng' }[data.unit];

  return (
    <div className="sp-process-line">
      <p className="sp-process-axis-title">Số buổi luyện đã lưu</p>
      <div className="sp-process-scale" aria-hidden="true">
        {[...ticks].reverse().map(tick => <span key={tick}>{tick * step}</span>)}
      </div>
      <div className="sp-process-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {ticks.map(tick => <line key={tick} x1="0" x2="100" y1={tick * 25} y2={tick * 25}
            vectorEffect="non-scaling-stroke" />)}
          {timeTicks.map(point => <line className="sp-process-time-grid" key={point.startsOn}
            x1={point.x} x2={point.x} y1="0" y2="100" vectorEffect="non-scaling-stroke" />)}
          <polyline points={points.map(point => point.x + ',' + point.y).join(' ')}
            vectorEffect="non-scaling-stroke" />
        </svg>
        {points.map(point => <button key={point.startsOn} type="button" className="sp-process-point"
          aria-label={periodLabel + ' ' + point.label + ', ' + point.sessions + ' buổi luyện'}
          aria-pressed={point === picked} onClick={() => setPickedDate(point.startsOn)}
          style={{ left: point.x + '%', top: point.y + '%' }} />)}
      </div>
      <div className="sp-process-dates" aria-hidden="true">
        {timeTicks.map((point, index) => <span key={point.startsOn}
          data-edge={timeTicks.length === 1 ? undefined : index === 0 ? 'start' : index === timeTicks.length - 1 ? 'end' : undefined}
          style={{ left: point.x + '%' }}>{point.label}</span>)}
      </div>
      <div className="sp-process-caption">
        <span>{periodLabel === 'Tuần bắt đầu từ' ? 'Mốc bắt đầu tuần' : 'Thời gian theo ' + periodLabel.toLowerCase()}</span>
        <p aria-live="polite">{picked
          ? <>{periodLabel} {picked.label} · <strong>{picked.sessions} buổi luyện</strong></>
          : 'Chạm hoặc bấm vào một điểm để xem số buổi luyện tại mốc đó.'}</p>
      </div>
      <ul className="sr-only" aria-label="Số buổi luyện theo thời gian">
        {points.map(point => <li key={point.startsOn}>{point.label} · {point.sessions} buổi</li>)}
      </ul>
    </div>
  );
}
