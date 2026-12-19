import '@angular/compiler';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import template from './game.html';
import { drawIllustration } from './illustrations';
import { wordHistories } from './word-histories';
import { words } from './words';

const questionsPerRound = 7;
const nextDelay = 9000;
const historyKey = 'vieux-francois.history';

const ratings = [
  { name: 'horrible', message: 'Temps de ressortir le dictionnaire !' },
  { name: 'bad', message: 'Quelques mots te résistent encore.' },
  { name: 'average', message: 'Tu tiens le bon bout.' },
  { name: 'good', message: 'Tu as l’oreille du vieux françois.' },
  { name: 'excellent', message: 'Le vieux françois n’a presque plus de secrets pour toi.' },
];

const sharePlatforms = {
  Instagram: 'https://www.instagram.com/',
  TikTok: 'https://www.tiktok.com/',
};

type SharePlatform = keyof typeof sharePlatforms;

interface GameHistory {
  completedRounds: number;
  correctAnswers: number;
}

interface WordDescription {
  term: string;
  definition: string;
}

function readHistory(): GameHistory | undefined {
  try {
    const stored = window.localStorage.getItem(historyKey);
    if (stored === null) return;

    const history = JSON.parse(stored) as GameHistory | null;
    if (history && Number.isSafeInteger(history.completedRounds) && history.completedRounds >= 0 &&
        Number.isSafeInteger(history.correctAnswers) && history.correctAnswers >= 0 &&
        history.correctAnswers <= history.completedRounds * questionsPerRound) {
      return history;
    }
  } catch {
    // A browser can deny storage. Keep the current session playable.
  }
}

function shuffled<T>(items: readonly T[]): T[] {
  const order = [...items];

  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }

  return order;
}

function createQuestions() {
  return shuffled(words).slice(0, questionsPerRound).map((word) => ({
    word,
    history: wordHistories[word.term],
    choices: shuffled([word.meaning, ...word.distractors]),
  }));
}

class GameComponent {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly history = signal(readHistory() ?? { completedRounds: 0, correctAnswers: 0 });
  private readonly tutorialDismissed = signal(false);
  private advanceTimer?: number;

  readonly page = window.location.pathname.replace(/\/$/, '');
  readonly isGame = this.page === '' || this.page === '/play';
  readonly nextDelay = nextDelay;
  readonly questions = signal(createQuestions());
  readonly index = signal(0);
  readonly selected = signal<string | null>(null);
  readonly answers = signal<readonly boolean[]>([]);
  readonly currentQuestion = computed(() => this.questions()[this.index()] ?? null);
  readonly correctInRound = computed(() => this.answers().filter(Boolean).length);
  readonly roundNumber = computed(() => this.history().completedRounds + (this.currentQuestion() ? 1 : 0));
  readonly showTutorial = computed(() => this.roundNumber() === 1 && this.index() === 0 && !this.tutorialDismissed());
  readonly questionNumber = computed(() => this.currentQuestion()
    ? this.history().completedRounds * questionsPerRound + this.index() + 1
    : this.history().completedRounds * questionsPerRound);
  readonly percentage = computed(() => {
    const history = this.history();
    const roundInProgress = this.currentQuestion() !== null;
    const answered = history.completedRounds * questionsPerRound + (roundInProgress ? this.answers().length : 0);
    const correct = history.correctAnswers + (roundInProgress ? this.correctInRound() : 0);
    return answered === 0 ? 0 : Math.round(correct * 100 / answered);
  });
  readonly rating = computed(() => ratings[Math.min(ratings.length - 1, Math.floor(this.percentage() / 20))]);

  readonly adminWords = signal<readonly WordDescription[] | null>(null);
  readonly adminLoading = signal(false);
  readonly adminError = signal('');
  readonly sharePlatform = signal<SharePlatform | null>(null);
  readonly shareStatus = signal('');
  readonly shareUrl = new URL('/play', window.location.origin).href;
  readonly shareLinks = computed(() => {
    const message = this.isGame && !this.currentQuestion()
      ? `J’ai obtenu ${this.percentage()} % de réussite à Vieux françois !`
      : 'Connaissez-vous le sens de ces vieux mots français ?';
    const url = encodeURIComponent(this.shareUrl);
    const text = encodeURIComponent(message);
    const body = encodeURIComponent(`${message}\n${this.shareUrl}`);

    return [
      { label: 'WhatsApp', url: `https://wa.me/?text=${body}` },
      { label: 'Facebook', url: `https://www.facebook.com/sharer/sharer.php?u=${url}` },
      { label: 'X', url: `https://x.com/intent/tweet?text=${text}&url=${url}` },
      { label: 'E-mail', url: `mailto:?subject=Vieux%20fran%C3%A7ois&body=${body}` },
    ];
  });
  readonly sharePlatformUrl = computed(() => {
    const platform = this.sharePlatform();
    return platform ? sharePlatforms[platform] : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => window.clearTimeout(this.advanceTimer));
    afterRenderEffect(() => {
      const question = this.currentQuestion();
      if (!question || this.selected() === null) return;

      const canvas = this.host.querySelector<HTMLCanvasElement>('.answer-illustration');
      if (canvas) drawIllustration(canvas, question.word.illustration);
    });
  }

  answer(choice: string) {
    const question = this.currentQuestion();
    if (!question || this.selected() !== null) return;

    this.dismissTutorial();
    this.selected.set(choice);
    this.answers.update((answers) => [...answers, choice === question.word.meaning]);
    this.focusAfterRender('#answer-feedback');
    this.advanceTimer = window.setTimeout(() => this.next(), nextDelay);
  }

  dismissTutorial() {
    this.tutorialDismissed.set(true);
  }

  next() {
    if (this.selected() === null) return;

    window.clearTimeout(this.advanceTimer);
    if (this.index() + 1 === this.questions().length) this.recordRound();

    this.selected.set(null);
    this.index.update((index) => index + 1);
    this.focusAfterRender('#round-heading');
  }

  restart() {
    window.clearTimeout(this.advanceTimer);
    this.questions.set(createQuestions());
    this.index.set(0);
    this.selected.set(null);
    this.answers.set([]);
    this.sharePlatform.set(null);
    this.shareStatus.set('');
    this.focusAfterRender('#round-heading');
  }

  async openAdmin(event: Event, password: string) {
    event.preventDefault();
    if (this.adminLoading()) return;

    this.adminLoading.set(true);
    this.adminError.set('');
    try {
      const response = await fetch('/api/admin/words', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (response.status === 401) {
        this.adminError.set('Mot de passe incorrect.');
      } else if (response.ok) {
        this.adminWords.set(await response.json() as WordDescription[]);
        this.focusAfterRender('#admin-heading');
      } else {
        this.adminError.set('L’administration est indisponible.');
      }
    } catch {
      this.adminError.set('L’administration est indisponible.');
    } finally {
      this.adminLoading.set(false);
    }
  }

  async shareOn(platform: SharePlatform) {
    this.shareStatus.set('');
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Vieux françois', url: this.shareUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    this.sharePlatform.set(platform);
    try {
      await navigator.clipboard.writeText(this.shareUrl);
      this.shareStatus.set('Lien copié.');
    } catch {
      this.shareStatus.set('Sélectionne le lien pour le copier.');
    }
  }

  private recordRound() {
    const previous = readHistory() ?? this.history();
    const history = {
      completedRounds: previous.completedRounds + 1,
      correctAnswers: previous.correctAnswers + this.correctInRound(),
    };
    this.history.set(history);
    try {
      window.localStorage.setItem(historyKey, JSON.stringify(history));
    } catch {
      // The in-memory history still tracks completed rounds in this tab.
    }
  }

  private focusAfterRender(selector: string) {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}

// The runtime compiler registers the root component through the metadata API.
Component({
  selector: 'vieux-francois',
  template,
  changeDetection: ChangeDetectionStrategy.OnPush,
})(GameComponent);

bootstrapApplication(GameComponent).catch(console.error);
