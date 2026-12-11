# Operário Google

Executa uma tarefa fechada com o Antigravity CLI (`agy`) em modo headless e devolve ao orquestrador só um resumo curto e o `git diff`.

```powershell
node operario-google\operario-google.mjs --tarefa "..." --pasta C:\repo --nivel bracal --permitidos "src/a.css,src/b.ts" --pronto "critério" --verificar "npm test"
```

- `--nivel bracal|medio`: escolhe o modelo. Pode trocar com `--modelo <id>` ou pelas variáveis `OPERARIO_GOOGLE_MODELO_BRACAL` e `OPERARIO_GOOGLE_MODELO_MEDIO`.
- `--permitidos`: os únicos arquivos que o operário pode criar ou alterar. Mexer em qualquer outro → status `fora_do_escopo`.
- `--verificar`: comando que o **wrapper** roda depois. O agy só edita arquivos (`--mode accept-edits`) e não roda comandos.
- `--cota`: mostra a cota do Google, sem chamar modelo.
- `--liberar`: tira o bloqueio de cota, se a cota voltou.

## Códigos de saída

| Código | Significado | O que o orquestrador faz |
|---|---|---|
| 0 | ok | revisa o diff e faz o commit |
| 3 | falha ou timeout | conta 1 falha |
| 4 | cota ou 429/403 | devolve a tarefa a um subagente Claude |
| 5 | mexeu fora do escopo | desfaz e conta 1 falha |
| 6 | verificação falhou | conta 1 falha |
| 7 | ocupado | espera |
| 8 | o operário disse que não concluiu | conta 1 falha |

## Segurança

- Usa só o executável oficial `agy`, chamado como processo.
- No máximo 1 chamada por vez (`OPERARIO_GOOGLE_MAX=2` libera 2) e 15 s entre chamadas (`OPERARIO_GOOGLE_INTERVALO`).
- Erro de cota/429/403: grava `bloqueio.json`, registra e para de chamar o agy até o reset. Nunca tenta de novo sozinho.
- Abaixo de 2% na janela de 5h, nem tenta.

## Log

Em `~/.claude/operario-google/eventos.jsonl`, uma linha por evento: `inicio`, `fim`, `recusado`, `cota_esgotada` e `erro`. Traz modelo, duração, tokens, consumo da cota em pontos percentuais (5h e semanal), arquivos alterados e verificação.

## Teste sem o Google

`teste/agy-falso-429.mjs` simula um 429:

```powershell
$env:OPERARIO_GOOGLE_DIR = "$env:TEMP\og-teste"; $env:OPERARIO_GOOGLE_AGY = "$PWD\operario-google\teste\agy-falso-429.mjs"
```
