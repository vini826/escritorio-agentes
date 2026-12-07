# Escritório dos agentes

Um escritório em pixel art que mostra as sessões do Claude Code trabalhando.

- **Gerente:** cada sessão principal, com mesa própria e plaquinha com o nome da sessão.
- **Operário:** cada subagente, de capacete na cor do tipo.
  - Senta na estação da sua função:
    - **Obra:** builder, designer, executor e geral;
    - **Qualidade:** revisor e verificador;
    - **Pesquisa:** Explore, pesquisador-web, web-fetch e Plan.
  - Entra pela porta quando é chamado e sai com "✓ pronto" quando entrega.
- **Sala:** uma para cada pasta de trabalho. Um worktree vira uma sala separada.
- **Copa:** para onde o gerente ocioso vai tomar café. Depois de 15 minutos parado, ele cochila.
- **Em casa:** gerente ocioso há mais de 3 h sai do desenho e fica só listado no painel.
- **Quadro de ponto (à direita):** status, modelo, última ação, tempo e custo de cada um.
  - Clique numa linha para destacar o boneco.
  - Passe o mouse num boneco para ver os detalhes.
- **Avisos com som:**
  - operário entregou;
  - gerente terminou (sua vez);
  - gerente esperando você (permissão ou pergunta);
  - alguém sem sinal há mais de 5 minutos.

O custo é o **preço de API equivalente**, calculado a partir dos tokens. No plano Max não é cobrado assim.

## Instalar (programa)

1. Baixe o `EscritorioAgentes-Setup-<versão>.exe` mais novo em **Releases**: https://github.com/vini826/escritorio-agentes/releases
2. Abra o arquivo.
   - Se aparecer "O Windows protegeu o computador", clique em **Mais informações** e depois em **Executar assim mesmo**.
   - O aviso aparece porque o instalador não tem certificado pago.
3. Marque as opções que quiser e clique em **Instalar**.
   - Não pede administrador.
   - Já vem com o Node embutido: não precisa ter nada instalado.

Depois de instalado:
- **Atalho:** "Escritório dos agentes" no menu Iniciar e na área de trabalho. Abre numa janela própria.
- **Ícone perto do relógio:** clique duplo abre o escritório. O botão direito dá as opções:
  - avisos do Windows;
  - ligar junto com o Windows;
  - avisos instantâneos do Claude Code;
  - pasta de registros;
  - sair.
- **Porta:** o programa usa a porta **3377**. Os registros e as escolhas ficam em `%LOCALAPPDATA%EscritorioAgentes`.
- **Atualizar:** baixe e rode o instalador da versão nova por cima. Ele fecha o programa, troca os arquivos e mantém as opções.
- **Desinstalar:** Configurações do Windows → Aplicativos → "Escritório dos agentes". Tira também os avisos do Claude e o início automático.

## Gerar uma versão nova do instalador

1. Suba o número em `package.json` ("version").
2. Gere o instalador:
   ```powershell
   powershell -ExecutionPolicy Bypass -File build.ps1
   ```
   Ele sai em `distEscritorioAgentes-Setup-<versão>.exe`.
3. Publique:
   ```powershell
   gh release create v<versão> distEscritorioAgentes-Setup-<versão>.exe
   ```

Para gerar o instalador, o PC precisa de:
- Node, que vai embutido no instalador;
- .NET Framework 4, que já vem no Windows;
- Inno Setup 6 (`winget install JRSoftware.InnoSetup`).

O programa da bandeja está em `programa/Escritorio.cs` e o ícone sai de `ferramentas/icone.mjs`.

## Como funciona

1. `server.mjs` (Node, sem dependências) lê as transcrições em `~/.claude/projects`:
   - `<sessão>.jsonl`, do gerente;
   - `<sessão>/subagents/agent-*.jsonl` e `.meta.json`, dos operários.
2. O servidor manda o estado para a página por SSE.
3. `hook.mjs` é um hook do Claude Code que só repassa alguns eventos para o servidor:
   - `Notification`, `PermissionRequest`, `UserPromptSubmit` e `Stop`;
   - serve para o aviso de "esperando você" chegar na hora;
   - roda com `async: true`, nunca decide nada e, se o escritório estiver fechado, só sai.

## Rodar

```powershell
node server.mjs --porta 3300 --horas 12
```

- No app do Claude, use a configuração `escritorio` do `.claude/launch.json` do NewManager (painel do navegador).
- `--horas` define a janela de sessões mostradas (padrão: 12).

## Usar em outro PC

```powershell
git clone https://github.com/vini826/escritorio-agentes.git
cd escritorio-agentes
node instalar.mjs
node server.mjs --porta 3300
```

Depois, abra http://localhost:3300. Precisa só do Node; não há dependências para instalar.

## Hook

- `node instalar.mjs` liga o hook no `~/.claude/settings.json` do PC, nos eventos `Notification`, `PermissionRequest`, `UserPromptSubmit` e `Stop`. O caminho usado é o da pasta clonada.
- Antes de mexer, faz backup em `settings.json.escritorio.backup`.
- `node instalar.mjs --remover` tira só as entradas do escritório.
- Os hooks só valem para sessões abertas depois de serem registrados.
- Sem o hook, o escritório funciona quase todo: só o aviso de "esperando você" demora mais a aparecer.
