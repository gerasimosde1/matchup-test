# Φλουρί 2027 · New Year's Eve party game

Open the page on the host's phone, press start, pick a name: the QR appears. Guests scan it and are in. No accounts, no install. Greek and Italian.

Seven games: quiz, closest number (trivia), most likely to, hot seat, impostor, fast fingers, vasilopita with the midnight countdown.

- `net.js`: the live connection. The host's phone holds the game; guests reach it through public MQTT relays. Messages are encrypted with a key that exists only in the invite link.
- `quiz.js`: quiz questions and their categories (each player picks one before the quiz). The first answer of each is the right one; the game shuffles them.
- `film.mp4`, `film.mp3`: the full flight, ending with 2027 smashing 2026; plays on every phone together before the first game.
- `sound.js`: sound effects.
- `index.html`: the game itself, recovered from the built prototype.
- `party.css`, `party.js`: the look (night sky, fireworks, posters, podium, reactions).
- `font4.woff2`, `font5.woff2`: Dela Gothic One (SIL Open Font License), headings.
- `av/`: the faces of the company, in the order of `FAM` in `index.html`.
