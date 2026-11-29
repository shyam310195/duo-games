// Peer-to-peer link between two phones using a WebRTC data channel.
// No servers at all: there are no STUN/TURN servers, so both phones must be
// on the same local network (same Wi-Fi, or one phone's Personal Hotspot).
// The offer/answer is carried by QR code (see signal.js / qr.js).

import { encodeSignal, decodeSignal } from './signal.js';

const ICE_WAIT_MS = 4000;
const HEARTBEAT_MS = 2000;
const TIMEOUT_MS = 9000;

function waitForIce(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      pc.removeEventListener('icecandidate', onCand);
      resolve();
    };
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    const onCand = (e) => { if (!e.candidate) done(); };
    const timer = setTimeout(done, ICE_WAIT_MS);
    pc.addEventListener('icegatheringstatechange', check);
    pc.addEventListener('icecandidate', onCand);
  });
}

export class Peer extends EventTarget {
  constructor(role) {
    super();
    this.role = role; // 'host' | 'guest'
    this.open = false;
    this.closed = false;
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.pc.addEventListener('connectionstatechange', () => {
      const s = this.pc.connectionState;
      if (s === 'failed' || s === 'closed') this._lost(`connection ${s}`);
    });
    if (role === 'host') {
      this._bind(this.pc.createDataChannel('duo', { ordered: true }));
    } else {
      this.pc.addEventListener('datachannel', (e) => this._bind(e.channel));
    }
  }

  _bind(dc) {
    this.dc = dc;
    dc.addEventListener('open', () => {
      this.open = true;
      this._lastSeen = Date.now();
      this._hb = setInterval(() => this._beat(), HEARTBEAT_MS);
      this.dispatchEvent(new Event('open'));
    });
    dc.addEventListener('close', () => this._lost('channel closed'));
    dc.addEventListener('message', (e) => {
      this._lastSeen = Date.now();
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.t === 'ping') return;
      this.dispatchEvent(new CustomEvent('message', { detail: msg }));
    });
  }

  _beat() {
    if (Date.now() - this._lastSeen > TIMEOUT_MS) return this._lost('timed out');
    this.send({ t: 'ping' });
  }

  _lost(reason) {
    if (this.closed) return;
    const wasOpen = this.open;
    this.closed = true;
    this.open = false;
    clearInterval(this._hb);
    try { this.pc.close(); } catch {}
    if (wasOpen) this.dispatchEvent(new CustomEvent('lost', { detail: reason }));
  }

  close() {
    this.open && this.send({ t: 'bye' });
    this.open = false; // suppress 'lost' for a deliberate close
    this._lost('closed');
  }

  send(msg) {
    if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(msg));
  }

  // Host: step 1. Returns the code to show as a QR.
  async createOffer() {
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await waitForIce(this.pc);
    return encodeSignal(this.pc.localDescription);
  }

  // Guest: takes host's code, returns the reply code to show as a QR.
  async acceptOffer(code) {
    const desc = await decodeSignal(code);
    if (desc.type !== 'offer') throw new Error('That is a reply code. Scan the code on the host phone instead.');
    await this.pc.setRemoteDescription(desc);
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await waitForIce(this.pc);
    return encodeSignal(this.pc.localDescription);
  }

  // Host: step 2. Takes the guest's reply code.
  async acceptAnswer(code) {
    const desc = await decodeSignal(code);
    if (desc.type !== 'answer') throw new Error('That is a host code. Scan the reply code on your partner\'s phone.');
    await this.pc.setRemoteDescription(desc);
  }
}
