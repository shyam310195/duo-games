# Duo Games

Two-player games for two iPhones (or any phones), with **no internet, no
accounts, no servers and no cost**. It's a small web app you install to the
Home Screen. The two phones connect directly to each other over the local
network, and you pair them by scanning QR codes.

Games so far:

- **Board games**: Tic-Tac-Toe, **Ultimate Tic-Tac-Toe**, **Five in a Row**,
  **Connect Four**, **Reversi**, **Dots and Boxes**, **Mancala**,
  **Battleship** and **Sugar Trail** (an original candy-path race; rules below).
- **Card games**: **Spectra** (an original colour-and-number game, rules
  below), **Spades**, **Hearts**, **Rummy**, **Gin Rummy**, **Crazy Eights**,
  **Cribbage**, **War** (classic, or Tactical where you pick your card) and
  **Speed** (no turns, just be quick).

Every two-player game can be played **against each other** or **as a team
against the computer** (both phones control the same side). Spades, Hearts and
Rummy add computer players to fill the table. Every game also has a
**Pass & play** mode on a single phone; Speed has a face-to-face mode for one
phone. The computer players run on the host phone, so nobody can peek at
anyone else's cards.

### Computer levels

Pick how strong the computer is in the game menu: **Easy**, **Normal**,
**Hard** or **Super hard**. No level ever looks at cards it couldn't see; tests
check that by shuffling the hidden cards and making sure the move doesn't change.

**Super hard** plays real strategy and learns:

- *Board games* search many moves ahead (alpha-beta search with a time limit)
  and know classic play: the centre column and odd/even threats in Connect Four,
  corners, stable edges, mobility and an exact endgame in Reversi, the
  long-chain rule and double-dealing in Dots and Boxes, the "3 then 6" opening
  in Mancala, forced wins by fours and threes in Five in a Row, and trap-setting
  perfect play in Tic-Tac-Toe.
- *Card games* count cards and read what the other player has shown. In Spades
  and Hearts it imagines the unseen cards dealt many ways, plays each deal out,
  and picks the card that does best on average.
- *It learns from every finished match on the phone*, stored on the device
  (works offline): which moves from which positions won before (board games),
  where people here hide their ships and where they fire first (Battleship),
  how fast people here play (Speed), how they pick cards (Tactical War), how
  often they pair in pegging (Cribbage), whether they name the suit they hold
  (Crazy Eights), how low they get before a hand ends (Gin), whether they build
  sets or runs (Rummy), how often they shoot the moon (Hearts), and how far its
  own Spades bids tend to be off. Clearing the website data for the app in
  Safari settings makes it forget.

In computer-only test games, Super hard against Hard won 29 of 40 at Dots and
Boxes, 17 of 20 at Ultimate Tic-Tac-Toe, 9 of 12 at Reversi and Mancala, 12 of 20 at
Connect Four (2 drawn), about two thirds at Tactical War, and 56% at Gin Rummy; in Hearts it
takes about 1.7 fewer points a hand. In Cribbage, Crazy Eights, Rummy, Spectra
and Battleship it is about even with Hard against another computer: there its
edge comes from learning how people play.

Hard players in Spades, Hearts and Rummy remember which cards have been played
and who has run out of a suit. In computer-only test games (`tests/levels.test.js`),
Hard beats Normal about 70% of the time in Spades and about 57% in Rummy. In
Hearts it wins nearly half the time against three Normal players, where a
quarter would be an even share.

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

- 100 cards in four colours (Red, Green, Blue, Yellow): numbers 0–9, plus
  **⊘ Block** (opponent misses their turn), **+2** (opponent draws 2 and misses
  their turn), and colourless **✦ Prism** (play on anything, choose the colour)
  and **Prism +4** (choose the colour; opponent draws 4 and misses their turn).
- Each player gets 7 cards. Play a card that matches the top card's colour,
  number, or symbol.
- Can't (or don't want to) play? Tap the deck to draw one card. If it can be
  played you may play it or keep it and pass; if it can't, your turn ends.
- First to play their last card wins the round. Starting player alternates
  each round, and the score is kept until you leave the game.

## Sugar Trail rules

- Race along 68 coloured squares from the start mat to the sweet shop.
- 60 cards: each colour has 6 singles (go to the next square of that colour)
  and 3 doubles (go to the second one), plus 6 treat cards that take you
  straight to that treat's square, forwards or back.
- Land exactly on the start of the caramel slide or the wafer bridge and it
  carries you ahead. Land on honey and you miss your next turn.
- If there's no matching square left ahead of you, you reach the shop and win.
- **Classic**: turn over the top card and follow it. Pure luck.
  **Pick a card**: hold three cards, face up, and choose which one to play.

## Card game rules (short version)

**Spades.** Partners sit opposite each other. Each hand everyone is dealt 13
cards and bids how many tricks they expect to win (Nil = zero). Follow the suit
that was led if you can; spades are trumps and can't be led until someone has
played one. A team that makes its combined bid scores 10 per trick bid plus 1
per extra trick ("bag"); missing it loses 10 per trick bid. Every 10 bags costs
100. Nil scores +100 if that player takes no tricks, otherwise −100. First team
to 300 wins.

**Hearts.** Before each hand pick 3 cards to pass (left, right, across, then
no pass, in turn). The 2♣ leads the first trick; follow suit if you can. Each
heart you take is 1 point and the Q♠ is 13. You can't lead hearts until one has
been played, or play points on the first trick. Take all 26 points to "shoot
the moon" and everyone else gets 26 instead. When someone reaches 50 the game
ends and the lowest score wins.

**Gin Rummy.** 10 cards each. Draw from the deck or take the discard, then
discard. Melds are sets and runs (ace low). Knock when your unmelded cards
(deadwood: ace 1, faces 10) total 10 or less; zero is gin (+25). The other
player lays off cards on your melds; if they then have as little deadwood as
you, they undercut you (+25). First to 100.

**Crazy Eights.** 7 cards each. Match the top card's suit or rank; eights are
wild and you name the next suit. Can't play? Draw until you can. First out wins.

**Cribbage.** 6 cards each, 2 go to the dealer's crib, then a starter is cut.
Pegging: play cards in turn keeping a count up to 31, scoring 15s and 31s (2),
pairs (2, 6, 12), runs and the last card. Then hands and crib score 15s, pairs,
runs, flushes and the jack of the starter suit. First to 121.

**War.** Classic: flip, higher card takes both, ties go to war. Tactical: hold
5 cards and secretly pick one each battle; after 26 battles most cards wins.

**Speed.** Play cards one rank up or down from either centre card (ace links
king and 2) as fast as you can; your hand refills to 5. When nobody can play,
new centre cards are turned. First to play all their cards wins.

**Rummy.** 10 cards each with two players, 7 with three or four. On your turn
draw from the deck or take the top discard. If the deck runs out three times without anyone going out, the hand ends and whoever has the fewest points left in hand wins. Put down sets (3 or 4 of the same
rank) or runs (3+ in a row in one suit; ace is low), add single cards to any
meld on the table, then discard one card. You can't discard a card you just
picked up from the pile. The first player with no cards left wins.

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

For games with more seats or computer players, also give the game `setups`
(how many seats and which seats the two people sit in) and a `bot(state, seat)`
function that returns a legal move. Every seat that isn't a person is played by
`bot`, one move at a time with a short pause so you can follow along.
`js/games/cards.js` has a shared 52-card deck, trick-taking helpers and the
card/table drawing used by Spades, Hearts and Rummy.

Board-game computers share a search in `js/ai/search.js`; what Super hard
learns is kept by `js/ai/memory.js` and `js/ai/book.js`. Super hard for Spades,
Hearts and Rummy lives in `js/ai/cardsuper.js`, and Spectra's computer players in
`js/ai/spectrabot.js`. Newer card games share the table look in `js/games/table.js`
and `css/games.css`.

### Developing

```sh
npm start                   # serves the app at http://localhost:8080
npm test                    # game rule and computer-player tests (Node 18+)
node tests/e2e.cjs          # two browsers pair and play Tic-Tac-Toe and Spectra
node tests/e2e-cards.cjs    # two browsers play Spades, Hearts and Rummy with computers
node tests/e2e-sugartrail.cjs # Sugar Trail on two phones, one phone and against the computer
```

The e2e scripts need Playwright and `npm start` running. Adding `?fast` to the
address makes computer players move instantly, which the tests use.

Camera access requires HTTPS (or localhost), which GitHub Pages provides.

### Updating the installed app

After you push changes to `main`, bump `VERSION` in `sw.js`. Phones look for a
new version whenever the app is opened or returned to with internet. It
downloads in the background, then the app restarts itself into it. If you're
in a game or paired, that waits until you're back on the first screen.
(`node tests/e2e-update.cjs` checks this.)
