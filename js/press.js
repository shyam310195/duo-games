// Touch handling for a hand of overlapping cards.
//
// With 13 cards only a thin strip of each one shows, so a plain button tap is
// easy to miss. Here a touch lifts the card under the finger, sliding along the
// hand moves the choice, and letting go plays it. Sliding down off the hand
// cancels. Taps right next to a playable card count for that card.
//
// Every move redraws the screen, which would throw away the card being touched.
// So a redraw that arrives during a touch waits until the finger lifts.

const hands = new WeakMap(); // hand element -> its options
let held = null;             // { hand, id, card, timer }
let waiting = null;          // redraw to run when the finger lifts

// Returns true if `redraw` has been put off until the finger lifts.
export function deferWhileHeld(redraw) {
  if (!held) return false;
  waiting = redraw;
  return true;
}

// Another screen has taken over: forget the touch.
export function dropHeld() {
  if (held) { clearTimeout(held.timer); held.card?.classList.remove('press'); }
  held = null;
  waiting = null;
}

const NEAR = 7;    // px of forgiveness around a playable card's strip
const BELOW = 40;  // px below the hand that cancels

function cardAt(hand, x, playable) {
  const left = hand.getBoundingClientRect().left;
  const cards = [...hand.children];
  // Resting places, ignoring any animation still running.
  const strips = cards.map((c, i) => {
    const a = left + c.offsetLeft;
    const next = cards[i + 1];
    return [a, next ? Math.min(a + c.offsetWidth, left + next.offsetLeft) : a + c.offsetWidth];
  });
  const gap = (i) => Math.max(strips[i][0] - x, x - strips[i][1], 0);
  const order = cards.map((_, i) => i).sort((a, b) => gap(a) - gap(b));
  const nearest = order[0];
  if (nearest === undefined || gap(nearest) > 20) return null;
  if (playable && !playable.includes(cards[nearest].dataset.id)) {
    const ok = order.find((i) => playable.includes(cards[i].dataset.id));
    if (ok !== undefined && gap(ok) <= NEAR) return cards[ok];
  }
  return cards[nearest];
}

function lift(card) {
  if (held.card === card) return;
  held.card?.classList.remove('press');
  held.card = card;
  if (card) {
    card.getAnimations?.().forEach((a) => a.cancel());
    card.classList.add('press');
  }
}

// opts: { playable: ids | null (null = all), select: true if taps only mark
//   cards, onTap(id) }. The hand's children are the cards, with data-id.
export function pressable(hand, opts) {
  hands.set(hand, opts);
  const move = (e) => {
    const r = hand.getBoundingClientRect();
    lift(e.clientY > r.bottom + BELOW ? null : cardAt(hand, e.clientX, opts.playable));
  };
  const mine = (e) => held && held.hand === hand && held.pointer === e.pointerId;

  hand.addEventListener('pointerdown', (e) => {
    if (held || hand.dataset.sent || e.button > 0) return;
    held = { hand, pointer: e.pointerId, card: null };
    // In case the phone never tells us the finger left.
    held.timer = setTimeout(() => finish(false), 6000);
    try { hand.setPointerCapture(e.pointerId); } catch {}
    move(e);
  });
  hand.addEventListener('pointermove', (e) => { if (mine(e)) move(e); });
  hand.addEventListener('pointerup', (e) => { if (mine(e)) { move(e); finish(true); } });
  hand.addEventListener('pointercancel', (e) => { if (mine(e)) finish(false); });
  // No click after a touch: it could land on whatever the redraw put there.
  hand.addEventListener('touchend', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // Keyboard and assistive taps arrive as clicks without a pointer.
  hand.addEventListener('click', (e) => {
    const c = e.detail === 0 && e.target.closest('[data-id]');
    if (c && !c.disabled) opts.onTap(c.dataset.id);
  });
}

function finish(tapped) {
  const { card, timer } = held;
  const redraw = waiting;
  held = waiting = null;
  clearTimeout(timer);
  const id = card?.dataset.id;
  // Catch up first: it may have become our turn while the finger was down.
  if (redraw) redraw();
  const hand = card && (redraw ? document.querySelector('.spx-hand') : card.parentElement);
  const opts = hand && hands.get(hand);
  const live = opts && [...hand.children].find((c) => c.dataset.id === id);
  if (!tapped || !live) { card?.classList.remove('press'); return; }
  if (opts.playable && !opts.playable.includes(id)) {
    card.classList.remove('press');
    if (opts.playable.length) live.animate?.([0, -5, 5, -3, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 220 });
    return;
  }
  if (opts.select) card.classList.remove('press');
  else {
    // Stay lifted until the other phone confirms, and don't send it twice.
    live.classList.add('press');
    hand.dataset.sent = '1';
    setTimeout(() => { delete hand.dataset.sent; live.classList.remove('press'); }, 700);
  }
  opts.onTap(id);
}
