// Turns a WebRTC session description into a short text code (and back),
// small enough to fit comfortably in a QR code.
//
// 1. Drop SDP lines a data-channel-only connection does not need.
// 2. Compress with deflate-raw where the browser supports it.
// 3. base64url encode, with a short prefix saying how it was packed.

const KEEP = [
  'v=', 'o=', 's=', 't=', 'm=', 'c=',
  'a=group:', 'a=msid-semantic', 'a=ice-ufrag:', 'a=ice-pwd:', 'a=ice-options:',
  'a=fingerprint:', 'a=setup:', 'a=mid:', 'a=sctp-port:', 'a=max-message-size:',
  'a=candidate:', 'a=end-of-candidates',
];

export function slimSdp(sdp) {
  return sdp
    .split(/\r?\n/)
    .filter((line) => line && KEEP.some((k) => line.startsWith(k)))
    // TCP candidates are useless without a server and make the code bigger.
    .filter((line) => !(line.startsWith('a=candidate:') && / tcp /i.test(line)))
    .join('\r\n') + '\r\n';
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

const canCompress = typeof CompressionStream === 'function' && (() => {
  try { new CompressionStream('deflate-raw'); return true; } catch { return false; }
})();

// type: 'offer' | 'answer'
export async function encodeSignal({ type, sdp }) {
  const t = type === 'offer' ? 'O' : 'A';
  const raw = enc.encode(slimSdp(sdp));
  if (canCompress) {
    return `DG1${t}` + toB64url(await pipe(raw, new CompressionStream('deflate-raw')));
  }
  return `DG0${t}` + toB64url(raw);
}

export async function decodeSignal(code) {
  code = String(code || '').trim().replace(/\s+/g, '');
  const m = /^DG([01])([OA])(.+)$/.exec(code);
  if (!m) throw new Error('That does not look like a Duo Games code.');
  const type = m[2] === 'O' ? 'offer' : 'answer';
  let bytes = fromB64url(m[3]);
  if (m[1] === '1') {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('This browser is too old to read that code. Please update iOS.');
    }
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  }
  return { type, sdp: dec.decode(bytes) };
}
