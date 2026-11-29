// Runs one game's rules on the authoritative phone and keeps the score.
export class Match {
  constructor(game, rng = Math.random) {
    this.game = game;
    this.rng = rng;
    this.scores = [0, 0];
    this.draws = 0;
    this.round = 0;
    this.starter = 0;
    this._newRound();
  }

  _newRound() {
    this.state = this.game.setup(this.starter, this.rng);
    this.round++;
    this.counted = false;
  }

  // Returns an error string, or null on success.
  act(player, action) {
    const res = this.game.act(this.state, player, action || {}, this.rng);
    if (res.error) return res.error;
    this.state = res.state;
    if (this.state.winner !== null && !this.counted) {
      this.counted = true;
      if (this.state.winner === 'draw') this.draws++;
      else this.scores[this.state.winner]++;
    }
    return null;
  }

  rematch() {
    if (this.state.winner === null) return 'Finish the round first.';
    this.starter = 1 - this.starter;
    this._newRound();
    return null;
  }

  snapshot(player) {
    return {
      gameId: this.game.id,
      view: this.game.view(this.state, player),
      scores: this.scores.slice(),
      draws: this.draws,
      round: this.round,
    };
  }
}
