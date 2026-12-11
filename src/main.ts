import '@angular/compiler';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import '@fontsource-variable/dm-sans/wght.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import template from './game.html?raw';
import { drawIllustration } from './illustrations';
import { wordHistories } from './word-histories';
import { words } from './words';
import './styles.css';

function shuffled<T>(items: readonly T[]): T[] {
  const order = [...items];

  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }

  return order;
}

function createRounds() {
  return shuffled(words).map((word) => ({
    word,
    history: wordHistories[word.term],
    choices: shuffled([word.meaning, word.distractor]),
  }));
}

class GameComponent {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly rounds = signal(createRounds());
  readonly index = signal(0);
  readonly selected = signal<string | null>(null);
  readonly answers = signal<readonly boolean[]>([]);
  readonly currentRound = computed(() => this.rounds()[this.index()] ?? null);
  readonly score = computed(() => this.answers().filter(Boolean).length);
  readonly percentage = computed(() => {
    const count = this.answers().length;
    return count === 0 ? 0 : Math.round(this.score() * 100 / count);
  });

  constructor() {
    afterRenderEffect(() => {
      const round = this.currentRound();
      if (!round || this.selected() === null) return;

      const canvas = this.host.querySelector<HTMLCanvasElement>('.answer-illustration');
      if (canvas) drawIllustration(canvas, round.word.illustration);
    });
  }

  answer(choice: string) {
    const round = this.currentRound();
    if (!round || this.selected() !== null) return;

    this.selected.set(choice);
    this.answers.update((answers) => [...answers, choice === round.word.meaning]);
    this.focusAfterRender('#answer-feedback');
  }

  next() {
    if (this.selected() === null) return;

    this.selected.set(null);
    this.index.update((index) => index + 1);
    this.focusAfterRender('#round-heading');
  }

  restart() {
    this.rounds.set(createRounds());
    this.index.set(0);
    this.selected.set(null);
    this.answers.set([]);
    this.focusAfterRender('#round-heading');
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
