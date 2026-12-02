// Public catalog only. Private objectives, resolutions, and encounter details
// stay on the server and reach players through viewer-specific snapshots.
export const SUPPORTED_LOCALES = Object.freeze(['en', 'zh-CN']);
export function normalizeLocale(locale) {
  return typeof locale === 'string' && /^zh(?:-|$)/i.test(locale) ? 'zh-CN' : 'en';
}
export function localizedText(value, locale = 'en') {
  if (typeof value === 'string') return value;
  return value?.[normalizeLocale(locale)] || value?.en || '';
}

export const CAMPAIGN_SUMMARY = {
  id: 'lantern-road', ruleset: 'srd-5.2.1',
  title: { en: 'The Lantern Road', 'zh-CN': '灯火之路' },
  tagline: { en: 'Keep a little light for the next traveler.', 'zh-CN': '为下一位旅人，留一盏小灯。' },
  description: {
    en: 'Carry a shared flame through a wandering orchard, a rain-filled clockhouse, and a mountain seed vigil. Decide what your road should protect.',
    'zh-CN': '带着大家共同守护的火种，穿过漂移的果园、盛雨的钟屋和山顶的天种守夜仪式。由你们决定，这条路应当守护什么。',
  },
  playerCount: { min: 2, max: 5 }, visibility: 'private',
  advancement: { method: 'campaign-milestone', afterEpisodes: ['walking-orchard', 'rain-clockhouse'], maximumLevel: 3 },
  episodes: [
    { id: 'crossing-light', level: 1, free: true,
      title: { en: 'A Light for the Crossing', 'zh-CN': '渡口的一盏灯' },
      teaser: { en: 'Mend a ferry lamp and make your first promise beside the campfire.', 'zh-CN': '修好渡灯，在篝火旁许下你们的第一个约定。' },
      estimatedMinutes: [15, 20], durationValidated: false },
    { id: 'walking-orchard', level: 1, free: false,
      title: { en: 'The Orchard That Walked', 'zh-CN': '行走的果园' },
      teaser: { en: 'An orchard of living rafts has drifted across the road. Find a way for roots and travelers to share the water.', 'zh-CN': '活木筏上的果园漂到了路中央。寻找一种让树根与旅人共享水道的办法。' },
      estimatedMinutes: [45, 60], durationValidated: false },
    { id: 'rain-clockhouse', level: 2, free: false,
      title: { en: 'Rain in the Clockhouse', 'zh-CN': '钟屋里的雨' },
      teaser: { en: 'A town has stored too many rainy days inside its clock. Decide how to let tomorrow arrive.', 'zh-CN': '小镇把太多雨天存进了时钟。决定该如何让明天到来。' },
      estimatedMinutes: [45, 60], durationValidated: false },
    { id: 'sky-seed-vigil', level: 3, free: false,
      title: { en: 'The Sky Seed Vigil', 'zh-CN': '天种守夜' },
      teaser: { en: 'At the highest waystation, shelter the seeds that will grow next year’s lights.', 'zh-CN': '在最高处的驿站，守护那些将长成明年路灯的种子。' },
      estimatedMinutes: [45, 60], durationValidated: false },
  ],
};
