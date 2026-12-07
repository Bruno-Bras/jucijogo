# Eu Sou a Lenda — Rua Cimarron, 1976

![TypeScript](https://img.shields.io/badge/TypeScript-5.7_strict-3178C6?logo=typescript&logoColor=white)
![Excalibur.js](https://img.shields.io/badge/Excalibur.js-0.30.3-E64848)
![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-39_tests-6E9F18?logo=vitest&logoColor=white)

> **Site oficial:** https://bruno-bras.github.io/jucijogo/  
> **Jogar online no navegador:** https://bruno-bras.github.io/jucijogo/play/

Jogo **2D Top-Down de sobrevivência psicológica e tática** inspirado com fidelidade no romance clássico ***Eu Sou a Lenda*** (*I Am Legend*, Richard Matheson, 1954).

Você controla **Robert Neville (36 anos)**, o último humano não infectado na **Rua Cimarron (Compton / Los Angeles, 1976)** — sem clichês dos filmes: aqui não há ação frenética de "zombie shooter", e sim rotina diurna, preparação da casa, expedições por Los Angeles, pesquisa científica, solidão, psicologia e cerco noturno liderado por **Ben Cortman**.

---

## Campanha Completa & Milestones Concluídos (1–4)

Todos os 4 milestones do projeto estão implementados e cobrem os **5 Atos** do romance:

- **Milestone 1 — Sobrevivência na Rua Cimarron:** ciclo dia/noite (`05:30–18:20` dia), clima dinâmico (céu limpo, nublado que oculta a barra solar, tempestade de poeira), relógio de pulso com corda (`R`), 6 janelas com tapumes + colares de alho (validade de 3 dias), porta da frente com barra de ferro, **porta dos fundos permanentemente selada** (reduzindo pontos cegos do cerco), espelho que estilhaça no primeiro ataque, gerador elétrico, vitrola, uísque/ressaca e IA de **Vivos Infectados vs. Mortos-Vivos** com **Ben Cortman**.
- **Milestone 2 — Jipe Willys & Mapa de Los Angeles:** **jipe militar Willys dirigível** pela Rua Cimarron (faróis com `F`, buzina com `Espaço`, abastecimento com `G`), integração com o **Mapa de Expedição de LA** (`Enter`) e **6 locais de expedição**:
  1. **Posto de Gasolina (Av. Oeste)** — combustível e galões para o jipe e gerador;
  2. **Poço de Fogo (Compton)** — descarte de corpos recolhidos da calçada para recuperar sanidade;
  3. **Mercado de Inglewood** — alimentos, água, leite condensado, uísque, alho e bandagens;
  4. **Loja Sears** — tábuas, espuma acústica, baterias, seringas e o microscópio;
  5. **Cemitério · Cripta de Virgínia** — evento narrativo do Ato 2 que desbloqueia o arraste de corpos ao sol (`F`);
  6. **Biblioteca Pública de Los Angeles** — tratados médicos para avançar na pesquisa da praga.
- **Milestone 3 — Pesquisa Científica & Microscópio:** coleta de sangue com a seringa (`4`), estudo de livros médicos e **minigame do Microscópio** na bancada (calibração de foco micrométrico e luz/diafragma em 3 estágios) para identificar e isolar o bacilo *vampiris*.
- **Milestone 4 — O Cachorro, Ruth & Final Fiel ao Livro:**
  - **Ato 4 (O Cachorro):** deixe comida ou leite na varanda sem correr nem atirar para conquistar a confiança do cão vira-lata;
  - **Ato 5 (Ruth & "Eu Sou a Lenda"):** encontro com Ruth à luz do dia, revelação pelo teste do alho, cerco da Nova Sociedade e tela final com o epílogo fiel à obra de 1954;
  - **HUD discreto:** interface concentrada nos cantos da tela com painel rápido de controles (`Tab`), diário completo (`L`) e bancada/inventário (`C`).

---

## Mecânicas Principais

### 1. Ciclo Dia/Noite, Clima e Relógio de Pulso
- **Ciclo de 24h:** 1 dia no jogo dura 10 minutos reais (`05:30–18:20` dia; `18:20–05:30` noite). À noite, com a casa trancada e sem invasores no interior, é possível dormir na cama para avançar até o amanhecer.
- **Clima dinâmico:**
  - **Céu Limpo:** visibilidade normal e barra solar ativa no HUD.
  - **Nublado:** oculta o indicador solar do HUD — o jogador passa a depender apenas do relógio de pulso para não ser surpreendido pelo anoitecer.
  - **Tempestade de Poeira:** ocorre periodicamente (a cada 4 dias), reduz a visibilidade com partículas e acelera a perda de sede ao ar livre.
- **Relógio de pulso:** precisa receber corda a cada 24h (`R` ou botão no HUD). Se expirar, os ponteiros **congelam silenciosamente** em um horário falso até receber corda novamente.

### 2. A Casa na Rua Cimarron & Vizinhança
Mapa completo em pixel art `16x16` (`48x32` tiles):
- **Casa de Robert Neville:** quarto/oficina (cama, bancada/torno e microscópio), cozinha/banheiro (pia, fogão, freezer e curativos), sala/bar (vitrola de música clássica, bar de uísque, buraco de vigia e espelho da entrada), garagem com gerador a gasolina, estufa de alho nos fundos e **Jipe Willys** estacionado junto à garagem.
- **Defesa das 6 janelas & portas:** cada janela possui integridade de tapume (`0–100`) e colares de alho que duram **3 dias**. A porta da frente exige barra de ferro (`E`) antes das `18:20`, enquanto a **porta dos fundos permanece selada**.
- **Gerador elétrico:** consome gasolina continuamente (inclusive durante o sono). Sem energia, as luzes apagam, a vitrola para e o **freezer desliga** — estragando as costeletas congeladas após 24h.
- **Casas vizinhas carbonizadas:** duas residências próximas exploráveis para coletar suprimentos e enfrentar vampiros em coma diurno.

### 3. Dois Tipos de Vampiros & Ben Cortman
- **Vivos Infectados:** vulneráveis a tiros de pistola `.38` e golpes comuns.
- **Mortos-Vivos (verdadeiros vampiros):** **imunes a balas e golpes comuns** — disparos apenas os atordoam por 3 segundos. Só morrem com **estaca de madeira durante o coma diurno** ou **exposição à luz solar** (arrastando o corpo para o sol com `F`).
- **Ben Cortman:** ex-vizinho e rival recorrente. Ronda a calçada à noite gritando provocações (*"Sai de casa, Neville!"*), drenando a sanidade de Neville.

### 4. HUD Discreto & Áudio Procedural
- **HUD HTML/CSS** com cantos limpos, `Tab` para controles/consumíveis rápidos, `L` para Diário completo da Rua Cimarron, `C` para Bancada/6 Janelas e persistência automática em `localStorage`.
- **Áudio procedural (Web Audio API):** vento noturno, vinil abafado de música clássica, impacto de pedras nos tapumes, batida de estaca, tiros, barra de ferro, buzina do jipe, batimentos cardíacos com sanidade baixa e stings noturnos.

---

## Controles

| Tecla / Ação | Função |
| :--- | :--- |
| `W` `A` `S` `D` ou Setas | Mover Robert Neville (ou dirigir o Jipe Willys) |
| `Shift` | Correr (consome Energia) |
| `E` | Interagir (trancar porta frontal, tapumes, vitrola, pia, fogão, cama, estufa, gerador, saquear, entrar/sair do Jipe) |
| `G` | Pendurar / renovar colar de alho na janela próxima (ou abastecer Jipe) |
| `F` | Arrastar / soltar vampiro em coma diurno para o sol (ou faróis do Jipe) |
| `Espaço` ou Clique | Atacar / usar ferramenta equipada (ou buzina no Jipe) |
| `Enter` | Abrir Mapa de Expedição de LA (no Jipe ou ao lado dele) |
| `1` / `2` / `3` / `4` | Alternar ferramentas: Estaca+Martelo, Pistola `.38`, Martelo de Reparo, Seringa |
| `Q` / `H` / `J` / `K` | Usar Uísque / Comida enlatada / Água / Bandagem |
| `R` | Dar corda no relógio de pulso |
| `Tab` | Abrir / fechar painel rápido de Controles & Consumíveis |
| `L` | Abrir / fechar Diário completo de eventos |
| `C` | Abrir / fechar Bancada, Inventário & painel das 6 janelas |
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
npm test           # Executa a suíte unitária com Vitest (39 testes)
npm run typecheck  # Verifica tipagem estrita (tsc --noEmit)
npm run build      # Checa TypeScript e gera o bundle em dist/
npm run preview    # Pré-visualiza o build de produção
```

> **Nota para Windows com Controle de Aplicativo (WDAC):** o `package.json` utiliza `@rollup/wasm-node` via `overrides` para que `vitest` e `vite build` rodem sem exigir carregamento de binário nativo `.node` do Rollup (também compatível com `ubuntu-latest` no GitHub Actions).

---

## Arquitetura do Projeto

A lógica pura de sobrevivência, defesa da casa, combate, IA, expedições e campanha é totalmente desacoplada do Excalibur.js (zero imports de `excalibur` em `src/core/`, `src/systems/`, `src/ai/`, `src/combat/`, `src/ui/` e `src/audio/`):

```text
.github/workflows/
└── deploy-pages.yml              # Build + testes + deploy automático no GitHub Pages
site/                             # Landing page oficial em https://bruno-bras.github.io/jucijogo/
├── index.html
├── style.css
└── images/                       # Capturas reais do gameplay
src/
├── core/
│   ├── types.ts                  # Contratos de estado da campanha e sobrevivência
│   ├── constants.ts              # Balanceamento, layout da Rua Cimarron e 6 locais de expedição
│   ├── eventBus.ts               # Barramento de eventos tipado (TypedEventBus)
│   └── saveMigration.ts          # Migração segura de saves em localStorage
├── systems/                      # Simulação pura (testada no Vitest)
│   ├── TimeWeatherSystem.ts
│   ├── SurvivalSystem.ts
│   ├── HouseDefenseSystem.ts
│   ├── CraftingInventorySystem.ts
│   ├── TravelSystem.ts           # Viagem por Los Angeles, combustível e descarte de corpos
│   ├── ResearchSystem.ts         # Livros, seringa, amostras e análise no microscópio
│   ├── CampaignSystem.ts         # Progressão dos 5 Atos e desfecho "Eu Sou a Lenda"
│   ├── DogSystem.ts              # Ato 4 — O Cachorro
│   ├── RuthSystem.ts             # Ato 5 — Ruth e cerco da Nova Sociedade
│   └── systemHelpers.ts
├── ai/
│   └── VampireAI.ts              # FSM dos vampiros, Ben Cortman e pathfinding 48x32
├── combat/
│   └── CombatSystem.ts           # Regras vivo vs. morto-vivo, estaca, sol e linha de visão
├── assets/
│   └── assetLoader.ts            # Loader de sprites itch.io + sprites 16x16 procedurais
├── actors/
│   ├── PlayerActor.ts            # Robert Neville no Excalibur.js
│   ├── VampireActor.ts           # Renderização e balões de estado dos infectados
│   ├── JeepActor.ts              # Jipe militar Willys dirigível
│   ├── DogActor.ts               # O Cachorro (Ato 4)
│   └── RuthActor.ts              # Ruth (Ato 5)
├── scenes/
│   ├── CimarronScene.ts          # Mapa principal da Rua Cimarron e iluminação dinâmica
│   ├── WorldMapScene.ts          # Mapa de expedição de Los Angeles (1976)
│   ├── ScavengeScene.ts          # Cenas exploráveis de expedição
│   └── scavenge/
├── ui/
│   ├── HudController.ts          # HUD discreto, Diário (L), Controles (Tab) e Bancada (C)
│   ├── MicroscopeModal.ts        # Minigame de análise hematológica
│   ├── ActTitleCard.ts           # Cartões de abertura dos 5 Atos
│   ├── EndingScreen.ts           # Epílogo "Eu Sou a Lenda"
│   └── hud.css
├── audio/
│   └── ProceduralAudio.ts        # Síntese Web Audio API
└── main.ts                       # Integração, loop principal e save em localStorage
tests/
├── systems/
│   ├── survivalAndDefense.test.ts
│   └── campaignAndExpedition.test.ts
└── ai/
    └── vampireAiAndCombat.test.ts
```

---

## Assets e Créditos

Os assets em `public/assets/` utilizam pacotes gratuitos do **itch.io** em pixel art `16x16` (exibidos com `pixelArt: true` e `antialiasing: false`):

- **Personagens & Infectados:** *Hollow Creek – Survivors & Zombies (Free)* por Maltyy (`public/assets/characters/`)
- **Props & Ícones:** *Hollow Creek – Gas Station (Free)* por Maltyy (`public/assets/icons/`)
- **Exteriores (Rua, Asfalto, Calçada, Muros):** *Modern City Exteriors Lite* (`public/assets/exteriors/`)
- **Interiores:** *Modern House Tileset with a horror twist* (`public/assets/interiors/`)
- **Fallbacks procedurais integrados:** sprites icônicos do livro (colares de alho fresco/murcho, tapumes em 3 estados, barra de ferro, espelho, gerador com LED, vitrola, bancada/torno, estaca, jipe Willys e corpos) são renderizados em `16x16` via `ex.Canvas` em `src/assets/assetLoader.ts`; HUD e SFX utilizam HTML/CSS e Web Audio API (`src/ui/` e `src/audio/`), sem dependência de arquivos externos de áudio/UI para rodar.
