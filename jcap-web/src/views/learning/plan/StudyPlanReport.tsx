import { Icon } from '../../../components/jcap';
import type { StudyKind, StudyPlanDashboard, StudyWeek } from '../../../types/studyPlan';
import { activities, shortDate, weekdays } from './studyPlanPresentation';

const units: Record<StudyKind, string> = { vocabulary: 'từ', grammar: 'mẫu', flashcard: 'thẻ', quiz: 'câu', conversation: 'lượt nói', shadowing: 'câu' };

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return [minutes >= 60 && Math.floor(minutes / 60) + ' giờ', minutes % 60 > 0 && minutes % 60 + ' phút',
    seconds % 60 > 0 && seconds % 60 + ' giây'].filter(Boolean).join(' ') || '0 phút';
}

export function StudyPlanReport({ week, seconds, completed }: {
  week: StudyWeek;
  seconds: Record<string, number>;
  completed: NonNullable<StudyPlanDashboard['weeklyActivities']>;
}) {
  const total = Object.values(seconds).reduce((a, b) => a + b, 0);
  const activeDays = Object.values(seconds).filter(s => s > 0).length;
  const max = Math.max(1, ...Object.values(seconds));
  return (
    <div className="sp-report">
      <div className="sp-report-tiles lc-paper">
        <Metric icon="schedule" name="Thời gian đã học" value={duration(total)} description="Gồm cả hoạt động tự học ngoài lịch" />
        <Metric icon="event_available" name="Ngày có luyện tập" value={String(activeDays)} description="Trong tuần này" />
      </div>

      <section className="sp-agenda" aria-labelledby="sp-completion-days">
        <header className="sp-section-header"><div><h2 id="sp-completion-days">Tiến độ theo ngày</h2><p>Thời gian học từ các hoạt động đã hoàn thành.</p></div></header>
        <div className="sp-week-bars">
          {week.days.map((day, index) => {
            const value = seconds[day.date] ?? 0;
            return (
              <div className="sp-week-bar" key={day.date}
                aria-label={`${shortDate(day.date)}: ${duration(value)}`}>
                <span>{new Intl.NumberFormat('vi-VN').format(value / 60)}′</span>
                <div aria-hidden="true"><span style={{ height: `${value / max * 100}%` }} /></div>
                <strong>{weekdays[index]}</strong>
              </div>
            );
          })}
        </div>
      </section>

      <section className="sp-agenda" aria-labelledby="sp-skill-summary">
        <header className="sp-section-header">
          <div><h2 id="sp-skill-summary">Hoạt động đã học</h2></div>
        </header>
        {completed.length ? <ul className="sp-skill-list">{completed.map(item => <li key={item.kind}>
          <Icon name={activities[item.kind].icon} size={20} />
          <span>{activities[item.kind].name}</span>
          <div className="sp-skill-score"><strong>{item.units} {units[item.kind]}</strong><small>{duration(item.seconds)}</small></div>
        </li>)}</ul> : <p>Chưa có hoạt động hoàn thành trong tuần này.</p>}
      </section>
    </div>
  );
}

function Metric({ icon, name, value, description }: { icon: string; name: string; value: string; description: string }) {
  return <div className="sp-metric">
    <Icon name={icon} size={22} />
    <span>{name}</span>
    <strong>{value}</strong>
    <small>{description}</small>
  </div>;
}
