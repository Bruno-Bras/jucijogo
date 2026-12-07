import { ACT_METADATA } from '../core/constants';
import type { CampaignAct } from '../core/types';

const ROMAN_NUMERALS: Record<CampaignAct, string> = {
  1: 'ATO I',
  2: 'ATO II',
  3: 'ATO III',
  4: 'ATO IV',
  5: 'ATO V'
};

export class ActTitleCard {
  private readonly el: HTMLDivElement;
  private readonly romanEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly subtitleEl: HTMLDivElement;
  private readonly epigraphEl: HTMLParagraphElement;

  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'hud-act-card is-hidden';
    this.el.setAttribute('aria-live', 'polite');

    const inner = document.createElement('div');
    inner.className = 'hud-act-card-inner';

    const ruleTop = document.createElement('div');
    ruleTop.className = 'hud-act-rule';

    this.romanEl = document.createElement('div');
    this.romanEl.className = 'hud-act-roman';

    this.titleEl = document.createElement('h2');
    this.titleEl.className = 'hud-act-title';

    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'hud-act-subtitle';

    this.epigraphEl = document.createElement('p');
    this.epigraphEl.className = 'hud-act-epigraph';

    const ruleBottom = document.createElement('div');
    ruleBottom.className = 'hud-act-rule';

    inner.append(
      ruleTop,
      this.romanEl,
      this.titleEl,
      this.subtitleEl,
      this.epigraphEl,
      ruleBottom
    );
    this.el.appendChild(inner);
    parent.appendChild(this.el);
  }

  show(
    act: CampaignAct,
    override?: { title?: string; subtitle?: string; objective?: string },
    durationMs = 4600
  ): void {
    this.clearTimers();

    const meta = ACT_METADATA[act];
    this.romanEl.textContent = ROMAN_NUMERALS[act];
    this.titleEl.textContent = override?.title ?? meta.title;
    this.subtitleEl.textContent = override?.subtitle ?? meta.subtitle;
    this.epigraphEl.textContent = override?.objective ?? meta.objective;

    this.el.classList.remove('is-hidden', 'is-fading');
    void this.el.offsetWidth;
    this.el.classList.add('is-visible');

    this.hideTimer = setTimeout(() => {
      this.el.classList.remove('is-visible');
      this.el.classList.add('is-fading');
      this.clearTimer = setTimeout(() => {
        this.el.classList.add('is-hidden');
        this.el.classList.remove('is-fading');
      }, 650);
    }, durationMs);
  }

  hide(): void {
    this.clearTimers();
    this.el.classList.add('is-hidden');
    this.el.classList.remove('is-visible', 'is-fading');
  }

  dispose(): void {
    this.clearTimers();
    this.el.remove();
  }

  private clearTimers(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.clearTimer !== null) {
      clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
  }
}
