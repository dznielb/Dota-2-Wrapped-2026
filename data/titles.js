// Year title + player type, shown together on the identity slide and the share card.
// Each rule scores itself 0..1 from the features below; the highest score in each list wins.
// Every title has a quote shown under it. Add, remove or retune freely.
//
// features: matches, hours, winRate, kda, killsPerGame, assistsPerGame, deathsPerGame, avgGpm (normal games only, Turbo gold is doubled),
//   avgMinutes (average game length), heroPool (different heroes played), towerDamagePerMin, healingPerMin,
//   longestWin, longestLoss, nightShare (games started 00:00-05:59), morningShare (06:00-11:59),
//   weekendShare, turboShare, rankedShare, loyaltyShare (top hero's share of games),
//   soloShare / partyShare (of games with party data, else 0), tiltDiff (win rate right after a loss minus
//   overall, 0 when too few games), radiantGap (Radiant win rate minus Dire win rate)
const clamp = (x) => Math.max(0, Math.min(1, x));

export const TITLES = [
  { text: 'Strongest Feeder', score: (f) => clamp((f.deathsPerGame - 6) / 6),
    quote: 'The enemy carry thanks you for your generous donations.' },
  { text: 'Tower Menace', score: (f) => clamp(f.towerDamagePerMin / 400),
    quote: "Buildings are just big creeps that don't fight back." },
  { text: 'Walking Fountain', score: (f) => clamp(f.healingPerMin / 150),
    quote: 'Your team never needed a fountain. They had you.' },
  { text: 'Streak Machine', score: (f) => clamp(f.longestWin / 14),
    quote: 'Once you start winning, the whole queue gets nervous.' },
  { text: 'Loss Collector', score: (f) => clamp(f.longestLoss / 14),
    quote: 'Every loss streak is just a win streak still loading.' },
  { text: 'KDA Royalty', score: (f) => clamp((f.kda - 2.5) / 4),
    quote: 'You treat every death like it costs real money.' },
  { text: 'Night Owl', score: (f) => clamp(f.nightShare * 2),
    quote: 'The Ancient falls at 3 AM. So does your sleep schedule.' },
  { text: 'Early Bird', score: (f) => clamp(f.morningShare * 2.2),
    quote: 'First game of the day comes before the first coffee.' },
  { text: 'Weekend Warrior', score: (f) => clamp((f.weekendShare - 0.35) * 2.5),
    quote: "Monday to Friday is just waiting for Saturday's queue." },
  { text: 'Marathon Runner', score: (f) => clamp(f.hours / 900),
    quote: 'Touch grass? You touched the Ancient instead.' },
  { text: 'Consistent Winner', score: (f) => clamp((f.winRate - 0.5) * 6),
    quote: 'Winning became a habit, and you never broke it.' },
  { text: 'Kill Collector', score: (f) => clamp((f.killsPerGame - 6) / 7),
    quote: 'Every fight ends with your name in the kill feed.' },
  { text: 'Assist Machine', score: (f) => clamp((f.assistsPerGame - 10) / 10),
    quote: 'In every fight, credit for none of them.' },
  { text: 'Farm Lord', score: (f) => clamp((f.avgGpm - 450) / 250),
    quote: 'The jungle was yours. The lanes were yours. The gold was yours.' },
  { text: 'Late Game Believer', score: (f) => clamp((f.avgMinutes - 38) / 14),
    quote: 'Every game is a 60-minute game if you believe hard enough.' },
  { text: 'Speedrunner', score: (f) => (f.avgMinutes > 0 ? clamp((34 - f.avgMinutes) / 10) : 0),
    quote: 'Why play for 50 minutes when 25 will do?' },
  { text: 'Hero Pool Ocean', score: (f) => clamp((f.heroPool - 30) / 60),
    quote: "You don't have a main. You have a roster." },
  { text: 'One-Hero Army', score: (f) => clamp((f.loyaltyShare - 0.15) * 3),
    quote: 'Same hero, same build, same result. Why change?' },
  { text: 'Tilt Proof', score: (f) => clamp(f.tiltDiff * 12),
    quote: 'A loss is just a warm-up for the next game.' },
  { text: 'Tilt Victim', score: (f) => clamp(-f.tiltDiff * 12),
    quote: 'One more game. Then one more. Then one more.' },
  { text: 'Radiant Believer', score: (f) => clamp(f.radiantGap * 8),
    quote: 'The sunny side of the map simply suits you.' },
  { text: 'Dire Devotee', score: (f) => clamp(-f.radiantGap * 8),
    quote: 'You prefer the dark side, and it prefers you back.' },
  { text: 'Dota Enjoyer', score: () => 0.05, // fallback so there is always a title
    quote: 'No single stat stood out. You just played, and that is the point.' },
];

export const TYPES = [
  { text: 'Methodical Destroyer of Turbo', score: (f) => (f.turboShare > 0.5 ? f.turboShare : 0) },
  { text: 'Calculated Ranked Grinder', score: (f) => (f.rankedShare > 0.5 ? f.rankedShare : 0) },
  { text: 'One-Hero Specialist', score: (f) => (f.loyaltyShare > 0.35 ? f.loyaltyShare + 0.3 : 0) },
  { text: 'Chaotic Flex Picker', score: (f) => (f.loyaltyShare < 0.12 ? 0.7 : 0) },
  { text: 'Lone Wolf', score: (f) => (f.soloShare > 0.7 ? f.soloShare : 0) },
  { text: 'Squad Captain', score: (f) => (f.partyShare > 0.5 ? f.partyShare : 0) },
  { text: 'Patient Farmer', score: (f) => (f.avgGpm > 550 && f.killsPerGame < 8 ? 0.75 : 0) },
  { text: 'Fearless Initiator', score: (f) => (f.deathsPerGame > 7 && f.killsPerGame > 7 ? 0.72 : 0) },
  { text: 'Quiet Support', score: (f) => (f.assistsPerGame > 14 && f.healingPerMin > 40 ? 0.8 : 0) },
  { text: 'Late-Night Grinder', score: (f) => (f.nightShare > 0.3 && f.matches > 200 ? 0.78 : 0) },
  { text: 'Weekend Specialist', score: (f) => (f.weekendShare > 0.5 ? f.weekendShare + 0.1 : 0) },
  { text: 'Comfort Picker', score: (f) => (f.loyaltyShare >= 0.2 && f.loyaltyShare <= 0.35 ? 0.6 : 0) },
  { text: 'Casual Wanderer', score: () => 0.1 }, // fallback
];
