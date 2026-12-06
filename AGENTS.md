# AGENTS.md — Projeto: "EU SOU A LENDA" (Top-Down Survival)

> **Propósito deste documento:** Este arquivo é a fonte única de verdade (Single Source of Truth) para agentes de IA (**Antigravity**, **Codex**, etc.) desenvolverem um jogo 2D Top-Down de sobrevivência psicológica e tática, **100% fiel ao livro *Eu Sou a Lenda* (Richard Matheson, 1954)**.

---

## 1. Recomendação de Framework & Stack Técnica

### Framework Escolhido: **Excalibur.js (v0.30+) + TypeScript + Vite**

**Por que Excalibur.js em vez de Godot para este projeto?**

1. **Code-First (Amigável para Agentes de IA):** Diferente da Godot (que depende de arquivos `.tscn`, `.tres`, UIDs internos e configuração no editor visual), o Excalibur.js é 100% TypeScript. Agentes de código conseguem criar, refatorar, testar e manter toda a arquitetura sem corromper cenas.
2. **Manutenção e Tipagem Forte:** Com TypeScript estrito, sistemas complexos de sobrevivência (inventário, ciclo dia/noite, estados de infectados, pesquisa científica) ficam modulares e fáceis de depurar.
3. **Renderização Pixel-Perfect 16x16:** Suporte nativo a `pixelArt: true`, `ImageSource`, `SpriteSheet`, `TileMap`, `Camera` com zoom inteiro e shaders/canvas para iluminação noturna e tempestades de poeira.
4. **Zero Dependências Pesadas:** Roda direto no navegador via Vite (`npm run dev`), facilitando testes rápidos a cada iteração.

### Stack Obrigatória

* **Engine:** `excalibur` (última versão estável)
* **Linguagem:** TypeScript (`strict: true`)
* **Bundler:** Vite
* **UI/HUD:** Híbrido — Canvas do Excalibur para o mundo + **Overlay HTML/CSS pixel-art** (usando os sprites de UI do itch.io) para inventário, relógio, bancada de crafting e microscópio, garantindo responsividade e código limpo.
* **Persistência:** `localStorage` (JSON serializado para Save/Load automático ao dormir).

---

## 2. Identidade Visual & Assets Gratuitos (Exclusivamente itch.io + Procedural)

> **Regra de Ouro:** Todos os assets gráficos externos DEVEM ser na escala **16x16** (exibidos com zoom `3x` ou `4x` e `pixelArt: true` para nitidez absoluta). O que não existir nos packs abaixo deve ser desenhado proceduralmente via `ex.Canvas` mantendo a paleta sombria de 1976 (tons dessaturados, sépia/cinza de dia, azul-escuro/preto à noite).

### Pacotes Gratuitos do itch.io (Download e pasta `public/assets/`)

| Categoria | Pacote no itch.io | URL Oficial | Uso no Jogo |
| :--- | :--- | :--- | :--- |
| **Ruas, Posto, Sobrevivente, Infectados & Ícones** | **Hollow Creek – Gas Station (FREE)** *(by Maltyy)* | `https://maltyy.itch.io/hollow-creek-gas-station` | Sprite do Robert Neville (4 direções), infectados (walk/attack/death), asfalto, calçadas, posto de gasolina (abastecer o jipe), ícones de comida, água, pistola, munição, gasolina, lanterna. |
| **HUD, Inventário, Barras & Fonte** | **Hollow Creek – UI Kit (FREE)** *(by Maltyy)* | `https://maltyy.itch.io/hollow-creek-ui-kit` | Barras de Saúde/Sanidade/Fome/Energia, hotbar, slots de inventário, minimapa, prompts de tecla (`E`, `F`, `R`), fonte bitmap pixelada (`font_map.json`). |
| **Interior da Casa (Rua Cimarron)** | **Modern Interiors - RPG Tileset \[16X16\] (Free v2.2)** *(by LimeZu)* | `https://limezu.itch.io/moderninteriors` | Pisos, paredes, sala de estar (sofá, bar, toca-discos), cozinha (pia, fogão, freezer), quarto/oficina de Neville, banheiro. |
| **Áudio & Horror Psicológico** | **Creepy Horror UI Sounds - 50 Free SFX** *(by Walrus Sound Queen)* | `https://walrussoundqueen.itch.io/creepy-horror-ui-sounds` | Batimentos cardíacos, estática, rangidos de porta, coleta de itens, alertas de pôr do sol, som de game over, ambiência tensa. |

### Assets Procedurais (Desenhados em código via `ex.Canvas` 16x16 / 32x32)

Os agentes devem criar um módulo `src/graphics/ProceduralSprites.ts` para itens icônicos do livro:

* **Colar de Alho** (pendurado em janelas/portas; muda de cor de branco/rosado para marrom murcho após 3 dias).
* **Tapume de Madeira** (sobre janelas; 3 estados de dano: intacto, rachado, quebrado).
* **Barra de Ferro da Porta** (visual de trancado/destrancado).
* **Estacas de Madeira & Martelo** (cavilhas pontudas).
* **Espelho Rachado** (na porta da frente no Dia 1; cai e quebra ao sofrer ataques).
* **Gerador Elétrico** (na garagem, com LED verde/vermelho e animação de vibração).
* **Jipe Militar Willy** (veículo 32x48 top-down com faróis dinâmicos).
* **Lâmina do Microscópio** (animação procedural do bacilo *vampiris* se movendo com flagelos no minigame científico).

---

## 3. Fidelidade ao Livro & Direção Narrativa

O jogo se passa em **Janeiro a Maio de 1976**, em **Compton / Los Angeles**, começando na casa de **Robert Neville** na **Rua Cimarron** (as casas vizinhas estão carbonizadas porque Neville as queimou para evitar que pulassem em seu telhado).

### Pilares de Fidelidade (NÃO desviar disso):

1. **NÃO é um "Zombie Shooter" de ação frenética.** É um jogo de **rotina, preparação diurna, cerco noturno, solidão e investigação científica**.
2. **Ameaça Assimétrica:** De dia, Neville é o predador (vampiros estão em coma nas casas escuras). À noite, Neville é a presa (sair de casa após o pôr do sol é quase suicídio).
3. **Dois Tipos de Infectados (Crucial):**
   * **Mortos-Vivos (Verdadeiros Vampiros):** Animados pelo bacilo *vampiris*. **IMUNES a balas de pistola** (apenas recuam/caem e levantam de novo, como Ben Cortman no Cap. 8). Só morrem com **estaca de madeira** (enquanto dormem de dia) ou **arrastados para a luz do sol**.
   * **Vivos Infectados:** Ainda respiram e sangram; são vulneráveis a armas de fogo, mas evitam o sol e atacam à noite. Mais tarde, revelam-se inteligentes (a nova sociedade).
4. **Ben Cortman (O Rival Recorrente):** Ex-vizinho e colega de trabalho. Toda noite aparece na calçada gritando *"Sai de casa, Neville!"*. Ele é extremamente resistente e serve como o principal agente de pressão psicológica.

---

## 4. Detalhamento CRUCIAL das Mecânicas

### 4.1. Ciclo Dia/Noite, Clima e o Relógio de Pulso

* **Duração do Dia:** 1 dia no jogo = 10 minutos reais (05:30 às 18:20 é dia; 18:20 às 05:30 é noite). O jogador pode **Dormir** na cama para avançar a noite (se a casa estiver segura).
* **Clima Dinâmico (3 estados):**
  1. **Ensolarado:** Visibilidade total. O relógio/céu mostra claramente quanto tempo falta para o pôr do sol.
  2. **Nublado (Fiel ao Cap. 1):** O céu não dá pistas do pôr do sol. **O indicador visual de luz solar no HUD fica oculto.** O jogador depende exclusivamente do seu **Relógio de Pulso**.
  3. **Tempestade de Poeira:** Acontece a cada \~4 dias. Overlay denso de partículas de areia, visibilidade reduzida, aumenta sede/tosse fora de casa e bloqueia a coleta de amostras limpas no microscópio (até construir o abrigo de bancada).
* **Mecânica do Relógio de Pulso (Fiel ao Cap. 4-5):**
  * O relógio precisa receber **corda** (botão na UI) a cada 24h.
  * Se o jogador esquecer de dar corda, o relógio **congela** em um horário falso (ex: 15:00) sem aviso sonoro! Se o jogador se distrair explorando, será pego na rua ao anoitecer e terá que fugir de jipe ou a pé sob ataque.

### 4.2. A Casa na Rua Cimarron (Base & Fortificação)

A casa é uma cena completa dividida em cômodos: **Sala de Estar**, **Cozinha**, **Quarto/Oficina**, **Despensa (antigo quarto de Kathy)**, **Banheiro**, **Garagem** e **Quintal/Estufa**.

* **Janelas e Tapumes:**
  * Existem 6 janelas externas. À noite, vampiros arremessam pedras/tijolos.
  * Cada janela tem `woodHealth (0..100)` e `garlicFreshness (0..3 dias)`.
  * **Alho:** Colhido na Estufa nos fundos -> cortado na pia -> transformado em colares -> pendurado nas janelas. Enquanto `garlicFreshness > 0`, vampiros não se aproximam daquela janela para arrancar o tapume (apenas jogam pedras de longe).
* **Porta da Frente:**
  * Precisa ser trancada com a **Barra de Ferro** (`E`) antes das 18:20. Se esquecer, os vampiros invadem a casa.
  * Possui um **Buraco de Vigia** para observar Ben Cortman e a horda lá fora (olhar por muito tempo para as mulheres vampiras drena Sanidade).
* **Gerador Elétrico (Garagem):**
  * Consome **Gasolina** diariamente.
  * Se ficar sem gasolina ou quebrar (dano aleatório ou invasão na garagem se a porta ficar aberta), a casa fica **sem energia**: luzes apagam, o **Freezer** desliga (comida congelada estraga em 24h) e o **Toca-Discos** para de funcionar.
* **Upgrades da Casa (Crafting na Oficina):**
  * **Isolamento Acústico** (requer madeira + tecido/espuma): Reduz em 75% o dreno de Sanidade noturno causado pelos gritos de Ben Cortman.
  * **Abrigo contra Poeira na Bancada:** Permite usar o microscópio mesmo em dias de tempestade.

### 4.3. Sobrevivência Biológica e Psicológica

Robert Neville possui 5 atributos (0 a 100):

1. **Saúde (`hp`):** Dano físico de ataques. Curado com bandagens/iodo no banheiro. *(Nota de Lore: Neville é imune à infecção do bacilo, então mordidas causam dano físico, não transformação).*
2. **Fome (`hunger`):** Recuperada cozinhando no fogão (costeletas do freezer) ou comendo enlatados.
3. **Sede (`thirst`):** Recuperada com água da pia/tanque ou suco.
4. **Energia (`stamina`):** Gasta ao correr, carregar corpos, cavar, fazer estacas ou dirigir.
5. **Sanidade (`sanity`):** O atributo mais importante.
   * **O que drena Sanidade:** Ouvir Ben Cortman e as mulheres à noite; matar vampiros em coma durante o dia (especialmente mulheres/crianças); ficar no escuro; ver corpos acumulando na calçada.
   * **O que recupera Sanidade:**
     * **Música Clássica** (ligar o toca-discos com Beethoven/Brahms/Mozart).
     * **Leitura & Pesquisa Científica** (dá propósito).
     * **Uísque (Faca de Dois Gumes):** Recupera `+35 Sanidade` imediatamente, mas se beber mais de 2 doses na noite, Neville acorda no dia seguinte às **10:00 com Ressaca** (perde 4h30 de sol, movimento lento, tremor na tela).

### 4.4. Exploração Diurna & O Jipe Militar Willy

Sair do mapa da Rua Cimarron usando o **Jipe** (precisa de gasolina e manutenção) abre um **Mapa de Viagem Rápida de Los Angeles (1976)** com custo de tempo e combustível:

1. **Rua Cimarron (Casa & Vizinhança):** Casa de Neville, casa de Ben Cortman, casas vazias para caçar vampiros em coma.
2. **Posto de Gasolina (Av. Oeste):** Reabastecer o jipe e encher galões.
3. **Mercado de Inglewood:** Água, enlatados, alho, álcool, suprimentos.
4. **Loja Sears:** Ferramentas (torno, esmeril, cavilhas de madeira, pregos, baterias).
5. **Biblioteca Pública de Los Angeles:** Livros de Fisiologia, Anatomia e Bacteriologia (essenciais para desbloquear a pesquisa).
6. **Cemitério / Cripta de Virgínia:** Evento narrativo chave — ao visitar, Neville descobre que a luz do sol mata os vampiros instantaneamente.
7. **Poço de Fogo (Compton):** Onde Neville descarta os corpos que amanhecem na sua calçada (se não limpar os corpos da calçada, a Sanidade cai diariamente).

### 4.5. Combate & Execução Diurna

* **De Dia (Execução de Comatosos):**
  * Ao entrar em casas escuras, vampiros estão dormindo em camas/sofás.
  * **Método 1 (Estaca):** Equipar Estaca + Martelo -> interagir (`E`). Consome 1 estaca.
  * **Método 2 (Luz do Sol — desbloqueado após o Cemitério):** Arrastar o corpo (`F`) para fora da casa até a luz solar. Economiza estacas, mas gasta mais Energia e Tempo.
  * **Coleta de Sangue:** Equipar Seringa -> interagir (`E`) para obter amostras de sangue (Vivo Infectado vs. Morto-Vivo).
* **De Noite (Combate de Emergência):**
  * **Pistola:** Eficaz contra *Vivos Infectados*; apenas derruba/empurra *Mortos-Vivos* por 3 segundos.
  * **Atropelamento com Jipe:** Se pego na rua à noite, o jogador pode dirigir em alta velocidade para atravessar a horda e atraí-los para longe da porta da frente (fiel ao Cap. 5).

### 4.6. Progressão Científica & Arcos Narrativos (Campanha)

O jogo tem um objetivo claro dividido em **5 Atos**:

* **Ato 1 — A Rotina (Dias 1–3):** Sobreviver às noites, manter alho/tapumes/gerador, descartar corpos no Poço de Fogo.
* **Ato 2 — A Descoberta do Sol (Dias 4–6):** Visitar a Cripta de Virgínia -> descobrir que o sol mata vampiros -> testar arrastando um vampiro para a calçada.
* **Ato 3 — A Ciência (Dias 7–12):** Ir à Biblioteca de LA -> coletar livros de medicina -> encontrar um **Microscópio de 3 estágios** -> analisar amostras de sangue (minigame de foco/diafragma) -> identificar o **bacilo *vampiris***.
* **Ato 4 — O Cachorro (Dias 13–15):** Um cão vira-lata aparece na Rua Cimarron de dia. O jogador precisa deixar comida/leite e ganhar a confiança dele (grande bônus de Sanidade, seguido pelo drama de sua infecção).
* **Ato 5 — Ruth & "Eu Sou a Lenda" (Dias 16+):** Encontrar **Ruth** à luz do dia -> trazê-la para casa -> descobrir que ela é espiã da nova sociedade de *Vivos Infectados* (que usam pílulas para controlar o bacilo) -> **Clímax:** O cerco final da nova sociedade à casa na Rua Cimarron, levando ao desfecho filosófico fiel ao livro.

---

## 5. Arquitetura de Pastas (Excalibur.js + TypeScript)

```text
eu-sou-a-lenda/
├── index.html                  # Canvas do jogo + Container do HUD HTML
├── package.json                # excalibur, vite, typescript
├── tsconfig.json
├── public/
│   └── assets/
│       ├── hollow-creek/       # Sprites de personagem, infectados, rua, posto
│       ├── modern-interiors/   # Tileset 16x16 da casa (LimeZu)
│       ├── ui/                 # Hollow Creek UI Kit
│       └── sfx/                # Creepy Horror UI Sounds
└── src/
    ├── main.ts                 # Inicialização do ex.Engine (pixelArt: true, 640x360 escalado)
    ├── config/
    │   ├── Constants.ts        # Constantes de tempo, atributos, custos de crafting
    │   └── Resources.ts        # ex.Loader com todos os ImageSource e Sound
    ├── state/
    │   ├── GameState.ts        # Estado global reativo (dia, hora, clima, atributos, atos)
    │   ├── InventorySystem.ts  # Slots, crafting (estacas, colares de alho, reparos)
    │   └── SaveSystem.ts       # Serialização em localStorage
    ├── systems/
    │   ├── TimeWeatherSystem.ts # Ciclo dia/noite, dias nublados, relógio de pulso, poeira
    │   ├── HouseDefenseSystem.ts# Tapumes, alho, porta, gerador, isolamento acústico
    │   ├── SanitySystem.ts     # Música, uísque/ressaca, solidão, Ben Cortman
    │   └── ResearchSystem.ts   # Livros, amostras de sangue, lógica do microscópio
    ├── actors/
    │   ├── Player.ts           # Robert Neville (movimento 4-dir, interação, arrastar corpo)
    │   ├── Infected.ts         # Classe base (estados: COMA, PATROL, CHASE, ATTACK_HOUSE)
    │   ├── BenCortman.ts       # Subclasse especial (imortal a balas, falas noturnas)
    │   ├── Dog.ts              # IA do cachorro (fuga, alimentação, confiança)
    │   ├── Jeep.ts             # Veículo dirigível (combustível, faróis, colisão)
    │   └── Interactable.ts     # Janelas, porta, pia, estufa, toca-discos, gerador, cama
    ├── scenes/
    │   ├── BaseScene.ts        # Iluminação dinâmica (escurecimento noturno + lanterna)
    │   ├── CimarronScene.ts    # Casa de Neville + Rua Cimarron + Garagem + Estufa
    │   ├── ScavengeScene.ts    # Mapa modular para Mercado, Sears, Biblioteca, Cemitério
    │   └── WorldMapScene.ts    # Mapa de viagem rápida com o Jipe
    ├── graphics/
    │   └── ProceduralSprites.ts # Sprites 16x16 gerados via Canvas (alho, estaca, gerador, etc.)
    └── ui/
        ├── HUDManager.ts       # Atualiza barras, relógio, clima e alertas no DOM
        ├── CraftingModal.ts    # Bancada (oficina) e Pia (alho)
        └── MicroscopeModal.ts  # Minigame interativo de análise do bacilo vampiris
```

---

## 6. Diretrizes de Implementação para Agentes (Ordem de Execução)

Os agentes devem implementar o projeto em **4 Marcos (Milestones)** testáveis, sem pular etapas:

### Milestone 1: Core Loop & Casa na Rua Cimarron

1. Configurar Vite + TypeScript + Excalibur (`displayMode: ex.DisplayMode.FitScreen`, `pixelArt: true`, resolução lógica `480x270` ou `640x360`).
2. Carregar os assets do `public/assets/` (com fallback procedural caso algum PNG ainda não tenha sido baixado pelo usuário, para o jogo **sempre rodar sem crashar**).
3. Criar `CimarronScene` com a casa completa (sala, cozinha, quarto/oficina, garagem, estufa, rua).
4. Implementar `Player.ts` com movimentação fluida (WASD), colisão e sistema de interação (`E`).
5. Implementar `TimeWeatherSystem.ts` com transição suave de cor/escuridão (Dia -> Pôr do Sol -> Noite) e o **Relógio de Pulso** com mecânica de dar corda.

### Milestone 2: Sobrevivência, Fortificação e o Cerco Noturno

1. Implementar `HouseDefenseSystem.ts`: janelas com tapumes + alho, barra de ferro na porta, gerador com gasolina.
2. Implementar `Infected.ts` e `BenCortman.ts`:
   * Spawna infectados na Rua Cimarron às 18:20.
   * Se a janela não tiver alho, eles se aproximam e atacam o tapume. Se tiver alho, ficam à distância jogando pedras.
   * Ben Cortman exibe balões de texto flutuantes (*"Sai de casa, Neville!"*).
3. Implementar `SanitySystem.ts`: Toca-discos (recupera sanidade), Uísque (recupera sanidade + debuff de ressaca no dia seguinte).

### Milestone 3: Exploração Diurna, Jipe e Execução

1. Implementar o `Jeep.ts` e a `WorldMapScene.ts` (viagem para Mercado, Sears, Biblioteca, Cemitério, Poço de Fogo).
2. Criar mapas de exploração (`ScavengeScene.ts`) com loot e vampiros em **COMA** dentro das casas.
3. Implementar a execução com **Estaca** e a mecânica de **Arrastar para o Sol**.
4. Implementar a diferença real entre *Mortos-Vivos* (imunes a balas) e *Vivos Infectados* (vulneráveis a balas).

### Milestone 4: Pesquisa Científica, O Cachorro e o Final

1. Implementar `MicroscopeModal.ts`: minigame onde o jogador ajusta foco e luz para identificar o bacilo *vampiris* nas amostras de sangue.
2. Implementar o evento do **Cachorro** (Ato 4) e o encontro com **Ruth** (Ato 5).
3. Polimento de áudio (SFX de horror, batimento cardíaco quando sanidade < 25%, som de pedras no telhado) e tela de créditos/desfecho fiel ao livro.

---

## 7. Checklist de Qualidade (Definition of Done)

* \[ \] O jogo roda com `npm install && npm run dev` sem erros de TypeScript.
* \[ \] Fallbacks procedurais garantem que o jogo funcione mesmo antes de o usuário baixar os `.zip` do itch.io.
* \[ \] Dias nublados escondem o indicador solar e o relógio para se não receber corda.
* \[ \] Alho perde efeito após 3 dias e precisa ser colhido na estufa e preparado na pia.
* \[ \] Mortos-vivos não morrem para tiros de pistola; apenas estaca ou luz solar.
* \[ \] Ben Cortman grita *"Sai de casa, Neville!"* à noite e afeta a sanidade.

## Protocolo de Revisão Cruzada (Codex CLI)
- Sempre que concluir a implementação de um Milestone ou sistema crítico, execute no terminal utilizando o 6.2 astra ou 6.2 Sol a depender do uso do limite:
  `codex exec "Revise as alterações recentes em src/ buscando bugs de estado, vazamentos no loop do Excalibur.js e violações do AGENTS.md. Liste apenas problemas críticos e objetivos."`
- Leia a saída do comando e corrija todos os pontos levantados antes de dar a tarefa como concluída.