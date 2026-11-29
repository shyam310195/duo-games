// Runs one game's rules on the authoritative phone and keeps the score.
// Seats: a game is played by `setup.seats` seats. The two people sit at
// `setup.humans[0]` (host / player 1) and `setup.humans[1]` (guest / player 2);
// any other seat is a computer player driven by the game's bot().
export const DUO = { id: 'duo', seats: 2, humans: [0, 1] };

export class Match {
  constructor(game, setup = null, rng = Math.random, level = 'normal') {
    this.game = game;
    this.level = level; // computer players: 'easy' | 'normal' | 'hard'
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
    this.state = res.state;
    if (this.state.winner !== null && !this.counted) {
      this.counted = true;
      if (this.state.winner === 'draw') this.draws++;
      else {
        let any = false;
        this.humans.forEach((seat2, i) => { if (this.won(seat2)) { this.scores[i]++; any = true; } });
        if (!any) this.botWins++;
      }
    }
    return null;
  }

  // Is a computer player due to move?
  botTurn() {
    return this.state.winner === null && this.isBot(this.state.turn) && typeof this.game.bot === 'function';
  }

  botStep() {
    if (!this.botTurn()) return false;
    const seat = this.state.turn;
    const err = this.act(seat, this.game.bot(this.state, seat, this.rng, this.level));
    if (err) throw new Error(`${this.game.id} bot at seat ${seat}: ${err}`);
    return true;
  }

  rematch() {
    if (this.state.winner === null) return 'Finish the round first.';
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
      round: this.round,
    };
  }
}
