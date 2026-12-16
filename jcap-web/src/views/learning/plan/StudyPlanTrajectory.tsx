import { useState } from 'react';
import { Button, Icon, SegmentedControl } from '../../../components/jcap';
import type { StudyPlanTrajectoryData, StudyTrajectoryDay, StudyTrajectorySkill } from '../../../types/studyPlan';
import { useLearningResource } from '../LearningShared';
import { activities, dayLabel, shortDate, weekdays } from './studyPlanPresentation';

const periods = [4, 8, 12].map(value => ({ value: String(value), label: `${value} tuần` }));
const viNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function StudyPlanTrajectory({ onOpenWeek }: { onOpenWeek: (date: string) => void }) {
  const [period, setPeriod] = useState('4');
  const [chosenDate, setChosenDate] = useState('');
  const [skill, setSkill] = useState('quiz');
  const { data, loading, error, reload } = useLearningResource<StudyPlanTrajectoryData>(`plan/trajectory?weeks=${period}`);
  const picked = data?.calendar.find(day => day.date === chosenDate) ?? data?.calendar[data.calendar.length - 1];
  const scored = data?.skills.filter(item => item.scoreSamples > 0) ?? [];
  const focusedSkill = scored.find(item => item.kind === skill) ?? scored[0];

  return (
    <section className="sp-trajectory" aria-labelledby="sp-trajectory-title">
      <header className="sp-trajectory-intro">
        <div>
          <h2 id="sp-trajectory-title">Tiến độ theo thời gian</h2>
          {data && <p>{dayLabel(data.from, { day: 'numeric', month: 'numeric', year: 'numeric' })} – {dayLabel(data.through, { day: 'numeric', month: 'numeric', year: 'numeric' })}</p>}
        </div>
        <SegmentedControl ariaLabel="Khoảng xem tiến độ" options={periods} value={period} onChange={value => {
          setPeriod(value);
          setChosenDate('');
        }} />
      </header>
      {loading && <p className="sp-loading" role="status">Đang tổng hợp tiến độ…</p>}
      {error && <div className="sp-error-panel" role="alert"><p>{error.message}</p>
        <Button variant="ghost" onClick={reload}>Thử lại</Button></div>}
      {data && <>
        <div className="sp-trajectory-metrics lc-paper">
          <TrajectoryMetric icon="task_alt" value={`${data.completed}/${data.planned}`} label="Việc trong lịch đã hoàn thành" />
          <TrajectoryMetric icon="event_available" value={String(data.activeDays)} label="Ngày có luyện tập" />
          <TrajectoryMetric icon="local_fire_department" value={`${data.currentWeekStreak} tuần`} label={`Chuỗi học hiện tại · dài nhất ${data.bestWeekStreak}`} />
          <TrajectoryMetric icon="insights" value={String(data.totalPracticeSessions)} label="Buổi luyện đã lưu" />
        </div>

        {data.targetDate && <TargetDate target={data.targetDate} today={data.through} />}

        <section className="sp-agenda" aria-labelledby="sp-learning-calendar">
          <header className="sp-section-header"><div>
            <h2 id="sp-learning-calendar">Lịch hoạt động</h2>
            <p>Bấm một ngày để xem việc đã hoàn thành và số buổi luyện đã lưu.</p>
          </div></header>
          <ActivityCalendar data={data} picked={picked} onPick={setChosenDate} />
        </section>

        <section className="sp-agenda" aria-labelledby="sp-week-comparison">
          <header className="sp-section-header"><div>
            <h2 id="sp-week-comparison">Các tuần học</h2>
            <p>Mở lại lịch của từng tuần để xem những việc đã hoàn thành, bỏ qua hoặc chuyển tiếp.</p>
          </div></header>
          <ul className="sp-week-comparison">
            {[...data.timeline].reverse().map(week => (
              <li key={week.startsOn}>
                <div>
                  <strong>Tuần {shortDate(week.startsOn)}{week.isCurrent ? ' · hiện tại' : ''}</strong>
                  <small>{week.activeDays} ngày luyện · {week.practiceSessions} buổi đã lưu
                    {week.carried > 0 && <> · {week.carried} việc đã chuyển</>}
                    {week.skipped > 0 && <> · {week.skipped} việc bỏ qua</>}</small>
                </div>
                <div>
                  <span>{week.completed}/{week.planned}</span>
                  <progress aria-label={`Hoàn thành tuần ${shortDate(week.startsOn)}`} max={Math.max(1, week.planned)} value={week.completed} />
                </div>
                {week.planned + week.skipped > 0 && <Button size="sm" variant="ghost" onClick={() => onOpenWeek(week.startsOn)}>Mở lịch</Button>}
              </li>
            ))}
          </ul>
        </section>

        <section className="sp-agenda" aria-labelledby="sp-trajectory-skills">
          <header className="sp-section-header"><div>
            <h2 id="sp-trajectory-skills">Theo hoạt động</h2>
            <p>Kết quả đã lưu trong và ngoài kế hoạch đều được tính vào số buổi và điểm trung bình.</p>
          </div></header>
          <ul className="sp-trajectory-skills">
            {data.skills.map(item => (
              <li key={item.kind}><Icon name={activities[item.kind].icon} size={21} className="sp-heading-icon" />
                <span><strong>{activities[item.kind].name}</strong>
                  <small>{item.completed}/{item.planned} việc trong lịch
                    {item.practiceSessions > 0 && <> · {item.practiceSessions} buổi đã lưu</>}</small></span>
                <span>{item.averageScore == null ? '—' : `${viNumber.format(item.averageScore)}/100`}</span>
              </li>
            ))}
          </ul>
          {focusedSkill ? <div className="sp-trajectory-score">
            <label className="sp-field">
              <span>Xu hướng điểm</span>
              <select value={focusedSkill.kind} onChange={event => setSkill(event.target.value)}>
                {scored.map(item => <option key={item.kind} value={item.kind}>{activities[item.kind].name}</option>)}
              </select>
            </label>
            <ScoreChart skill={focusedSkill} />
          </div> : <p className="sp-empty-inline">Chưa có kết quả chấm điểm trong khoảng thời gian này.</p>}
        </section>

        {data.focus && <aside className="sp-next-focus">
          <Icon name="target" size={26} />
          <div><h2>Nên luyện thêm {activities[data.focus.kind].name}</h2><p>{data.focus.reason}</p></div>
        </aside>}
      </>}
    </section>
  );
}

function TrajectoryMetric({ icon, value, label }: { icon: string; value: string; label: string }) {
  return <div className="sp-metric"><Icon name={icon} size={21} /><strong>{value}</strong><span>{label}</span></div>;
}

function TargetDate({ target, today }: { target: string; today: string }) {
  const days = Math.round((Date.parse(target) - Date.parse(today)) / 86400000);
  return <p className="sp-trajectory-target">
    <Icon name="flag" size={22} /> Ngày mục tiêu {dayLabel(target, { day: 'numeric', month: 'numeric', year: 'numeric' })}
    <strong>{days > 0 ? `Còn ${days} ngày` : days === 0 ? 'Hôm nay' : `Đã qua ${Math.abs(days)} ngày`}</strong>
  </p>;
}

function ActivityCalendar({ data, picked, onPick }: {
  data: StudyPlanTrajectoryData; picked?: StudyTrajectoryDay; onPick: (date: string) => void;
}) {
  return <div className="sp-activity-calendar">
    <div className="sp-activity-grid">
      <div className="sp-calendar-label" aria-hidden="true">Tuần</div>
      {weekdays.map(day => <div className="sp-calendar-label" key={day} aria-hidden="true">{day}</div>)}
      {data.timeline.map((week, index) => {
        const days = data.calendar.slice(index * 7, index * 7 + 7);
        return <CalendarWeek key={week.startsOn} startsOn={week.startsOn} days={days} picked={picked?.date} onPick={onPick} />;
      })}
    </div>
    {picked && <div className="sp-calendar-picked" aria-live="polite">
      <strong>{dayLabel(picked.date, { weekday: 'long', day: 'numeric', month: 'numeric' })}</strong>
      <span>{picked.completed} việc đã xong · {picked.practiceSessions} buổi luyện đã lưu</span>
    </div>}
  </div>;
}

function CalendarWeek({ startsOn, days, picked, onPick }: {
  startsOn: string; days: StudyTrajectoryDay[]; picked?: string; onPick: (date: string) => void;
}) {
  return <>
    <div className="sp-calendar-week">{shortDate(startsOn)}</div>
    {Array.from({ length: 7 }, (_, index) => {
      const day = days[index];
      return day ? (
        <button type="button" key={day.date} aria-pressed={day.date === picked}
          aria-label={`${shortDate(day.date)}: ${day.completed} việc đã xong, ${day.practiceSessions} buổi luyện`}
          data-active={day.completed + day.practiceSessions > 0 || undefined} onClick={() => onPick(day.date)}>
          {day.date.slice(-2)}
        </button>
      ) : <span className="sp-calendar-future" key={`future-${index}`} aria-hidden="true">·</span>;
    })}
  </>;
}

function ScoreChart({ skill }: { skill: StudyTrajectorySkill }) {
  return (
    <div className="sp-score-chart" aria-label={`Điểm trung bình ${activities[skill.kind].name} từng tuần`}>
      <ul>
        {skill.scores.map(point => (
          <li key={point.week} title={point.average == null ? 'Chưa có điểm' : `${point.count} lượt có điểm`}
            aria-label={`Tuần ${shortDate(point.week)}: ${point.average == null ? 'chưa có điểm' : `${viNumber.format(point.average)}/100 từ ${point.count} lượt`}`}>
            <span>{point.average == null ? '—' : viNumber.format(point.average)}</span>
            <div aria-hidden="true"><i style={{ height: `${point.average ?? 0}%` }} /></div>
            <small>{shortDate(point.week)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
