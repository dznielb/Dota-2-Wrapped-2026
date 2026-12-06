// Year title + player type, joined as "<title> - <type>". Editable: add, remove or retune rules.
// Each rule scores itself 0..1 from the features below; the highest score in each list wins.
// features: matches, hours, winRate, kda, deathsPerGame, towerDamagePerMin, healingPerMin,
//   longestWin, longestLoss, nightShare (games started 00:00-05:59), turboShare, rankedShare,
//   loyaltyShare (top hero's share of games), soloShare / partyShare (of games with party data, else 0)
const clamp = (x) => Math.max(0, Math.min(1, x));

export const TITLES = [
  { text: 'Strongest Feeder', score: (f) => clamp((f.deathsPerGame - 6) / 6) },
  { text: 'Tower Menace', score: (f) => clamp(f.towerDamagePerMin / 400) },
  { text: 'Walking Fountain', score: (f) => clamp(f.healingPerMin / 150) },
  { text: 'Streak Machine', score: (f) => clamp(f.longestWin / 14) },
  { text: 'Loss Collector', score: (f) => clamp(f.longestLoss / 14) },
  { text: 'KDA Royalty', score: (f) => clamp((f.kda - 2.5) / 4) },
  { text: 'Night Owl', score: (f) => clamp(f.nightShare * 2) },
  { text: 'Marathon Runner', score: (f) => clamp(f.hours / 900) },
  { text: 'Consistent Winner', score: (f) => clamp((f.winRate - 0.5) * 6) },
  { text: 'Dota Enjoyer', score: () => 0.05 }, // fallback so there is always a title
];

export const TYPES = [
  { text: 'Methodical Destroyer of Turbo', score: (f) => (f.turboShare > 0.5 ? f.turboShare : 0) },
  { text: 'Calculated Ranked Grinder', score: (f) => (f.rankedShare > 0.5 ? f.rankedShare : 0) },
  { text: 'One-Hero Specialist', score: (f) => (f.loyaltyShare > 0.35 ? f.loyaltyShare + 0.3 : 0) },
  { text: 'Chaotic Flex Picker', score: (f) => (f.loyaltyShare < 0.12 ? 0.7 : 0) },
  { text: 'Lone Wolf', score: (f) => (f.soloShare > 0.7 ? f.soloShare : 0) },
  { text: 'Squad Captain', score: (f) => (f.partyShare > 0.5 ? f.partyShare : 0) },
  { text: 'Casual Wanderer', score: () => 0.1 }, // fallback
];
