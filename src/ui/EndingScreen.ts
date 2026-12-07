import { ENDING_EPILOGUE_TEXT } from '../core/constants';
import type { EndingKind } from '../core/types';

export interface EndingScreenData {
  day: number;
  kind?: EndingKind | null;
  title?: string;
  epilogue?: string;
  bacillusDiscovered: boolean;
  dogEncountered: boolean;
  ruthMet: boolean;
}

export class EndingScreen {
  private readonly el: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly subtitleEl: HTMLParagraphElement;
  private readonly passageEl: HTMLDivElement;
  private readonly statsEl: HTMLDivElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly onRestart: () => void;
  private readonly boundRestart: () => void;

  private visible = false;

  constructor(parent: HTMLElement, onRestart: () => void) {
    this.onRestart = onRestart;

    this.el = document.createElement('div');
    this.el.className = 'hud-overlay hud-ending-overlay is-hidden';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', 'Eu Sou a Lenda — Desfecho');

    const card = document.createElement('div');
    card.className = 'hud-ending-card';

    const headerTag = document.createElement('div');
    headerTag.className = 'hud-ending-tag';
    headerTag.textContent = 'LOS ANGELES · MAIO DE 1976';

    this.titleEl = document.createElement('h1');
    this.titleEl.className = 'hud-ending-title';
    this.titleEl.textContent = 'EU SOU A LENDA';

    this.subtitleEl = document.createElement('p');
    this.subtitleEl.className = 'hud-ending-subtitle';
    this.subtitleEl.textContent = 'Da janela da cela, Robert Neville observa o novo mundo.';

    this.passageEl = document.createElement('div');
    this.passageEl.className = 'hud-ending-passage';

    this.statsEl = document.createElement('div');
    this.statsEl.className = 'hud-ending-stats';

    const credits = document.createElement('div');
    credits.className = 'hud-ending-credits';
    const creditLines: Array<[string, string]> = [
      ['OBRA ORIGINAL', 'I Am Legend — Richard Matheson (1954)'],
      ['CENÁRIO', 'Rua Cimarron, Compton · Los Angeles, 1976'],
      ['MOTOR', 'Excalibur.js · TypeScript · Web Audio Procedural'],
      ['CRÉDITOS', 'Projeto FSI — Adaptação de Sobrevivência Psicológica']
    ];
    for (const [role, val] of creditLines) {
      const row = document.createElement('div');
      row.className = 'hud-ending-credit-row';
      const roleSpan = document.createElement('span');
      roleSpan.className = 'hud-ending-credit-role';
      roleSpan.textContent = role;
      const valSpan = document.createElement('span');
      valSpan.textContent = val;
      row.append(roleSpan, valSpan);
      credits.appendChild(row);
    }

    this.restartBtn = document.createElement('button');
    this.restartBtn.type = 'button';
    this.restartBtn.className = 'hud-btn hud-btn-primary hud-ending-restart';
    this.restartBtn.textContent = '[REINICIAR JORNADA]';

    this.boundRestart = () => {
      this.hide();
      this.onRestart();
    };
    this.restartBtn.addEventListener('click', this.boundRestart);

    card.append(
      headerTag,
      this.titleEl,
      this.subtitleEl,
      this.passageEl,
      this.statsEl,
      credits,
      this.restartBtn
    );
    this.el.appendChild(card);
    parent.appendChild(this.el);
  }

  isOpen(): boolean {
    return this.visible;
  }

  show(data: EndingScreenData): void {
    this.visible = true;
    this.el.classList.remove('is-hidden');

    this.titleEl.textContent = data.title ? data.title.toUpperCase() : 'EU SOU A LENDA';
    this.subtitleEl.textContent =
      'Da janela da cela, Robert Neville observa os olhares da nova sociedade.';

    const epilogueText = data.epilogue || ENDING_EPILOGUE_TEXT;
    const paragraphs = [
      epilogueText,
      'Os vivos infectados aprenderam a conter o bacilo vampiris com pílulas e ergueram uma nova ordem. Para eles, o homem solitário da Rua Cimarron não era o salvador da velha humanidade — era o flagelo diurno que invadia lares em silêncio e cravava estacas em seus semelhantes.',
      '“Normalidade era um conceito de maioria, o padrão de muitos e não de um só homem. Agora o novo terror que nasce na morte, a nova superstição que entra na fortaleza inexpugnável da eternidade... Eu sou a lenda.”'
    ];

    this.passageEl.replaceChildren();
    paragraphs.forEach((text, idx) => {
      const p = document.createElement('p');
      if (idx === paragraphs.length - 1) {
        p.className = 'hud-ending-quote';
      }
      p.textContent = text;
      this.passageEl.appendChild(p);
    });

    this.statsEl.replaceChildren();
    const statItems: Array<[string, string]> = [
      ['Dias Sobrevividos', `${data.day}`],
      ['Bacilo Vampiris', data.bacillusDiscovered ? 'Isolado no microscópio' : 'Inconclusivo'],
      ['O Cão da Rua Cimarron', data.dogEncountered ? 'Companheiro encontrado' : 'Ausente'],
      ['Ruth', data.ruthMet ? 'Verdade revelada' : 'Ausente']
    ];
    for (const [label, value] of statItems) {
      const pill = document.createElement('div');
      pill.className = 'hud-ending-stat';
      const lbl = document.createElement('span');
      lbl.className = 'hud-ending-stat-label';
      lbl.textContent = label;
      const val = document.createElement('strong');
      val.textContent = value;
      pill.append(lbl, val);
      this.statsEl.appendChild(pill);
    }
  }

  hide(): void {
    this.visible = false;
    this.el.classList.add('is-hidden');
  }

  dispose(): void {
    this.restartBtn.removeEventListener('click', this.boundRestart);
    this.el.remove();
  }
}
