# Duo Games

Two-player games for two iPhones (or any phones), with **no internet, no
accounts, no servers and no cost**. It's a small web app you install to the
Home Screen. The two phones connect directly to each other over the local
network, and you pair them by scanning QR codes.

Games so far:

- **Tic-Tac-Toe**: three in a row.
- **Spectra**: an original colour-and-number card game. Match the top card by
  colour or symbol; first to empty their hand wins. Rules are below.

Every game also has a **Pass & play** mode on a single phone.

## 1. Put it online (once, free)

The app is plain HTML/JS with no build step, hosted for free on GitHub Pages.

1. The repository must be **public** for free Pages
   (Settings → General → Danger Zone → Change visibility).
2. Go to **Settings → Pages**.
3. Under *Build and deployment*, set **Source: Deploy from a branch**,
   **Branch: `main`**, folder **`/ (root)`**, and press **Save**.
4. After a minute the page shows your link, e.g.
   `https://shyam310195.github.io/duo-games/`.

## 2. Install on each iPhone (once, needs internet)

1. Open the link in **Safari** (not Chrome. Only Safari can install to the Home Screen
   on iPhone).
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open **Duo Games** from the Home Screen once while still online, so it
   saves itself for offline use.

From then on it opens and plays with no internet at all.

## 3. Play on two phones

1. Put both phones on the **same Wi-Fi**. No Wi-Fi? On one iPhone turn on
   **Settings → Personal Hotspot → Allow Others to Join**, and join that hotspot
   from the other phone. No mobile data is used for playing.
2. Phone A: **Play on two phones → Host a game**. Allow the camera when asked.
   A QR code appears.
3. Phone B: **Play on two phones → Join a game**, and point the camera at
   phone A's code. A reply code appears.
4. Phone A: tap **Scan reply** and scan phone B's code. You're connected.
5. Either of you picks a game. Both screens switch to it.

Keep the app open on both phones while playing. If a phone locks or you switch
apps, iOS cuts the connection. Just pair again; it only takes a few seconds.
The app keeps the screen awake during play where iOS allows it.

**If the camera won't work**, every step has **Copy code instead** and
**Paste code**, so you can send the code to the other phone another way
(for example AirDrop) and paste it.

**If the phones won't connect**: make sure both are on the same network; some
hotel or public Wi-Fi blocks devices from talking to each other, so use
Personal Hotspot instead; and start again on both phones (each code works once).

## Spectra rules

- 100 cards in four colours (Coral, Teal, Gold, Plum): numbers 0–9, plus
  **⊘ Block** (opponent misses their turn), **+2** (opponent draws 2 and misses
  their turn), and colourless **✦ Prism** (play on anything, choose the colour)
  and **Prism +4** (choose the colour; opponent draws 4 and misses their turn).
- Each player gets 7 cards. Play a card that matches the top card's colour,
  number, or symbol.
- Can't (or don't want to) play? Tap the deck to draw one card. If it can be
  played you may play it or keep it and pass; if it can't, your turn ends.
- First to play their last card wins the round. Starting player alternates
  each round, and the score is kept until you leave the game.

## How it works

- **Static PWA**: `index.html`, ES modules, no framework and no build step.
  `sw.js` caches every file so the app runs offline after the first visit.
- **Direct connection**: WebRTC data channel with no STUN/TURN servers, which
  works between devices on the same local network. The WebRTC offer/answer
  is trimmed, compressed and carried in a QR code (`js/net/signal.js`). QR codes
  are drawn with [qrcode-generator] and read from the camera with [jsQR], both
  vendored in `vendor/` so nothing loads from the internet.
- **Fair hidden cards**: the host phone runs the rules and is the only one that
  knows the deck and both hands. Each phone only ever receives its own view
  (`view()` in each game), so the guest can't see the host's cards.
- **Pass & play**: for games with hidden cards the screen is covered between
  turns until the next player taps.

[qrcode-generator]: https://github.com/kazuhikoarase/qrcode-generator
[jsQR]: https://github.com/cozmo/jsQR

### Adding a game

1. Create `js/games/<your-game>.js` exporting an object with `id`, `name`,
   `icon`, `blurb`, `secret`, `setup`, `act`, `view`, `status` and `render`.
   The contract is documented at the top of `js/games/index.js`, and
   `js/games/tictactoe.js` is a short example.
2. Add it to `GAMES` in `js/games/index.js`.
3. Add the file to `FILES` in `sw.js` and bump `VERSION` there, so installed
   phones download the new version.

Pairing, turns over the network, pass-and-play, scores and rematches are
handled by the shell (`js/app.js`, `js/match.js`), so a game only implements
its own rules and drawing.

### Developing

```sh
npm start             # serves the app at http://localhost:8080
npm test              # game rule tests (Node 18+)
node tests/e2e.cjs    # two browsers pair and play both games (needs Playwright + npm start)
```

Camera access requires HTTPS (or localhost), which GitHub Pages provides.

### Updating the installed app

After you push changes to `main`, bump `VERSION` in `sw.js`. Phones pick up
the new version the next time the app is opened with internet, and use it from
the launch after that.
