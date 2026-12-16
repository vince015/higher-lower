'use strict';

const API = 'https://deckofcardsapi.com/api/deck/';
const BEST_KEY = 'higherLower.best';
const DECK_SIZE = 52;
const FACE_RANKS = { JACK: 11, QUEEN: 12, KING: 13, ACE: 14 };
const RESULTS = {
  correct: 'Correct!',
  push: 'Push, same rank',
  wrong: 'Wrong, game over',
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const byId = id => document.getElementById(id);
const higher = byId('higher');
const lower = byId('lower');
const next = byId('next');
const retry = byId('retry');
const again = byId('again');

function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch (error) {
    console.warn('Best streak unavailable', error);
    return 0;
  }
}

function saveBest(score) {
  game.best = score;
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch (error) {
    console.warn('Best streak saved for this session only', error);
  }
}

const game = {
  best: loadBest(),
  deckId: null,
  currentCard: null,
  drawnRanks: [],
  remaining: 0,
  streak: 0,
  status: 'starting',
  outcome: null,
  guess: null,
  pendingDraw: null,
  retryStep: null,
};

function calculateOdds(rank, drawnRanks, remaining) {
  let higherCount = (14 - rank) * 4;
  let lowerCount = (rank - 2) * 4;
  for (const drawn of drawnRanks) {
    if (drawn > rank) higherCount--;
    if (drawn < rank) lowerCount--;
  }
  return {
    higher: higherCount * 100 / remaining,
    lower: lowerCount * 100 / remaining,
    tie: (remaining - higherCount - lowerCount) * 100 / remaining,
  };
}

function render() {
  const {currentCard, remaining, drawnRanks, outcome, status} = game;
  const odds = currentCard && remaining
    ? calculateOdds(currentCard.rank, drawnRanks, remaining)
    : null;
  const messages = {
    starting: 'Dealing the first card…',
    ready: 'Will the next card be higher or lower?',
    drawing: 'Drawing a card…',
    shuffling: 'Shuffling the deck…',
    error: 'Couldn’t deal the cards. Check your connection.',
  };
  byId('status').textContent = messages[status] || RESULTS[outcome];
  byId('status').dataset.outcome = status === 'error' ? status : outcome || '';
  byId('streak').textContent = game.streak;
  byId('best').textContent = game.best;
  byId('final').textContent = game.streak;
  byId('result').hidden = status !== 'over';
  byId('guesses').hidden = status === 'over';
  retry.hidden = status !== 'error';
  higher.disabled = lower.disabled = status !== 'ready';
  higher.classList.toggle('favored', odds && odds.higher > odds.lower);
  lower.classList.toggle('favored', odds && odds.lower > odds.higher);
  higher.querySelector('span').textContent = odds ? odds.higher.toFixed(1) + '%' : '—';
  lower.querySelector('span').textContent = odds ? odds.lower.toFixed(1) + '%' : '—';
  byId('tie').textContent = odds ? 'Tie ' + odds.tie.toFixed(1) + '%' : 'Tie —';
  byId('remaining').textContent = (game.deckId ? remaining : '—') +
    (remaining === 1 ? ' card left' : ' cards left');

  const showingPair = status === 'revealed' || status === 'over';
  next.classList.toggle('flipped', showingPair);
  next.querySelector('.back').setAttribute('aria-hidden', String(showingPair));
  if (showingPair) {
    byId('reveal').replaceChildren(currentCard.picture);
  } else {
    if (currentCard) byId('current').replaceChildren(currentCard.picture);
    else byId('current').replaceChildren();
    byId('reveal').replaceChildren();
  }
}

async function request(path) {
  const response = await fetch(API + path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Deck API ' + response.status);
  const data = await response.json();
  if (!data.success && data.remaining === 0 && path.includes('/draw/')) return data;
  if (!data.success) throw new Error(data.error || 'Deck unavailable');
  return data;
}

async function loadCard(card) {
  const rank = FACE_RANKS[card.value] || Number(card.value);
  const picture = new Image(210, 300);
  picture.alt = card.value + ' of ' + card.suit;
  picture.dataset.code = card.code;
  picture.src = card.image;
  let timer;
  try {
    await Promise.race([
      picture.decode(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Card image timed out')), 12000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  return {...card, rank, picture};
}

function score(card) {
  const delta = card.rank - game.currentCard.rank;
  if (!delta) return 'push';
  if ((delta > 0) !== (game.guess === 'higher')) return 'wrong';
  game.streak++;
  if (game.streak > game.best) {
    saveBest(game.streak);
    if (!reducedMotion.matches) {
      byId('record').animate([
        {transform: 'scale(1.18)', backgroundColor: '#ffcf7870'},
        {transform: 'scale(1)', backgroundColor: 'transparent'},
      ], 650);
    }
  }
  return 'correct';
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function reveal(card) {
  if (!reducedMotion.matches) {
    await next.animate({transform: ['rotateY(0)', 'rotateY(90deg)']}, 150).finished;
  }
  game.outcome = score(card);
  game.currentCard = card;
  game.status = 'revealed';
  render();
  if (!reducedMotion.matches) {
    await next.animate({transform: ['rotateY(90deg)', 'rotateY(180deg)']}, 150).finished;
  }
  if (game.outcome === 'wrong') {
    game.status = 'over';
    render();
    again.focus();
    return;
  }
  await pause(900);
}

// Retry the failed stage only. A decoded card is the commit point for a draw.
async function deal(step) {
  game.status = game.guess ? 'drawing' : 'starting';
  game.outcome = null;
  render();
  try {
    if (step === 'new') {
      const deck = await request('new/shuffle/?deck_count=1');
      if (!deck.deck_id || deck.remaining !== DECK_SIZE) throw new Error('Invalid deck');
      game.deckId = deck.deck_id;
      game.remaining = deck.remaining;
      step = 'draw';
    }
    if (step === 'draw') {
      const draw = await request(game.deckId + '/draw/?count=1');
      // A lost response can consume a card remotely. Rebuild a known deck
      // instead of displaying odds based on an incomplete draw history.
      if (draw.remaining !== game.remaining - 1 || !draw.cards?.[0]?.image) {
        step = 'recover';
        throw new Error('Draw history out of sync');
      }
      game.pendingDraw = draw;
      step = 'image';
    }
    if (step === 'image') {
      const card = await loadCard(game.pendingDraw.cards[0]);
      game.remaining = game.pendingDraw.remaining;
      game.pendingDraw = null;
      game.drawnRanks.push(card.rank);
      if (game.guess) {
        await reveal(card);
        if (game.status === 'over') return;
      } else {
        game.currentCard = card;
      }
      if (!game.remaining) step = 'shuffle';
    }
    if (step === 'shuffle' || step === 'recover') {
      game.status = 'shuffling';
      game.outcome = null;
      render();
      const deck = await request(game.deckId + '/shuffle/');
      if (deck.remaining !== DECK_SIZE) throw new Error('Incomplete shuffle');
      game.drawnRanks = [];
      game.remaining = deck.remaining;
      if (step === 'recover') return deal('draw');
    }
    game.status = 'ready';
    render();
    (game.guess === 'lower' ? lower : higher).focus({preventScroll: true});
  } catch (error) {
    console.warn('Deal failed', error);
    game.status = 'error';
    game.retryStep = step;
    render();
    retry.focus();
  }
}

function start() {
  Object.assign(game, {
    deckId: null, currentCard: null, drawnRanks: [], remaining: 0, streak: 0, guess: null,
  });
  deal('new');
}

function guess(direction) {
  if (game.status !== 'ready') return;
  game.guess = direction;
  deal('draw');
}

higher.addEventListener('click', () => guess('higher'));
lower.addEventListener('click', () => guess('lower'));
again.addEventListener('click', start);
retry.addEventListener('click', () => deal(game.retryStep));
byId('reset').addEventListener('click', () => {
  saveBest(0);
  render();
});
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    if (!event.repeat) guess(event.key === 'ArrowUp' ? 'higher' : 'lower');
  } else if (event.key === 'Enter' && game.status === 'over' && event.target !== byId('reset')) {
    event.preventDefault();
    if (!event.repeat) start();
  }
});

start();
