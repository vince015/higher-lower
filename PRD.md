# PRD: Higher or Lower card game

Dec 16, 2026 · @Vince

## Overview

Higher or Lower is a single-page browser game built with HTML, CSS and JavaScript. It will be demoed live at the team offsite. The player sees a card and guesses whether the next card will be higher or lower. The screen shows the odds of each guess and the player's current streak.

**Goals**

- Run a smooth live demo from one laptop on a projector, with no install or build step.
- Use the free [Deck of Cards API](https://deckofcardsapi.com/) for shuffling, drawing and card images.
- Show the odds of each guess, based on the cards left in the deck.
- Use the current streak as the score.

**Success:** someone who hasn't seen the game can understand it and play a full round on the projector within 30 seconds, without any explanation.

## Game rules

One game uses one shuffled 52-card deck. A wrong guess ends the game.

1. **Start:** the game creates a new shuffled deck and draws one card face up.
2. **Guess:** the player clicks **Higher** or **Lower**.
3. **Reveal:** the game draws the next card and compares the two cards by rank only. Suits don't matter.
4. **Result:**
   - Correct guess: the streak goes up by 1, and the new card becomes the current card.
   - Same rank (a tie): it's a push. The streak stays the same, and the new card becomes the current card.
   - Wrong guess: the game ends and shows the final streak with a **Play again** button.
5. **Deck runs out:** after all 52 cards are drawn, the game reshuffles the full deck and keeps the streak going.

**Rank order (aces high):** 2 < 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10 < J < Q < K < A. In code, J = 11, Q = 12, K = 13 and A = 14.

## Probability display

The odds are worked out from the cards still in the deck, not from a fresh deck. The game keeps its own record of every card drawn since the last shuffle, so the odds shift as cards leave the deck. That makes the numbers worth watching during the demo.

If `n` is the number of cards left and `c` is the current card's rank:

```latex
P(\text{higher}) = \frac{\#\{\text{remaining cards with rank} > c\}}{n} \qquad P(\text{lower}) = \frac{\#\{\text{remaining cards with rank} < c\}}{n} \qquad P(\text{tie}) = \frac{\#\{\text{remaining cards with rank} = c\}}{n}
```

- Each percentage appears on its own button, rounded to one decimal place (for example, Higher 62.0%).
- The tie chance appears in smaller text under the buttons.
- The button with the better odds gets a subtle highlight, so the audience can see when someone goes against the odds.
- The odds update every time a card is drawn or the deck is reshuffled.
- Example: with a full deck, the current card is a 7 and 51 cards are left. Higher is 28/51 = 54.9%, lower is 20/51 = 39.2% and a tie is 3/51 = 5.9%.

## Scoring

The score is the current streak: the number of correct guesses in a row.

- **Streak:** starts at 0, goes up by 1 for each correct guess, stays the same on a tie, and resets when a new game starts.
- **Best streak:** the highest streak so far. It's saved in the browser's `localStorage`, so it survives a page refresh during the demo. A small **Reset best** link clears it.
- When the player beats the best streak, the best-streak counter gets a short highlight.

## Deck of Cards API integration

The game uses three endpoints of the [Deck of Cards API](https://deckofcardsapi.com/). It needs no API key.

| Action | Endpoint | When |
| --- | --- | --- |
| New shuffled deck | `GET /api/deck/new/shuffle/?deck_count=1` | Game start, Play again |
| Draw one card | `GET /api/deck/{deck_id}/draw/?count=1` | First card, each guess |
| Reshuffle the full deck | `GET /api/deck/{deck_id}/shuffle/` | When `remaining` reaches 0 |

- From each drawn card, use `code`, `value` (mapped to ranks 2–14), `suit` and `image`. The `image` field is the card picture to show.
- Use the `remaining` field from each response to decide when to reshuffle and as `n` in the odds calculation.
- Disable the guess buttons while a request is in progress, so a double click can't draw two cards.
- If a request fails, show an inline error with a **Retry** button. The current streak isn't lost.
- Show the result only after the new card's image has finished loading, so the reveal and the result appear together, even on slow offsite Wi-Fi.

## UI and layout

The game uses Bulma, loaded from a CDN. Bulma needs no build step or configuration, which keeps the project to plain HTML, CSS and JavaScript. Tailwind's CDN build is meant for prototyping and needs extra setup to look good.

Everything fits on one screen with no scrolling, at 1280×720 or larger, so it reads well on a projector:

- **Header:** the game title, the **Streak** and the **Best streak**, each shown as a large Bulma `tag` or `level` item.
- **Card area:** the current card on the left and the face-down next card on the right. Each card is about 300 px tall.
- **Controls:** large **Higher** and **Lower** buttons, each showing its odds. The tie chance appears below them.
- **Status line:** "Correct!", "Push, same rank" or "Wrong, game over", in colour (green, grey or red) with an icon or word, so it doesn't rely on colour alone.
- **Game over:** a Bulma `modal` or `notification` with the final streak and a **Play again** button.

Projector rules: body text at least 20 px, high contrast, no information in light grey, and a short card-flip transition of about 300 ms. Keyboard shortcuts: ↑ for Higher, ↓ for Lower and Enter for Play again. They let the presenter play without the mouse.

## Technical constraints

The project has three files and no build step. It uses only plain JavaScript, with `fetch` and `async`/`await`.

| File | Holds |
| --- | --- |
| `index.html` | The markup and the Bulma CDN link |
| `style.css` | The card-flip transition, card sizes and projector-sized type |
| `app.js` | Game state, API calls, the odds math and keyboard handling |

- Run it by opening `index.html` directly, or from a simple local server such as `npx serve`.
- Keep the game state in one object (`deckId`, `currentCard`, `drawnRanks`, `remaining`, `streak`, `best`, `status`) and render the screen from it.
- Keep the odds calculation in its own function so it can be checked by hand with known cards.
- It must work in the current version of Chrome. Other browsers are nice to have.
- The demo needs an internet connection, both for the API and for the Bulma CDN.

## Out of scope

- A leaderboard, player names or shared high scores
- Accounts, a backend or a database
- Multiplayer or turn-taking between players
- Betting, points multipliers or difficulty levels
- Sound effects and music
- Offline mode and a mobile-specific layout
- Automated tests and deployment, since the demo runs from a local file

## Acceptance criteria

- [ ] Opening `index.html` starts a game with a new shuffled deck and one card face up, within 2 seconds on normal Wi-Fi.
- [ ] Higher and Lower each show odds that match the formula for the cards left in the deck, and the three odds add up to 100%.
- [ ] A correct guess adds 1 to the streak, a tie leaves it unchanged and a wrong guess ends the game.
- [ ] Best streak survives a page refresh, and Reset best clears it.
- [ ] After 52 draws the deck reshuffles, and the game keeps going without losing the streak.
- [ ] The buttons are disabled while a card is being drawn, so a double click draws only one card.
- [ ] A failed request shows an error with a Retry button, and the streak is kept.
- [ ] ↑, ↓ and Enter work as Higher, Lower and Play again.
- [ ] At 1280×720 the whole game fits on one screen with no scrolling, and it's readable from the back of the room.

## Assumptions to confirm

These are default choices made in this PRD. Each one is a small change if you want it another way.

| Decision | Default | Alternative |
| --- | --- | --- |
| A tie | A push: the streak stays the same | A tie counts as a loss |
| Ace | High (14) | Low (1) |
| Odds | Based on the cards left in the deck | Based on a fresh deck every time |
| Deck runs out | Reshuffle and keep the streak | End the game as a "perfect run" |
| Best streak | Saved in `localStorage` | Kept only for the current session |
| CSS framework | Bulma (CDN) | Tailwind (Play CDN) |
