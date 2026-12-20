export const scenarioActions = {
  start: 'Bắt đầu hội thoại',
  resume: (done: number, total: number) => done > 0 ? `Tiếp tục hội thoại (${done}/${total})` : 'Tiếp tục hội thoại',
  restart: 'Làm lại từ đầu',
  credit: (admin: boolean) => admin ? 'Chế độ Quản trị · Không trừ credit' : 'Tiêu hao credit theo mỗi lượt trả lời của AI.',
};
