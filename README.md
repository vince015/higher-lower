# Higher or Lower

Higher or Lower is a single-player browser card game designed for the team offsite projector. Guess whether the next card will rank higher or lower than the face-up card and see how long you can keep your streak going.

The game is specified in [PRD.md](PRD.md). The application files are planned.

## Run the game after implementation

Open `index.html` in Chrome or serve the project directory with a static web server. The game will shuffle a deck and deal the first card automatically.

The demo is designed to run without an install, build step, backend, or API key. It requires an internet connection for the card draws and images from the [Deck of Cards API](https://deckofcardsapi.com/) and for Bulma, which loads from a CDN.

## How to play

| Action | Click | Keyboard |
| --- | --- | --- |
| Guess the next card is higher | **Higher** | ↑ |
| Guess the next card is lower | **Lower** | ↓ |
| Start a new round after game over | **Play again** | Enter |

Cards are compared by rank alone, with 2 low and ace high. A correct guess adds one to your streak. A tie keeps your streak as it is. In both cases, the revealed card becomes the card you compare against on your next guess. A wrong guess ends the round and shows your final streak.

The Higher, Lower, and tie percentages come from the cards still in the deck. For example, if the first card is a 7, the odds are 54.9% higher, 39.2% lower, and 5.9% for a tie. If the deck runs out during a continuing round, the game reshuffles all 52 cards and keeps your streak going.

Your best streak is saved in the current browser. Select **Reset best** to clear it. If a card request or image load fails, select **Retry** to resume the round with your streak intact.

## Planned application files

| File | Purpose |
| --- | --- |
| `index.html` | Game markup and Bulma CDN link |
| `style.css` | Card layout, projector typography, and reveal animation |
| `app.js` | Game state, deck requests, probability calculation, rendering, and keyboard controls |

For the demo, check the game at 1280 × 720 in Chrome and use the [manual acceptance checklist](PRD.md#acceptance-criteria) to verify gameplay and layout.
