// Fun comparisons for "time played". TODO: verify these durations yourself before you ship: they are
// from memory and rounded. `minutes` is how long one viewing/trip/performance takes; the text reads "You could have <verb> <name> N times".
// The app picks the entry whose count of repeats lands closest to COMPARISON_TARGET_COUNT (config.js).
export const COMPARISONS = [
  { verb: 'watched', name: 'a football match, half-time included', minutes: 105 },
  { verb: 'watched', name: 'the film Titanic', minutes: 195 },
  { verb: 'been to', name: 'an Eras Tour concert', minutes: 195 },
  { verb: 'watched', name: 'The Lord of the Rings: The Return of the King (extended)', minutes: 263 },
  { verb: 'taken', name: 'a flight from London to New York', minutes: 480 },
  { verb: 'watched', name: 'the whole Harry Potter film series back to back', minutes: 1179 },
];
