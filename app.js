const API_ROOT = "https://deckofcardsapi.com/api/deck";
const BEST_STREAK_KEY = "higher-lower-best-streak";
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const RANK_BY_VALUE = {
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  JACK: 11,
  QUEEN: 12,
  KING: 13,
  ACE: 14,
};

const savedBest = readSavedBest();
const state = {
  deckId: null,
  currentCard: null,
  drawnRanks: [],
  remaining: 0,
  streak: 0,
  best: savedBest.value,
  status: "loading",
  message: "Shuffling a fresh deck…",
  messageKind: "neutral",
  errorMessage: "",
  storageNote: savedBest.note,
  isBusy: false,
  pending: null,
  bestHighlight: false,
};

const elements = {
  streakCount: document.querySelector("#streak-count"),
  bestCount: document.querySelector("#best-count"),
  resetBest: document.querySelector("#reset-best"),
  cardsLeft: document.querySelector("#cards-left"),
  currentPlaceholder: document.querySelector("#current-placeholder"),
  currentCardImage: document.querySelector("#current-card-image"),
  higherButton: document.querySelector("#guess-higher"),
  lowerButton: document.querySelector("#guess-lower"),
  higherOdds: document.querySelector("#higher-odds"),
  lowerOdds: document.querySelector("#lower-odds"),
  tieOdds: document.querySelector("#tie-odds"),
  statusMessage: document.querySelector("#status-message"),
  errorPanel: document.querySelector("#error-panel"),
  errorMessage: document.querySelector("#error-message"),
  retryButton: document.querySelector("#retry-button"),
  gameOverPanel: document.querySelector("#game-over-panel"),
  finalStreak: document.querySelector("#final-streak"),
  playAgainButton: document.querySelector("#play-again-button"),
  storageNote: document.querySelector("#storage-note"),
};

let bestHighlightTimer = null;

function readSavedBest() {
  try {
    const storedValue = window.localStorage.getItem(BEST_STREAK_KEY);
    const value = Number(storedValue);

    return {
      value: Number.isInteger(value) && value >= 0 ? value : 0,
      note: "",
    };
  } catch {
    return {
      value: 0,
      note: "Best streak saving is unavailable in this browser.",
    };
  }
}

function saveBestStreak() {
  try {
    window.localStorage.setItem(BEST_STREAK_KEY, String(state.best));
    state.storageNote = "";
  } catch {
    state.storageNote = "Best streak saving is unavailable in this browser.";
  }
}

function formatRank(rank) {
  const faceRanks = {
    11: "Jack",
    12: "Queen",
    13: "King",
    14: "Ace",
  };

  return faceRanks[rank] || String(rank);
}

function normalizeCard(cardData) {
  if (!cardData || !cardData.code || !cardData.value || !cardData.suit || !cardData.image) {
    throw new Error("The card service returned an incomplete card. Retry to draw again.");
  }

  const value = String(cardData.value).toUpperCase();
  const rank = RANK_BY_VALUE[value];

  if (!rank) {
    throw new Error("The card service returned an unknown card rank. Retry to draw again.");
  }

  const suit = String(cardData.suit).toLowerCase();
  const suitLabel = suit.charAt(0).toUpperCase() + suit.slice(1);

  return {
    code: String(cardData.code),
    rank,
    label: `${formatRank(rank)} of ${suitLabel}`,
    image: String(cardData.image),
  };
}

function readRemaining(value) {
  const remaining = Number(value);

  if (!Number.isInteger(remaining) || remaining < 0 || remaining > 52) {
    throw new Error("The card service returned an invalid deck count. Retry to continue.");
  }

  return remaining;
}

async function requestJson(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`The card service returned HTTP ${response.status}.`);
  }

  const data = await response.json();

  if (data.success === false) {
    throw new Error(data.error || "The card service could not complete that request.");
  }

  return data;
}

async function createShuffledDeck() {
  const data = await requestJson(`${API_ROOT}/new/shuffle/?deck_count=1`);

  if (!data.deck_id) {
    throw new Error("The card service did not return a deck. Retry to start the game.");
  }

  return {
    id: String(data.deck_id),
    remaining: readRemaining(data.remaining),
  };
}

async function drawOneCard(deckId) {
  const data = await requestJson(`${API_ROOT}/${encodeURIComponent(deckId)}/draw/?count=1`);

  if (!Array.isArray(data.cards) || data.cards.length !== 1) {
    throw new Error("The card service did not return a card. Retry to draw again.");
  }

  return {
    card: normalizeCard(data.cards[0]),
    remaining: readRemaining(data.remaining),
  };
}

async function shuffleDeck(deckId) {
  const data = await requestJson(`${API_ROOT}/${encodeURIComponent(deckId)}/shuffle/`);
  return readRemaining(data.remaining);
}

function loadCardImage(imageUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;

    const finish = (callback) => {
      if (settled) {
        return;
      }

      settled = true;
      callback();
    };

    image.onload = () => finish(resolve);
    image.onerror = () => finish(() => reject(new Error("The card image could not be loaded. Retry to reveal it.")));
    image.src = imageUrl;

    if (image.complete) {
      if (image.naturalWidth > 0) {
        finish(resolve);
      } else {
        finish(() => reject(new Error("The card image could not be loaded. Retry to reveal it.")));
      }
    }
  });
}

function calculateOdds(currentRank, drawnRanks, remaining) {
  if (!Number.isInteger(remaining) || remaining <= 0) {
    return null;
  }

  const drawnByRank = new Map(RANKS.map((rank) => [rank, 0]));

  drawnRanks.forEach((rank) => {
    if (drawnByRank.has(rank)) {
      drawnByRank.set(rank, drawnByRank.get(rank) + 1);
    }
  });

  const cardsLeftByRank = RANKS.map((rank) => Math.max(0, 4 - drawnByRank.get(rank)));
  const higherCount = cardsLeftByRank
    .filter((count, index) => RANKS[index] > currentRank)
    .reduce((total, count) => total + count, 0);
  const lowerCount = cardsLeftByRank
    .filter((count, index) => RANKS[index] < currentRank)
    .reduce((total, count) => total + count, 0);
  const tieCount = cardsLeftByRank[RANKS.indexOf(currentRank)] || 0;
  const tenths = roundOddsToTenths([higherCount, lowerCount, tieCount], remaining);

  return {
    higherCount,
    lowerCount,
    tieCount,
    higher: tenths[0] / 10,
    lower: tenths[1] / 10,
    tie: tenths[2] / 10,
  };
}

function roundOddsToTenths(counts, remaining) {
  const exactTenths = counts.map((count) => (count / remaining) * 1000);
  const roundedTenths = exactTenths.map(Math.floor);
  let difference = 1000 - roundedTenths.reduce((total, value) => total + value, 0);
  const fractionalOrder = exactTenths
    .map((value, index) => ({
      index,
      fraction: value - Math.floor(value),
    }))
    .sort((left, right) => right.fraction - left.fraction);

  if (difference > 0) {
    for (let index = 0; index < difference; index += 1) {
      roundedTenths[fractionalOrder[index % fractionalOrder.length].index] += 1;
    }
  } else if (difference < 0) {
    difference = Math.abs(difference);
    fractionalOrder.reverse();

    for (let index = 0; index < difference; index += 1) {
      const targetIndex = fractionalOrder[index % fractionalOrder.length].index;
      roundedTenths[targetIndex] = Math.max(0, roundedTenths[targetIndex] - 1);
    }
  }

  return roundedTenths;
}

function formatOdds(value) {
  return `${value.toFixed(1)}%`;
}

function render() {
  const locked = state.isBusy || Boolean(state.pending) || !state.currentCard || state.status === "game-over";
  const odds = state.currentCard
    ? calculateOdds(state.currentCard.rank, state.drawnRanks, state.remaining)
    : null;

  elements.streakCount.textContent = String(state.streak);
  elements.bestCount.textContent = String(state.best);
  elements.bestCount.classList.toggle("is-celebrating", state.bestHighlight);
  elements.cardsLeft.textContent = state.deckId
    ? `${state.remaining} ${state.remaining === 1 ? "card" : "cards"} left in this deck`
    : "Connecting to the deck…";

  elements.higherButton.disabled = locked;
  elements.lowerButton.disabled = locked;
  elements.higherButton.classList.toggle("is-favored", Boolean(odds && odds.higher > odds.lower));
  elements.lowerButton.classList.toggle("is-favored", Boolean(odds && odds.lower > odds.higher));
  elements.higherOdds.textContent = odds ? formatOdds(odds.higher) : "—";
  elements.lowerOdds.textContent = odds ? formatOdds(odds.lower) : "—";
  elements.tieOdds.textContent = odds ? formatOdds(odds.tie) : "—";

  if (state.currentCard) {
    elements.currentPlaceholder.hidden = true;
    elements.currentCardImage.hidden = false;

    if (elements.currentCardImage.dataset.code !== state.currentCard.code) {
      elements.currentCardImage.src = state.currentCard.image;
      elements.currentCardImage.alt = state.currentCard.label;
      elements.currentCardImage.dataset.code = state.currentCard.code;
      elements.currentCardImage.classList.remove("is-revealing");
      window.requestAnimationFrame(() => elements.currentCardImage.classList.add("is-revealing"));
    }
  } else {
    elements.currentPlaceholder.hidden = false;
    elements.currentCardImage.hidden = true;
  }

  elements.statusMessage.textContent = state.message;
  elements.statusMessage.dataset.kind = state.messageKind;
  elements.errorPanel.hidden = state.status !== "error";
  elements.errorMessage.textContent = state.errorMessage;
  elements.gameOverPanel.hidden = state.status !== "game-over";
  elements.finalStreak.textContent = String(state.streak);
  elements.storageNote.hidden = !state.storageNote;
  elements.storageNote.textContent = state.storageNote;
}

function showRequestError(error) {
  if (error instanceof TypeError) {
    return "Could not reach the card service. Check the connection and retry.";
  }

  if (error instanceof Error && error.message) {
    return `${error.message} Your streak is safe.`;
  }

  return "Something went wrong while loading the card. Your streak is safe. Retry to continue.";
}

function setLoadingMessage(pending) {
  if (pending.kind === "startup") {
    state.message = pending.stage === "new-deck"
      ? "Shuffling a fresh deck…"
      : "Drawing your first card…";
  } else if (pending.stage === "shuffle") {
    state.message = "The deck is empty. Shuffling a fresh deck…";
  } else if (pending.stage === "commit") {
    state.message = "Finishing the reveal…";
  } else if (pending.stage === "image") {
    state.message = "Loading the next card…";
  } else {
    state.message = "Drawing the next card…";
  }

  state.messageKind = "neutral";
}

async function resumeStartup() {
  if (state.isBusy || !state.pending || state.pending.kind !== "startup") {
    return;
  }

  const pending = state.pending;
  state.isBusy = true;
  state.status = "loading";
  state.errorMessage = "";
  setLoadingMessage(pending);
  render();

  try {
    if (pending.stage === "new-deck") {
      const deck = await createShuffledDeck();
      state.deckId = deck.id;
      state.remaining = deck.remaining;
      pending.stage = "first-card";
    }

    if (pending.stage === "first-card") {
      const result = await drawOneCard(state.deckId);
      pending.card = result.card;
      pending.remaining = result.remaining;
      pending.stage = "first-image";
    }

    if (pending.stage === "first-image") {
      await loadCardImage(pending.card.image);
      state.currentCard = pending.card;
      state.drawnRanks = [pending.card.rank];
      state.remaining = pending.remaining;
      state.pending = null;
      state.status = "ready";
      state.message = "Your card is on the table. Call the next one.";
      state.messageKind = "neutral";
    }
  } catch (error) {
    state.status = "error";
    state.message = "The round is paused. Your streak is safe.";
    state.messageKind = "error";
    state.errorMessage = showRequestError(error);
  } finally {
    state.isBusy = false;
    render();
  }
}

function compareCards(guess, currentCard, nextCard) {
  if (currentCard.rank === nextCard.rank) {
    return "push";
  }

  const wentHigher = nextCard.rank > currentCard.rank;
  return (guess === "higher") === wentHigher ? "correct" : "wrong";
}

async function resumeTurn() {
  if (state.isBusy || !state.pending || state.pending.kind !== "turn") {
    return;
  }

  const pending = state.pending;
  state.isBusy = true;
  state.status = "loading";
  state.errorMessage = "";
  setLoadingMessage(pending);
  render();

  try {
    if (pending.stage === "draw") {
      const result = await drawOneCard(state.deckId);
      pending.nextCard = result.card;
      pending.remainingAfterDraw = result.remaining;
      pending.stage = "image";
    }

    if (pending.stage === "image") {
      await loadCardImage(pending.nextCard.image);
      pending.outcome = compareCards(pending.guess, pending.previousCard, pending.nextCard);
      pending.stage = pending.remainingAfterDraw === 0 && pending.outcome !== "wrong"
        ? "shuffle"
        : "commit";
    }

    if (pending.stage === "shuffle") {
      pending.remainingAfterShuffle = await shuffleDeck(state.deckId);
      pending.stage = "commit";
    }

    if (pending.stage === "commit") {
      commitTurn(pending);
    }
  } catch (error) {
    state.status = "error";
    state.message = "The round is paused. Your streak is safe.";
    state.messageKind = "error";
    state.errorMessage = showRequestError(error);
  } finally {
    state.isBusy = false;
    render();
  }
}

function commitTurn(pending) {
  const reshuffled = pending.remainingAfterDraw === 0 && pending.outcome !== "wrong";

  state.currentCard = pending.nextCard;
  if (reshuffled) {
    state.drawnRanks = [];
    state.remaining = pending.remainingAfterShuffle;
  } else {
    state.drawnRanks.push(pending.nextCard.rank);
    state.remaining = pending.remainingAfterDraw;
  }

  if (pending.outcome === "correct") {
    state.streak += 1;
    state.message = `Correct! Your streak is ${state.streak}.`;
    state.messageKind = "success";

    if (state.streak > state.best) {
      state.best = state.streak;
      saveBestStreak();
      celebrateBest();
    }
  } else if (pending.outcome === "push") {
    state.message = `Push, same rank. Your streak holds at ${state.streak}.`;
    state.messageKind = "push";
  } else {
    state.message = `Wrong, game over. Your final streak is ${state.streak}.`;
    state.messageKind = "error";
  }

  state.status = pending.outcome === "wrong" ? "game-over" : "ready";
  state.pending = null;
}

function celebrateBest() {
  state.bestHighlight = true;
  window.clearTimeout(bestHighlightTimer);
  bestHighlightTimer = window.setTimeout(() => {
    state.bestHighlight = false;
    render();
  }, 800);
}

function beginGuess(direction) {
  if (state.status !== "ready" || state.isBusy || state.pending || !state.currentCard) {
    return;
  }

  state.pending = {
    kind: "turn",
    guess: direction,
    previousCard: state.currentCard,
    nextCard: null,
    remainingAfterDraw: null,
    remainingAfterShuffle: null,
    outcome: null,
    stage: "draw",
  };

  resumeTurn();
}

function startNewGame() {
  if (state.status !== "game-over") {
    return;
  }

  window.clearTimeout(bestHighlightTimer);
  state.deckId = null;
  state.currentCard = null;
  state.drawnRanks = [];
  state.remaining = 0;
  state.streak = 0;
  state.status = "loading";
  state.message = "Shuffling a fresh deck…";
  state.messageKind = "neutral";
  state.errorMessage = "";
  state.isBusy = false;
  state.pending = {
    kind: "startup",
    stage: "new-deck",
    card: null,
    remaining: null,
  };
  state.bestHighlight = false;
  render();
  resumeStartup();
}

function retryPendingAction() {
  if (state.status !== "error" || !state.pending || state.isBusy) {
    return;
  }

  if (state.pending.kind === "startup") {
    resumeStartup();
  } else {
    resumeTurn();
  }
}

function resetBestStreak() {
  state.best = 0;
  state.bestHighlight = false;
  window.clearTimeout(bestHighlightTimer);

  try {
    window.localStorage.removeItem(BEST_STREAK_KEY);
    state.storageNote = "";
  } catch {
    state.storageNote = "Best streak was cleared for this session but could not be saved.";
  }

  render();
}

function isEditableTarget(target) {
  return target instanceof HTMLElement
    && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function handleKeyboardShortcut(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || isEditableTarget(event.target)) {
    return;
  }

  if (event.key === "ArrowUp") {
    if (state.status === "ready" && !state.pending && !state.isBusy) {
      event.preventDefault();
      beginGuess("higher");
    }

    return;
  }

  if (event.key === "ArrowDown") {
    if (state.status === "ready" && !state.pending && !state.isBusy) {
      event.preventDefault();
      beginGuess("lower");
    }

    return;
  }

  if (event.key === "Enter" && state.status === "game-over") {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const focusedGuessButton = target?.id === "guess-higher" || target?.id === "guess-lower";
    const interactiveTarget = target?.closest("button, a, input, textarea, select");

    if (!interactiveTarget || focusedGuessButton) {
      event.preventDefault();
      startNewGame();
    }
  }
}

elements.higherButton.addEventListener("click", () => beginGuess("higher"));
elements.lowerButton.addEventListener("click", () => beginGuess("lower"));
elements.retryButton.addEventListener("click", retryPendingAction);
elements.playAgainButton.addEventListener("click", startNewGame);
elements.resetBest.addEventListener("click", resetBestStreak);
document.addEventListener("keydown", handleKeyboardShortcut);

state.pending = {
  kind: "startup",
  stage: "new-deck",
  card: null,
  remaining: null,
};
render();
resumeStartup();
