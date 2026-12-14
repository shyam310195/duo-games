// Runs one game's rules on the authoritative phone and keeps the score.
// Seats: a game is played by `setup.seats` seats. The two people sit at
// `setup.humans[0]` (host / player 1) and `setup.humans[1]` (guest / player 2);
// any other seat is a computer player driven by the game's bot().
export const DUO = { id: 'duo', seats: 2, humans: [0, 1] };

export class Match {
  constructor(game, setup = null, rng = Math.random, level = 'normal', bestOf = 0) {
    this.game = game;
    // 0 = keep playing rounds with a running score; 3 or 5 = a best-of match.
    this.bestOf = [3, 5].includes(bestOf) ? bestOf : 0;
    this.level = level; // computer players: 'easy' | 'normal' | 'hard' | 'superhard'
    this.setup = setup || (game.setups && game.setups[0]) || DUO;
    this.rng = rng;
    this.scores = [0, 0];
    this.draws = 0;
    this.botWins = 0;
    this.round = 0;
    this.starter = 0;
    this._newRound();
  }

  get humans() { return this.setup.humans; }
  // Both people share one seat, teamed up against the computer.
  get team() { return this.humans[0] === this.humans[1]; }
  isBot(seat) { return !this.humans.includes(seat); }

  _newRound() {
    this.state = this.game.setup(this.starter, this.rng, this.setup);
    this.round++;
    this.counted = false;
  }

  won(seat) {
    const w = this.state.winner;
    return Array.isArray(w) ? w.includes(seat) : w === seat;
  }

  // Returns an error string, or null on success.
  act(seat, action) {
    const res = this.game.act(this.state, seat, action || {}, this.rng);
    if (res.error) return res.error;
    const prev = this.state;
    this.state = res.state;
    // Games may watch every move and learn from finished rounds (stored on
    // this phone; see js/ai/memory.js). Learning must never break a game.
    const info = { setup: this.setup, level: this.level };
    if (this.game.observe) try { this.game.observe(prev, this.state, info); } catch (e) { console.warn(e); }
    if (this.state.winner !== null && !this.counted) {
      this.counted = true;
      if (this.game.learn) try { this.game.learn(this.state, info); } catch (e) { console.warn(e); }
      if (this.state.winner === 'draw') this.draws++;
      else {
        let any = false;
        this.humans.forEach((seat2, i) => { if (this.won(seat2)) { this.scores[i]++; any = true; } });
        if (!any) this.botWins++;
      }
    }
    return null;
  }

  // Wins needed to take a best-of match (null when there is no match length).
  get target() { return this.bestOf ? Math.ceil(this.bestOf / 2) : null; }

  // Who took the best-of match: 0 or 1 (a person), 'bot', or null if still going.
  get matchWinner() {
    const t = this.target;
    if (!t || this.state.winner === null) return null;
    if (this.scores[0] >= t) return 0;
    if (this.scores[1] >= t) return 1;
    if (this.botWins >= t) return 'bot';
    return null;
  }

  // Is a computer player due to move?
  botTurn() {
    return this.state.winner === null && this.isBot(this.state.turn) && typeof this.game.bot === 'function';
  }

  // Returns false if the computer had nothing to do yet (real-time games).
  botStep() {
    if (!this.botTurn()) return false;
    const seat = this.state.turn;
    const a = this.game.bot(this.state, seat, this.rng, this.level);
    if (a == null) return false;
    const err = this.act(seat, a);
    if (err) throw new Error(`${this.game.id} bot at seat ${seat}: ${err}`);
    return true;
  }

  rematch() {
    if (this.state.winner === null) return 'Finish the round first.';
    if (this.matchWinner !== null) {
      // The match is decided: start a fresh one.
      this.scores = [0, 0];
      this.draws = 0;
      this.botWins = 0;
      this.round = 0;
    }
    this.starter = 1 - this.starter;
    this._newRound();
    return null;
  }

  // What a seat may see. `player` is a seat number.
  snapshot(seat) {
    return {
      gameId: this.game.id,
      setupId: this.setup.id,
      level: this.level,
      seats: this.setup.seats,
      humans: this.humans,
      me: seat,
      view: this.game.view(this.state, seat),
      scores: this.scores.slice(),
      draws: this.draws,
      botWins: this.botWins,
      team: this.team,
      round: this.round,
      bestOf: this.bestOf,
      matchWinner: this.matchWinner,
    };
  }
}
