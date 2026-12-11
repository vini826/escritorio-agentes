# Como trabalhar neste projeto

## Claude só orquestra; o trabalho vai para o operário Google (agy)

A sessão Claude é o **gerente**. Ela recebe o pedido do usuário, divide em tarefas de escopo fechado, despacha para o operário Google, acompanha e reporta. Ela **não** escreve código, **não** revisa diffs e **não** lê arquivos grandes: quem faz isso é o agy, nos papéis abaixo. Não usar subagentes Claude para trabalho.

Ferramentas (caminhos absolutos):

| Para quê | Comando |
|---|---|
| Entender código / investigar | `node C:\Users\Vinicius\Documents\escritorio-agentes\operario-google\operario-google.mjs --papel leitor --pasta <repo> --tarefa "pergunta objetiva"` |
| Fazer uma tarefa até o commit | `node C:\Users\Vinicius\Documents\escritorio-agentes\operario-google\esteira.mjs --titulo "..." --pasta <repo> --permitidos "a,b" --tarefa "..." --pronto "..." --verificar "cmd" --nivel bracal\|medio\|dificil` |
| Ver a cota do Google | `node ...\operario-google.mjs --cota` |

A esteira faz sozinha: criador → verificação → revisor → refaz com o retorno → depois de 2 falhas sobe de modelo → commit. Erro do próprio wrapper (código 11) para tudo, sem subir de modelo.

### Modelo e esforço: o gerente escolhe por tarefa
Escolha o degrau inicial pelo tamanho real da tarefa (`--inicio <modelo>` vence `--nivel`):

| Tarefa | Começa em |
|---|---|
| texto, CSS, renomear, boilerplate, teste simples | `gemini-4-neon-low` (`--nivel bracal`) |
| componente seguindo padrão, ajuste pequeno com escopo claro | `gemini-4-neon-medium` |
| feature pequena bem especificada, refatoração local, bug com causa conhecida | `gemini-4-neon-high` (`--nivel medio`) |
| vários arquivos, bug sem causa clara, arquitetura | `gemini-4-hydrogen-high` (`--nivel dificil`) |
| o mais difícil que o Gemini pega | `gemini-4-hydrogen-xhigh` |

Escada Gemini: neon-low → neon-medium → neon-high → hydrogen-high → hydrogen-xhigh (2 falhas por degrau). **A esteira para no Hydrogen xhigh.**
Tarefa grande (centenas de linhas) se divide em tarefas menores antes de despachar.

**Claude dentro do agy (cota cara: Opus gasta ~25 pontos da janela de 5h por chamada) só quando o Gemini não deu conta.**
Depois de um "NINGUÉM CONSEGUIU" do Gemini por falha real do modelo (não por erro do wrapper), o gerente decide se vale e roda de novo com `--claude`:
Sonnet medium → Sonnet high → Opus medium → Opus high, 1 tentativa por degrau. Para pular direto, `--inicio claude-sonnet-5-5-medium --claude`.
O revisor é sempre Gemini (Hydrogen), nunca Claude. **Carbon é proibido.**
Se nem o Opus resolver, aí o gerente avisa o usuário.

### Toda tarefa despachada precisa de
- escopo fechado: a lista exata de arquivos (`--permitidos`); para investigar antes, use o papel `leitor`;
- critério de pronto verificável (`--pronto`) e, quando existir, um comando que prove (`--verificar`: build, teste, lint, `node --check`);
- trabalho numa branch, um commit por tarefa (a esteira commita).

### Regras do agy (risco de ban da conta Google)
- Só pelo executável oficial `agy`, via os scripts acima. Nunca tokens, proxy ou API interna.
- Uma chamada por vez (os scripts já garantem), com intervalo.
- Código de saída 4 (cota/429/403): **parar de usar o Google**, sem retry, e avisar o usuário.

### Nunca
- Delegar ao agy nada que toque na VPS/Coolify/n8n da City (ver memória). Os operários rodam sem MCP.
- `git push`, publicar release ou rodar o instalador sem o usuário pedir.

## Respostas ao usuário
Toda resposta termina com um **Resumo** curto em tópicos simples, em português.
