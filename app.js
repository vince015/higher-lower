'use strict';

const API_ROOT = 'https://deckofcardsapi.com/api/deck';
const DECK_SIZE = 52;
const MIN_RANK = 2;
const MAX_RANK = 14;
const COPIES_PER_RANK = 4;
const PERCENT_TENTHS = 1000;
const REQUEST_TIMEOUT = 8000;
const REVEAL_DURATION = 300;
const BEST_KEY = 'higher-or-lower.best';
const FACE_RANKS = new Map([
  ['JACK', 11],
  ['QUEEN', 12],
  ['KING', 13],
  ['ACE', 14],
]);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const ui = {
  currentCard: document.getElementById('current-card'),
  nextCard: document.getElementById('next-card'),
  cardBack: document.getElementById('card-back'),
  higher: document.getElementById('higher'),
  lower: document.getElementById('lower'),
  higherOdds: document.getElementById('higher-odds'),
  lowerOdds: document.getElementById('lower-odds'),
  tieOdds: document.getElementById('tie-odds'),
  remaining: document.getElementById('cards-remaining'),
  streak: document.getElementById('streak'),
  best: document.getElementById('best-streak'),
  resetBest: document.getElementById('reset-best'),
  outcome: document.getElementById('outcome'),
  status: document.getElementById('status'),
  statusCard: document.getElementById('status-card'),
  playAgain: document.getElementById('play-again'),
  retry: document.getElementById('retry'),
};

const state = {
  deckId: null,
  currentCard: null,
  nextCard: null,
  pendingCard: null,
  drawnRanks: [],
  remaining: 0,
  streak: 0,
  best: readBest(),
  status: '',
  result: '',
  over: false,
  busy: false,
  error: '',
  retryAction: null,
};

function readBest() {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isSafeInteger(saved) && saved >= 0 ? saved : 0;
  } catch {
    // The game can still track a best streak for this page in restricted storage contexts.
    return 0;
  }
}

function saveBest() {
  try {
    if (state.best === 0) {
      localStorage.removeItem(BEST_KEY);
    } else {
      localStorage.setItem(BEST_KEY, String(state.best));
    }
  } catch {
    // Keep the in-memory best if the browser has disabled storage.
  }
}

function calculateOdds(currentRank, drawnRanks, remaining) {
  if (remaining === 0) {
    return null;
  }

  const copies = Array(MAX_RANK + 1).fill(COPIES_PER_RANK);
  for (const rank of drawnRanks) {
    copies[rank]--;
  }

  const counts = {higher: 0, lower: 0, tie: 0};
  for (let rank = MIN_RANK; rank <= MAX_RANK; rank++) {
    const outcome = rank === currentRank ? 'tie' : rank > currentRank ? 'higher' : 'lower';
    counts[outcome] += copies[rank];
  }
  const chances = Object.entries(counts).map(([outcome, count]) => {
    const scaled = count * PERCENT_TENTHS;
    return {
      outcome,
      tenths: Math.floor(scaled / remaining),
      remainder: scaled % remaining,
    };
  });
  // Give any leftover tenths to the largest remainders so the display totals 100.0%.
  const usedTenths = chances.reduce((sum, chance) => sum + chance.tenths, 0);
  chances.sort((first, second) => second.remainder - first.remainder);
  for (const chance of chances.slice(0, PERCENT_TENTHS - usedTenths)) {
    chance.tenths++;
  }
  const odds = Object.fromEntries(
      chances.map(({outcome, tenths}) => [outcome, `${(tenths / 10).toFixed(1)}%`]),
  );
  return {...odds, favored: Math.sign(counts.higher - counts.lower)};
}

function cardName(card) {
  return `${card.value.toLowerCase()} of ${card.suit.toLowerCase()}`;
}

function renderCard(element, card) {
  element.hidden = !card;
  if (card) {
    if (element.getAttribute('src') !== card.image) {
      element.src = card.image;
    }
    element.alt = cardName(card);
  }
}

function canGuess() {
  return Boolean(state.currentCard && !state.busy && !state.error && !state.over);
}

function render() {
  const odds = state.currentCard
    ? calculateOdds(state.currentCard.rank, state.drawnRanks, state.remaining)
    : null;
  const enabled = canGuess();
  ui.higher.disabled = !enabled;
  ui.lower.disabled = !enabled;
  ui.higherOdds.textContent = odds?.higher ?? '—';
  ui.lowerOdds.textContent = odds?.lower ?? '—';
  ui.tieOdds.textContent = odds?.tie ?? '—';
  ui.higher.classList.toggle('is-favored', odds?.favored === 1 && !state.over);
  ui.lower.classList.toggle('is-favored', odds?.favored === -1 && !state.over);
  const cardLabel = state.remaining === 1 ? 'card' : 'cards';
  ui.remaining.textContent = state.currentCard
    ? `${state.remaining} ${cardLabel} left`
    : 'Shuffling deck';
  renderCard(ui.currentCard, state.currentCard);
  renderCard(ui.nextCard, state.nextCard);
  ui.cardBack.hidden = Boolean(state.nextCard);
  ui.streak.textContent = state.streak;
  ui.best.textContent = state.best;
  const status = state.error || state.status;
  const revealed = state.nextCard ?? state.currentCard;
  const cardAnnouncement = revealed && !state.error && (!state.busy || state.result)
    ? ` Card: ${cardName(revealed)}.`
    : '';
  if (ui.status.textContent !== status) {
    ui.status.textContent = status;
  }
  if (ui.statusCard.textContent !== cardAnnouncement) {
    ui.statusCard.textContent = cardAnnouncement;
  }
  ui.outcome.dataset.result = state.error ? 'error' : state.result;
  ui.playAgain.hidden = !state.over;
  ui.retry.hidden = !state.error;
}

async function fetchDeck(path) {
  const response = await fetch(`${API_ROOT}/${path}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  if (!response.ok) {
    throw new Error('Deck request failed');
  }
  const data = await response.json();
  if (!Number.isInteger(data.remaining) || data.remaining < 0 || data.remaining > DECK_SIZE) {
    throw new Error('Unexpected deck response');
  }
  return data;
}

function deckPath(action) {
  return `${encodeURIComponent(state.deckId)}/${action}`;
}

async function shuffleDeck() {
  const deck = await fetchDeck(state.deckId
    ? deckPath('shuffle/')
    : 'new/shuffle/?deck_count=1');
  if (!deck.success || typeof deck.deck_id !== 'string' ||
      !deck.deck_id || deck.remaining !== DECK_SIZE) {
    throw new Error('Expected a full shuffled deck');
  }
  state.deckId = deck.deck_id;
  state.remaining = deck.remaining;
  state.drawnRanks = [];
}

async function drawCard() {
  let draw = await fetchDeck(deckPath('draw/?count=1'));
  const exhausted = draw.remaining === 0 && draw.deck_id === state.deckId && !draw.success;
  // A response can be lost after the service draws. Reconcile with a fresh full shuffle.
  if (exhausted || (draw.success && draw.remaining !== state.remaining - 1)) {
    await shuffleDeck();
    draw = await fetchDeck(deckPath('draw/?count=1'));
  }
  const card = draw.cards?.[0];
  const rank = FACE_RANKS.get(card?.value) ?? Number(card?.value);
  if (!draw.success || draw.remaining !== state.remaining - 1 ||
      !Number.isInteger(rank) || rank < MIN_RANK || rank > MAX_RANK ||
      !card.code || !card.suit || !card.image) {
    throw new Error('Unexpected card response');
  }
  return {card: {...card, rank}, remaining: draw.remaining};
}

async function loadDrawnCard(image) {
  state.pendingCard ??= await drawCard();
  const {card, remaining} = state.pendingCard;
  image.removeAttribute('src');
  image.src = card.image;
  let timeoutId;
  try {
    const deadline = new Promise((resolve, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Card image timed out')), REQUEST_TIMEOUT);
    });
    await Promise.race([image.decode(), deadline]);
  } catch (error) {
    image.removeAttribute('src');
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
  state.drawnRanks.push(card.rank);
  state.remaining = remaining;
  state.pendingCard = null;
  return card;
}

async function run(action, returnFocus) {
  if (state.busy) {
    return;
  }
  state.busy = true;
  state.error = '';
  state.retryAction = action;
  render();
  try {
    await action();
    state.retryAction = null;
  } catch {
    state.error = state.pendingCard
      ? 'The card image couldn’t load.'
      : 'The deck couldn’t be reached.';
  } finally {
    state.busy = false;
    render();
    if (document.activeElement === document.body) {
      if (state.error) {
        ui.retry.focus();
      } else if (state.over) {
        ui.playAgain.focus();
      } else {
        returnFocus?.focus();
      }
    }
  }
}

async function prepareGame() {
  if (!state.deckId) {
    await shuffleDeck();
  }
  state.currentCard = await loadDrawnCard(ui.currentCard);
  state.status = 'Will the next card be higher or lower?';
}

function startGame(returnFocus) {
  if (state.busy) {
    return;
  }
  Object.assign(state, {
    deckId: null,
    currentCard: null,
    nextCard: null,
    pendingCard: null,
    drawnRanks: [],
    remaining: 0,
    streak: 0,
    status: 'Getting the deck ready…',
    result: '',
    over: false,
  });
  void run(prepareGame, returnFocus);
}

async function revealCard() {
  if (reducedMotion.matches) {
    return;
  }
  await ui.nextCard.animate(
      [{transform: 'rotateY(-78deg)'}, {transform: 'rotateY(0)'}],
      {duration: REVEAL_DURATION, easing: 'ease-out'},
  ).finished;
}

function highlightBest() {
  if (reducedMotion.matches) {
    return;
  }
  ui.best.parentElement.animate(
      [{backgroundColor: '#58623a'}, {backgroundColor: 'var(--panel)'}],
      {duration: 650, easing: 'ease-out'},
  );
}

async function settleGuess(direction) {
  const nextCard = await loadDrawnCard(ui.nextCard);
  const comparison = Math.sign(nextCard.rank - state.currentCard.rank);
  const correct = comparison === direction;
  const newBest = correct && state.streak + 1 > state.best;

  state.nextCard = nextCard;
  if (correct) {
    state.streak++;
    if (newBest) {
      state.best = state.streak;
      saveBest();
    }
    state.status = 'Correct!';
    state.result = 'correct';
  } else if (comparison === 0) {
    state.status = 'Push, same rank';
    state.result = 'push';
  } else {
    state.status = `Wrong, game over. Final streak: ${state.streak}`;
    state.result = 'wrong';
  }

  render();
  if (newBest) {
    highlightBest();
  }
  await revealCard();

  if (state.result === 'wrong') {
    state.over = true;
    return;
  }

  state.currentCard = nextCard;
  state.nextCard = null;
  if (state.remaining === 0) {
    // The outcome is committed. Retry only the shuffle if that request fails.
    state.retryAction = shuffleDeck;
    render();
    await shuffleDeck();
  }
}

function guess(direction) {
  if (canGuess()) {
    const button = direction === 1 ? ui.higher : ui.lower;
    const returnFocus = document.activeElement === button ? button : null;
    state.status = 'Drawing the next card…';
    state.result = '';
    void run(() => settleGuess(direction), returnFocus);
  }
}

ui.higher.addEventListener('click', () => guess(1));
ui.lower.addEventListener('click', () => guess(-1));
ui.playAgain.addEventListener('click', () => startGame(ui.higher));
ui.retry.addEventListener('click', () => run(state.retryAction, ui.higher));
ui.resetBest.addEventListener('click', () => {
  state.best = 0;
  saveBest();
  render();
});

document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    if (!event.repeat) {
      guess(event.key === 'ArrowUp' ? 1 : -1);
    }
  } else if (event.key === 'Enter' && state.over && !event.repeat &&
      document.activeElement !== ui.resetBest) {
    event.preventDefault();
    startGame(ui.higher);
  }
});

startGame();
