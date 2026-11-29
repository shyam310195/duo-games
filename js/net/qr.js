// Draw QR codes and read them with the camera, all offline.
import qrcode from '../../vendor/qrcode.mjs';

export function drawQR(canvas, text) {
  const qr = qrcode(0, 'L');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const scale = Math.max(4, Math.floor(720 / (n + quiet * 2)));
  const size = (n + quiet * 2) * scale;
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) g.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
  }
}

let jsQRReady;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  jsQRReady ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../../vendor/jsQR.js', import.meta.url).href;
    s.onload = () => resolve(window.jsQR);
    s.onerror = () => reject(new Error('Could not load the QR reader.'));
    document.head.appendChild(s);
  });
  return jsQRReady;
}

// Starts the rear camera in `video`, resolves with the first QR text that
// passes `accept(text)`. Call stop() to cancel.
export function scanQR(video, accept = () => true) {
  let stream, timer, stopped = false;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    stream && stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };

  const result = (async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera is not available here. Use "Paste code" instead.');
    }
    const jsQR = await loadJsQR();
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (stopped) { stop(); throw new Error('cancelled'); }
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.srcObject = stream;
    await video.play().catch(() => {});

    return new Promise((resolve) => {
      const tick = () => {
        if (stopped) return;
        const w = video.videoWidth, h = video.videoHeight;
        if (w && h) {
          const scale = Math.min(1, 800 / Math.max(w, h));
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          g.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = g.getImageData(0, 0, canvas.width, canvas.height);
          const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (hit && hit.data && accept(hit.data)) { stop(); return resolve(hit.data); }
        }
        timer = setTimeout(tick, 120);
      };
      tick();
    });
  })();

  return { result, stop };
}
