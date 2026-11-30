// Seatings for two-seat games: the two of you against each other, or the two
// of you as one team against the computer (both phones control seat 0).
export const VERSUS = [
  { id: 'duo', label: 'Us two', detail: 'Play against each other', seats: 2, humans: [0, 1] },
  { id: 'team', label: 'Us vs the computer', detail: 'Team up against a computer player', seats: 2, humans: [0, 0] },
];

// The player who is not `seat` in a two-seat game.
export const other = (seat) => 1 - seat;
