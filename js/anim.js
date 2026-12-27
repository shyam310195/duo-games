// Motion between screens, without a framework.
//
// The app redraws a whole screen on every change. To make things move instead
// of jumping, game renderers tag elements:
//   data-k="key"      the same thing across redraws (e.g. a card id). If it was
//                     on screen before, it glides from its old spot to the new one.
//   data-o="name"     a place things can come from (the deck, a player's seat).
//   data-from="name"  if this element is new, it flies in from that place.
//   data-enter        if this element is new and has no data-from, it pops in.
// Elements that are new get a small delay per item, so a dealt hand fans out.

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const EASE = 'cubic-bezier(.2,.8,.25,1)';

export function capture(root) {
  const keys = new Map();
  const origins = new Map();
  root.querySelectorAll('[data-k]').forEach((e) => {
    const rect = e.getBoundingClientRect();
    rect.dim = e.classList.contains('dim');
    keys.set(e.dataset.k, rect);
  });
  root.querySelectorAll('[data-o]').forEach((e) => origins.set(e.dataset.o, e.getBoundingClientRect()));
  return { keys, origins };
}

// An element's own CSS transform (a playable card sits a little higher, say).
// Moves end there, so nothing jumps when the animation is over.
const ownTransform = (e) => { const t = getComputedStyle(e).transform; return t === 'none' ? '' : t; };

const offset = (from, to) => [
  from.left + from.width / 2 - (to.left + to.width / 2),
  from.top + from.height / 2 - (to.top + to.height / 2),
];

function run(e, frames, opts, onTop) {
  const a = e.animate(frames, { easing: EASE, fill: 'backwards', ...opts });
  if (onTop) {
    // Travel above the hand and the name tags, not underneath them.
    e.style.zIndex = 30;
    a.onfinish = a.oncancel = () => { e.style.zIndex = ''; };
  }
}

function glide(e, from, to, base) {
  const [dx, dy] = offset(from, to);
  const sx = to.width ? from.width / to.width : 1;
  const sy = to.height ? from.height / to.height : 1;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) return;
  run(e, [
    { transform: `translate(${dx}px, ${dy}px) ${base} scale(${sx}, ${sy})` },
    { transform: base || 'none' },
  ], { duration: 340 }, Math.hypot(dx, dy) > 60);
}

function flyIn(e, from, to, base, delay) {
  const [dx, dy] = offset(from, to);
  // Coming from another card (a pile): start at its size. Coming from a name
  // tag, which has a different shape: start small, without stretching.
  const sx = from.width / to.width, sy = from.height / to.height;
  const s = Math.abs(sx / sy - 1) < 0.25 ? sx : 0.55;
  const start = `translate(${dx}px, ${dy}px) ${base} scale(${s})`;
  run(e, [
    { transform: start, opacity: 0 },
    { opacity: 1, offset: 0.3 },
    { transform: base || 'none', opacity: 1 },
  ], { duration: 400, delay }, true);
}

function enter(e, base, delay) {
  run(e, [
    { transform: `${base} scale(.6) translateY(12px)`, opacity: 0 },
    { transform: base || 'none', opacity: 1 },
  ], { duration: 320, delay });
}

// Animate `root` from the positions recorded by capture() to where things are now.
// skip(e): true for elements something else is already moving.
export function play(root, before, skip = () => false) {
  if (!before || reduce() || !root.animate) return;
  // Measure everything first, then start the animations, so the browser lays
  // the page out once instead of once per card.
  const items = [...root.querySelectorAll('[data-k], [data-enter]')].filter((e) => !skip(e))
    .map((e) => ({ e, to: e.getBoundingClientRect(), base: ownTransform(e) }));
  let n = 0;
  const stagger = () => Math.min(n++, 14) * 45;
  for (const { e, to, base } of items) {
    const old = e.dataset.k && before.keys.get(e.dataset.k);
    const origin = e.dataset.k && e.dataset.from && before.origins.get(e.dataset.from);
    if (old) {
      glide(e, old, to, base);
      const dim = e.classList.contains('dim');
      if (dim !== old.dim) shade(e, dim);
    } else if (origin) flyIn(e, origin, to, base, stagger());
    else if (e.hasAttribute('data-enter')) enter(e, base, stagger());
  }
}

// Fade the shade over a card that can't be played (its ::after) in or out.
function shade(e, dim) {
  try { e.animate({ opacity: dim ? [0, 1] : [1, 0] }, { duration: 200, pseudoElement: '::after' }); } catch {}
}

// ----- finished tricks -----
// All four cards stay put for a moment, then gather into the winner's seat.
const HOLD = 850;
const GATHER = 380;
export const TRICK_MS = HOLD + GATHER;

// How long ago a finished trick was first shown. Redraws of the same trick
// carry on from there instead of starting over.
let clock = { sig: null, at: 0 };
export function trickAge(sig) {
  if (clock.sig !== sig) clock = { sig, at: performance.now() };
  return performance.now() - clock.at;
}

function gather(cards, target, opts) {
  if (!cards.length || !cards[0].animate) return;
  const t = target.getBoundingClientRect();
  const moves = cards.map((c) => offset(t, c.getBoundingClientRect()));
  return cards.map((c, i) => c.animate([
    { transform: 'none', opacity: 1 },
    { opacity: 1, offset: 0.6 },
    { transform: `translate(${moves[i][0]}px, ${moves[i][1]}px) scale(.45)`, opacity: 0 },
  ], { easing: 'cubic-bezier(.5,0,.75,.6)', fill: 'forwards', ...opts }));
}

export function sweep(cards, target, age = 0) {
  if (reduce() || !target) return;
  gather(cards, target, { duration: GATHER, delay: HOLD - age });
}

// The next card can be played before the last trick has been gathered. Take a
// copy of the trick before the redraw; the function returned sends it on its way.
export function leftovers(cards) {
  if (reduce() || !cards.length) return () => {};
  const layer = document.createElement('div');
  layer.className = 'trick ghosts';
  layer.setAttribute('aria-hidden', 'true');
  for (const c of cards) {
    const r = c.getBoundingClientRect();
    const copy = c.cloneNode(true);
    delete copy.dataset.k;
    copy.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;right:auto;bottom:auto`;
    layer.append(copy);
  }
  return (target) => {
    if (!target) return;
    document.body.append(layer);
    gather([...layer.children], target, { duration: 260 });
    setTimeout(() => layer.remove(), 280);
  };
}
