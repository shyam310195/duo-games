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
//                                     // level: 'easy' | 'normal' | 'hard' | 'superhard'. Only
//                                     // use what that seat could know: never other hands.
//                                     // May return null in real-time games: nothing to do yet.
//   botDelay(state, level) -> ms      // pause before a computer moves, so people can follow
//   observe(prev, next, info)         // sees every move (info = { setup, level }), to learn
//   learn(state, info)                // called once when a round ends, to learn from it
//                                     // (store what's learned with js/ai/memory.js)
//   humans: [0, 0] in a setup means both people share seat 0, as a team vs the computer.
//   winner may also be an array of seats (a winning team).
//   fixedBot: 'why' on the game or on one setup replaces the skill picker, for
//                                     // computers that have no skill to set.
//   settleMs(view) -> ms              // how long the last move takes to finish on screen,
//                                     // so the celebration waits for it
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
import ultimate from './ultimate.js';
import gomoku from './gomoku.js';
import connect4 from './connect4.js';
import reversi from './reversi.js';
import dots from './dots.js';
import mancala from './mancala.js';
import battleship from './battleship.js';
import gin from './gin.js';
import crazy8 from './crazy8.js';
import cribbage from './cribbage.js';
import war from './war.js';
import speed from './speed.js';
import yacht from './yacht.js';
import backgammon from './backgammon.js';
import dominoes from './dominoes.js';
import go from './go.js';
import morris from './morris.js';
import hex from './hex.js';
import holdem from './holdem.js';
import blackjack from './blackjack.js';
import wordduel from './wordduel.js';
import hangman from './hangman.js';
import gofish from './gofish.js';
import cheat from './cheat.js';
import sugartrail from './sugartrail.js';
import { installSuperHard } from '../ai/cardsuper.js';
import { installSpectraBots } from '../ai/spectrabot.js';

installSuperHard({ spades, hearts, rummy });
installSpectraBots(spectra);

export const GAMES = [
  tictactoe, ultimate, gomoku, connect4, reversi, dots, mancala, battleship,
  backgammon, go, morris, hex, yacht, dominoes, sugartrail,
  spectra, spades, hearts, rummy, gin, crazy8, cribbage, war, speed,
  holdem, blackjack, gofish, cheat, wordduel, hangman,
];
export const getGame = (id) => GAMES.find((g) => g.id === id);
