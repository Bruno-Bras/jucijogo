# Eu Sou a Lenda — Rua Cimarron, 1976

![TypeScript](https://img.shields.io/badge/TypeScript-5.7_strict-3178C6?logo=typescript&logoColor=white)
![Excalibur.js](https://img.shields.io/badge/Excalibur.js-0.30.3-E64848)
![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-25_tests-6E9F18?logo=vitest&logoColor=white)

Jogo **2D Top-Down de sobrevivência psicológica e tática** inspirado com fidelidade no romance clássico ***Eu Sou a Lenda*** (*I Am Legend*, Richard Matheson, 1954).

Você controla **Robert Neville (36 anos)**, o último humano não infectado na **Rua Cimarron (Compton / Los Angeles, 1976)** — sem clichês dos filmes: aqui não há ação frenética de "zombie shooter", e sim rotina diurna, preparação da casa, solidão, psicologia e cerco noturno liderado por **Ben Cortman**.

---

## Mecânicas Implementadas (Vertical Slice)

### 1. Ciclo Dia/Noite, Clima e Relógio de Pulso
- **Ciclo de 24h:** 1 dia no jogo dura 10 minutos reais (`05:30–18:20` dia; `18:20–05:30` noite). À noite, com a casa totalmente trancada e sem invasores no interior, é possível dormir na cama para avançar até o amanhecer.
- **Clima dinâmico:**
  - **Céu Limpo:** visibilidade normal e barra solar ativa no HUD.
  - **Nublado:** oculta o indicador solar do HUD — o jogador passa a depender apenas do relógio de pulso para não ser surpreendido pelo anoitecer.
  - **Tempestade de Poeira:** ocorre periodicamente (a cada 4 dias), reduz a visibilidade com partículas e acelera a perda de sede ao ar livre.
- **Relógio de pulso:** precisa receber corda a cada 24h (`R` ou botão no HUD). Se expirar, os ponteiros **congelam silenciosamente** em um horário falso até receber corda novamente.

### 2. A Casa na Rua Cimarron & Vizinhança
Mapa completo em pixel art `16x16` (`48x32` tiles):
- **Casa de Robert Neville:** quarto/oficina (cama e torno/bancada), cozinha/banheiro (pia, fogão, freezer e curativos), sala/bar (vitrola de música clássica, bar de uísque, buraco de vigia e espelho da entrada), garagem com gerador a gasolina e estufa de alho nos fundos.
- **Defesa das 6 janelas:** cada janela possui integridade de tapume (`0–100`) e colares de alho que duram **3 dias**. Com alho ativo, vampiros são repelidos e atiram pedras à distância; quando o alho murcha (`0d`), eles arrancam as tábuas diretamente.
- **Porta da frente com barra de ferro:** precisa ser trancada (`E`) antes das `18:20`, ou a horda invade. O primeiro ataque frontal estilhaça o espelho da entrada.
- **Gerador elétrico:** consome gasolina continuamente (inclusive durante o sono). Se ficar sem combustível ou for sabotado com a porta da garagem aberta, as luzes apagam, a vitrola para e o **freezer desliga** — estragando as costeletas congeladas após 24h sem energia.
- **Casas vizinhas carbonizadas:** duas residências próximas exploráveis para coletar suprimentos e caçar vampiros em coma diurno.

### 3. Dois Tipos de Vampiros & Ben Cortman
- **Vivos Infectados:** vulneráveis a tiros de pistola e golpes comuns.
- **Mortos-Vivos (verdadeiros vampiros):** **imunes a balas e golpes comuns** — disparos apenas os atordoam por 3 segundos. Só morrem com **estaca de madeira durante o coma diurno** ou **exposição à luz solar** (arrastando o corpo para o sol com `F`).
- **Ben Cortman:** ex-vizinho e rival recorrente. Ronda a calçada à noite gritando provocações (*"Sai de casa, Neville!"*), drenando a sanidade de Neville e liderando a pressão psicológica do cerco.
- **Navegação por grid (`48x32`):** IA com pathfinding em grade respeitando paredes intactas, portas trancadas, carros queimados e cerca da estufa.

### 4. Sobrevivência Biológica e Psicológica
- **5 atributos (`0–100`):** Saúde, Sanidade, Fome, Sede e Energia.
- **Sanidade:** drenada à noite pelo cerco/gritos de Ben Cortman, escuridão sem gerador, corpos acumulados na calçada e tempo excessivo olhando pelo buraco de vigia.
- **Mitigação e alívio:**
  - **Música clássica na vitrola:** restaura sanidade continuamente (requer gerador ligado).
  - **Isolamento acústico:** fabricado na bancada, reduz em **75%** o dreno noturno de sanidade.
  - **Uísque:** alívio imediato (`+35 Sanidade`), mas beber mais de 2 doses à noite causa **ressaca às 10:00** no dia seguinte (perda de horas de sol, passos lentos/oscilantes e menor precisão).

### 5. HUD Analógico & Áudio Procedural
- **HUD HTML/CSS** com estética sóbria anos 70, Diário de eventos da Rua Cimarron, gaveta de inventário/crafting e persistência automática em `localStorage`.
- **Áudio procedural (Web Audio API):** vento noturno, vinil abafado de música clássica quando a vitrola e o gerador estão ligados, impacto de pedras nos tapumes, batida de estaca, tiros, barra de ferro, batimentos cardíacos com sanidade baixa e stings noturnos.

---

## Controles

| Tecla / Ação | Função |
| :--- | :--- |
| `W` `A` `S` `D` ou Setas | Mover Robert Neville |
| `Shift` | Correr (consome Energia) |
| `E` | Interagir (trancar porta, reparar/colocar alho em janelas, vitrola, pia, fogão, cama, estufa, gerador, saquear) |
| `F` | Arrastar / soltar vampiro em coma diurno para a luz do sol |
| `Espaço` ou Clique | Atacar / usar ferramenta equipada (Estaca+Martelo ou Pistola `.38`) |
| `1` / `2` / `3` | Alternar hotbar: Estaca+Martelo, Pistola `.38`, Martelo de Reparo |
| `Q` / `H` / `J` / `K` | Usar Uísque / Comida enlatada / Água / Bandagem |
| `R` | Dar corda no relógio de pulso |
| `C` | Abrir / fechar Bancada & Inventário |
| `M` | Mutar / ativar áudio |

---

## Como Rodar Localmente

Pré-requisitos: **Node.js 20+** (testado em Node `v24.22.1`) e **npm**.

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento
npm run dev
```

### Scripts Disponíveis

```bash
npm run dev        # Sobe o Vite em modo de desenvolvimento
npm test           # Executa a suíte unitária com Vitest (25 testes)
npm run typecheck  # Verifica tipagem estrita (tsc --noEmit)
npm run build      # Checa TypeScript e gera o bundle em dist/
npm run preview    # Pré-visualiza o build de produção
```

> **Nota para Windows com Controle de Aplicativo (WDAC):** o `package.json` utiliza `@rollup/wasm-node` via `overrides` para que `vitest` e `vite build` rodem sem exigir carregamento de binário nativo `.node` do Rollup.

---

## Arquitetura do Projeto

A lógica pura de sobrevivência, defesa da casa, combate e IA é totalmente desacoplada do Excalibur.js (zero imports de `excalibur` em `src/core/`, `src/systems/`, `src/ai/`, `src/combat/`, `src/ui/` e `src/audio/`):

```text
src/
├── core/
│   ├── types.ts                  # Contratos de estado (inclui Phase2HooksState)
│   ├── constants.ts              # Balanceamento, layout da Rua Cimarron e fábrica inicial
│   └── eventBus.ts               # Barramento de eventos tipado (TypedEventBus)
├── systems/                      # Simulação pura (testada no Vitest)
│   ├── TimeWeatherSystem.ts
│   ├── SurvivalSystem.ts
│   ├── HouseDefenseSystem.ts
│   └── CraftingInventorySystem.ts
├── ai/
│   └── VampireAI.ts              # FSM dos vampiros, Ben Cortman e pathfinding 48x32
├── combat/
│   └── CombatSystem.ts           # Regras vivo vs. morto-vivo, estaca, sol e linha de visão
├── assets/
│   └── assetLoader.ts            # Loader de sprites itch.io + sprites 16x16 procedurais
├── actors/
│   ├── PlayerActor.ts            # Robert Neville no Excalibur.js
│   └── VampireActor.ts           # Renderização e balões de estado dos infectados
├── scenes/
│   └── CimarronScene.ts          # Mapa jogável, iluminação dinâmica e pool de efeitos
├── ui/
│   ├── HudController.ts          # Overlay HTML/CSS, Diário e Bancada
│   └── hud.css
├── audio/
│   └── ProceduralAudio.ts        # Síntese Web Audio API
└── main.ts                       # Integração, loop principal e save em localStorage
tests/
├── systems/survivalAndDefense.test.ts
└── ai/vampireAiAndCombat.test.ts
```

---

## Assets e Créditos

Os assets em `public/assets/` utilizam pacotes gratuitos do **itch.io** em pixel art `16x16` (exibidos com `pixelArt: true` e `antialiasing: false`):

- **Personagens & Infectados:** *Hollow Creek – Survivors & Zombies (Free)* por Maltyy (`public/assets/characters/`)
- **Props & Ícones:** *Hollow Creek – Gas Station (Free)* por Maltyy (`public/assets/icons/`)
- **Exteriores (Rua, Asfalto, Calçada, Muros):** *Modern City Exteriors Lite* (`public/assets/exteriors/`)
- **Interiores:** *Modern House Tileset with a horror twist* (`public/assets/interiors/`)
- **Fallbacks procedurais integrados:** sprites icônicos do livro (colares de alho fresco/murcho, tapumes em 3 estados, barra de ferro, espelho, gerador com LED, vitrola, bancada/torno, estaca e corpos) são renderizados em `16x16` via `ex.Canvas` em `src/assets/assetLoader.ts`; HUD e SFX utilizam HTML/CSS e Web Audio API (`src/ui/` e `src/audio/`), sem dependência de arquivos externos de áudio/UI para rodar.

---

## Roadmap — Fase 2 (Hooks já preparados)

O estado do jogo já preserva hooks limpos em `phase2Hooks` (`src/core/types.ts`) para a expansão completa dos 5 atos do livro (ver [AGENTS.md](AGENTS.md)):
- **Cemitério / Cripta de Virgínia** e **Poço de Fogo de Compton**
- **Jipe Militar Willy** com viagem rápida por Los Angeles (Mercado de Inglewood, Sears, Posto, Biblioteca)
- **Pesquisa Científica:** coleta de amostras de sangue e minigame do **Microscópio** para identificar o bacilo *vampiris*
- **O Cachorro (Ato 4)** e **Ruth / A Nova Sociedade (Ato 5)**
