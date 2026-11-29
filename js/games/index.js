// Game registry. To add a game, write a module with the shape below and add
// it to GAMES. The app shell handles pairing, turns over the network,
// pass-and-play, scores and rematches; a game only knows its own rules.
//
// export default {
//   id: 'unique-id',
//   name: 'Shown in the menu',
//   icon: '❌',                 // emoji or short text for the menu tile
//   blurb: 'One line for the menu',
//   secret: false,              // true if players hold hidden info (cards).
//                               // Pass-and-play then hides the screen between turns.
//   setup(starter, rng)  -> state     // starter is 0 or 1; rng() like Math.random
//   act(state, player, action, rng) -> { state } | { error: 'message' }
//                                     // must not mutate the input state
//   view(state, player) -> view       // what `player` may see. JSON-safe.
//                                     // must include { turn, winner } where
//                                     // winner is null | 0 | 1 | 'draw'
//   status(view, me, names) -> string // one line, e.g. "Your turn"
//   render(root, view, ctx)           // draw into root (an empty element)
//                                     // ctx = { me, names, send(action), canAct }
//
//   Optional, for games with computer players or more than two seats:
//   setups: [{ id, label, detail, seats, humans: [seatOfPlayer1, seatOfPlayer2] }]
//                                     // every seat not in `humans` is a computer.
//                                     // setup() gets the chosen one as 3rd argument.
//                                     // More than one setup = players pick in a menu.
//   bot(state, seat, rng, level) -> action  // the computer's move for `seat` (must be legal).
//                                     // level: 'easy' | 'normal' | 'hard'. Only use what
//                                     // that seat could know: never other hands.
//   botDelay(state) -> ms             // pause before a computer moves, so people can follow
//   winner may also be an array of seats (a winning team).
//   view.anyone = true lets either person act even when it isn't their turn
//   (e.g. a "Next hand" button).
// }
//
// The host phone (or the single phone in pass-and-play) is the only one that
// runs setup/act, so hidden information never leaves it except through view().

import tictactoe from './tictactoe.js';
import spectra from './spectra.js';
import spades from './spades.js';
import hearts from './hearts.js';
import rummy from './rummy.js';

export const GAMES = [tictactoe, spectra, spades, hearts, rummy];
export const getGame = (id) => GAMES.find((g) => g.id === id);
