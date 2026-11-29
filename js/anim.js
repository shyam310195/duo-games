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

export function capture(root) {
  const keys = new Map();
  const origins = new Map();
  root.querySelectorAll('[data-k]').forEach((e) => keys.set(e.dataset.k, e.getBoundingClientRect()));
  root.querySelectorAll('[data-o]').forEach((e) => origins.set(e.dataset.o, e.getBoundingClientRect()));
  return { keys, origins };
}

function fly(e, from, to, { delay = 0, duration = 380, fade = false } = {}) {
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sx = to.width ? from.width / to.width : 1;
  const sy = to.height ? from.height / to.height : 1;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) return;
  e.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: fade ? 0 : 1 },
    { transform: 'none', opacity: 1 },
  ], { duration, delay, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
}

// Animate `root` from the positions recorded by capture() to where things are now.
export function play(root, before) {
  if (!before || reduce() || !root.animate) return;
  let n = 0;
  const stagger = () => Math.min(n++, 14) * 45;
  root.querySelectorAll('[data-k]').forEach((e) => {
    const to = e.getBoundingClientRect();
    const old = before.keys.get(e.dataset.k);
    if (old) return fly(e, old, to);
    const origin = e.dataset.from && before.origins.get(e.dataset.from);
    if (origin) return fly(e, origin, to, { delay: stagger(), duration: 460 });
    if (e.hasAttribute('data-enter')) enter(e, stagger());
  });
  root.querySelectorAll('[data-enter]:not([data-k])').forEach((e) => enter(e, stagger()));
}

function enter(e, delay) {
  e.animate([
    { transform: 'scale(.6) translateY(12px)', opacity: 0 },
    { transform: 'none', opacity: 1 },
  ], { duration: 320, delay, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
}

// A finished trick drifts toward the seat that won it.
export function sweep(cards, target, delay = 650) {
  if (reduce() || !target || !cards.length || !cards[0].animate) return;
  const t = target.getBoundingClientRect();
  for (const c of cards) {
    const r = c.getBoundingClientRect();
    const dx = (t.left + t.width / 2 - (r.left + r.width / 2)) * 0.55;
    const dy = (t.top + t.height / 2 - (r.top + r.height / 2)) * 0.55;
    c.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(.7)`, opacity: 0.35 },
    ], { duration: 450, delay, easing: 'ease-in', fill: 'forwards' });
  }
}
