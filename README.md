# FocusPets Ad Quiz

Live multiplayer quiz for Elias & Filip's English presentation "Advertisements as a Non-Literary Text Type".

- **Players:** open https://focuspets-quiz.vercel.app on a phone (or scan [public/qr-code.png](public/qr-code.png)), pick a name and a pet.
- **Big screen:** open https://focuspets-quiz.vercel.app/#host and click "Open the lobby". Space = next.
- The winner gets a claim code for one month of FocusPets free.

## How it works
Phones and the big screen talk to one Vercel function, `api/game.js`, over plain HTTPS. Game state lives in a free
Upstash Redis database (connected through the Vercel Marketplace). Nothing is peer-to-peer, so it works on school Wi-Fi
and mobile data.

## Changing things
- Questions and time per question: `lib/quiz.js` (server only, so players can't see the answers).
- Texts, prize, colours, screens: `src/page.html`, then run `python3 src/build.py` to rebuild `public/index.html`.
- Deploy: `npx vercel deploy --prod`.
- Optional: set a `HOST_PIN` environment variable on Vercel to allow taking over a running game from another computer.

The root `index.html` only forwards the old GitHub Pages link to Vercel.
