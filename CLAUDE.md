# Como trabalhar neste projeto

## Claude só orquestra; o trabalho vai para o operário Google (agy)

A sessão Claude é o **gerente**. Ela recebe o pedido do usuário, divide em tarefas de escopo fechado, despacha para o operário Google, acompanha e reporta. Ela **não** escreve código, **não** revisa diffs e **não** lê arquivos grandes: quem faz isso é o agy, nos papéis abaixo. Não usar subagentes Claude para trabalho.

Ferramentas (caminhos absolutos):

| Para quê | Comando |
|---|---|
| Entender código / investigar | `node C:\Users\Vinicius\Documents\escritorio-agentes\operario-google\operario-google.mjs --papel leitor --pasta <repo> --tarefa "pergunta objetiva"` |
| Fazer uma tarefa até o commit | `node C:\Users\Vinicius\Documents\escritorio-agentes\operario-google\esteira.mjs --titulo "..." --pasta <repo> --permitidos "a,b" --tarefa "..." --pronto "..." --verificar "cmd" --nivel bracal\|medio\|dificil` |
| Ver a cota do Google | `node ...\operario-google.mjs --cota` |

A esteira faz sozinha: criador → verificação → revisor → refaz com o retorno → depois de 2 falhas sobe de modelo → commit.

### Níveis

| Nível | Exemplos | Começa em |
|---|---|---|
| `bracal` | CSS, textos, renomear, componente seguindo padrão, boilerplate, teste simples | Gemini 4 Neon low |
| `medio` | feature pequena bem especificada, refatoração local, bug com causa conhecida | Gemini 4 Neon high |
| `dificil` | arquitetura, bug sem causa, mudança em vários módulos | Gemini 4 Hydrogen high |

Escada: Neon low → Neon high → Hydrogen high → Hydrogen xhigh → Claude Sonnet 5.5 (dentro do agy) → Claude Opus 5.5 (dentro do agy). **Carbon é proibido.**
Se a esteira terminar com "NINGUÉM CONSEGUIU", aí sim o gerente avisa o usuário.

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
