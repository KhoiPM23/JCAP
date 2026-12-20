export const learnerAccountStudyLinks = [
  { to: '/profile/competency', label: 'Hồ sơ năng lực', icon: 'psychology' },
  { to: '/roleplay/results', label: 'Kết quả hội thoại', icon: 'insights', aliases: ['/placement-test/history'] },
  { to: '/stamps', label: 'Sổ con dấu', icon: 'approval' },
];

export function isLearnerLinkActive(path: string, link: { to: string; aliases?: string[] }) {
  return [link.to, ...(link.aliases ?? [])].some(prefix => path === prefix || path.startsWith(prefix + '/'));
}
