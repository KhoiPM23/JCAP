import type { StudyGoal, StudyKind, StudyTask, StudyTaskStatus } from '../../../types/studyPlan';
import { RECOMMENDATION_STUDY_URL, RECOMMENDATION_TEST_URL } from '../../../components/flashcards/paths';

export const planUrl = '/learning/plan';

export const activities: Record<StudyKind, { name: string; icon: string }> = {
  vocabulary: { name: 'Từ vựng', icon: 'translate' },
  grammar: { name: 'Ngữ pháp', icon: 'auto_stories' },
  flashcard: { name: 'Flashcard', icon: 'style' },
  quiz: { name: 'Quiz', icon: 'quiz' },
  conversation: { name: 'Hội thoại AI', icon: 'forum' },
  shadowing: { name: 'Shadowing', icon: 'record_voice_over' },
};

export const goals: Record<StudyGoal, { title: string; summary: string; icon: string }> = {
  balanced: { title: 'Học đều', summary: 'Đan xen học liệu và luyện nói.', icon: 'balance' },
  conversation: { title: 'Giao tiếp', summary: 'Tập nói và phản xạ trong tình huống.', icon: 'forum' },
  shadowing: { title: 'Phát âm và ngữ điệu', summary: 'Luyện bắt nhịp và đọc theo câu mẫu.', icon: 'record_voice_over' },
  knowledge: { title: 'Kiến thức tiếng Nhật', summary: 'Ưu tiên từ vựng, ngữ pháp và tự kiểm tra.', icon: 'school' },
};

export const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const taskStatuses: Record<StudyTaskStatus, string> = {
  completed: 'Hoàn thành', skipped: 'Đã bỏ qua', overdue: 'Quá lịch', planned: 'Đã lên lịch', carried: 'Đã chuyển tuần',
};

export function dayLabel(date: string, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', ...options })
    .format(new Date(`${date}T00:00:00Z`));
}

export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

export function shortTime(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
    .format(new Date(value));
}

export function weekDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.getUTCDay() === 1 && date.toISOString().startsWith(value) ? value : '';
}

export function taskLocation(task: StudyTask): { to: string; state?: { scenarioListUrl: string } } {
  const { kind, contentId: id, level, usesRecommendation } = task;
  if (kind === 'vocabulary' || kind === 'grammar') {
    const section = kind === 'vocabulary' ? 'vocabularies' : 'grammars';
    return id ? { to: `/learning/${section}/${id}?from=plan&task=${encodeURIComponent(task.id)}` }
      : { to: `/learning/topics?kind=${section}&level=${level}` };
  }
  if (kind === 'conversation') {
    return id ? { to: `/scenarios/${id}?level=${level}`, state: { scenarioListUrl: planUrl } }
      : { to: `/scenarios?level=${level}` };
  }
  if (kind === 'shadowing') {
    return id ? { to: `/shadowing/dialogues/${id}?return=${encodeURIComponent(planUrl)}` } : { to: '/shadowing' };
  }
  if (usesRecommendation) {
    return { to: `${kind === 'quiz' ? RECOMMENDATION_TEST_URL : RECOMMENDATION_STUDY_URL}?from=plan` };
  }
  return id
    ? { to: `/flashcards/${kind === 'quiz' ? 'test' : 'study'}/${id}/vocabulary?from=plan` }
    : { to: `/flashcards?cap=${level}` };
}

export const completionLabels: Record<string, string> = {
  reading: 'Đã đánh dấu học xong trong trang học liệu',
  manual: 'Bạn xác nhận đã đọc',
  'quiz-item': 'Trả lời đúng trong quiz',
  'flashcard-item': 'Ôn thẻ thành công',
  quiz: 'Đã nộp bài quiz',
  flashcard: 'Đã lưu phiên học thẻ',
  conversation: 'Đã lưu kết quả hội thoại',
  shadowing: 'Đã lưu buổi Shadowing',
};
