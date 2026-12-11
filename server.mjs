// Escritório dos agentes: lê as transcrições do Claude Code e mostra quem está trabalhando.
// Sem dependências. Rodar: node server.mjs [--porta 3300]
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { varreGoogle, estadoGoogle, leConversaGoogle } from "./google.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
let VERSAO = "dev";
try { VERSAO = JSON.parse(fs.readFileSync(path.join(AQUI, "package.json"), "utf8").replace(/^﻿/, "")).version; } catch { /* sem package.json */ }
const arg = (nome, padrao) => {
  const i = process.argv.indexOf(nome);
  return i > -1 ? process.argv[i + 1] : padrao;
};
const PORTA = Number(arg("--porta", process.env.ESCRITORIO_PORTA || 3300));
const PASTA = arg("--projetos", path.join(os.homedir(), ".claude", "projects"));
const JANELA_H = Number(arg("--horas", 12)); // sessões mexidas nas últimas N horas
const MIN = 60_000;
const TRAVADO_MS = 5 * MIN; // sem sinal de vida enquanto trabalha
const CASA_MS = 3 * 60 * MIN; // ocioso há mais disso: foi pra casa

// Preço de API por milhão de tokens (US$). Estimativa: no plano Max não é cobrado assim.
const PRECOS = [
  ["claude-fable-5-2", { in: 8, out: 40, cr: 0.2 }],
  ["claude-mythos-5-2", { in: 8, out: 40, cr: 0.2 }],
  ["claude-fable", { in: 10, out: 50, cr: 1 }],
  ["claude-opus-5-5", { in: 4, out: 20, cr: 0.2 }],
  ["claude-opus", { in: 5, out: 25, cr: 0.5 }],
  ["claude-sonnet-5-5", { in: 2, out: 10, cr: 0.1 }],
  ["claude-sonnet", { in: 2, out: 10, cr: 0.2 }],
  ["claude-haiku-5-5", { in: 0.1, out: 0.5, cr: 0.01 }],
  ["claude-haiku", { in: 1, out: 5, cr: 0.1 }],
];
function preco(modelo) {
  const p = PRECOS.find(([k]) => (modelo || "").startsWith(k));
  return p ? p[1] : { in: 4, out: 20, cr: 0.2 };
}
function custoDe(modelo, u) {
  const p = preco(modelo);
  const c5 = u.cache_creation?.ephemeral_5m_input_tokens ?? u.cache_creation_input_tokens ?? 0;
  const c1 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return (
    ((u.input_tokens || 0) * p.in +
      (u.output_tokens || 0) * p.out +
      c5 * p.in * 1.25 +
      c1 * p.in * 2 +
      (u.cache_read_input_tokens || 0) * p.cr) /
    1e6
  );
}

// ---------- sessões do app do Claude (para abrir a sessão certa com um clique) ----------
// O app guarda um arquivo por sessão (local_<id>.json) com o título e o ID da transcrição (cliSessionId).
const BASES_APP = [path.join(process.env.LOCALAPPDATA || "", "Claude-Data"), path.join(process.env.APPDATA || "", "Claude")];
const sessoesApp = new Map(); // cliSessionId -> { id, titulo, arquivado }
const lidosApp = new Map(); // arquivo -> { mtime, dados }
let ultimaLeituraApp = 0;
async function listaDirs(dir) {
  try { return (await fsp.readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name)); }
  catch { return []; }
}
async function leSessoesApp() {
  if (Date.now() - ultimaLeituraApp < 10_000) return;
  ultimaLeituraApp = Date.now();
  const raizes = [];
  for (const b of BASES_APP) {
    raizes.push(path.join(b, "claude-code-sessions"));
    for (const d of await listaDirs(b)) raizes.push(path.join(d, "claude-code-sessions"));
  }
  const diretos = new Map(), anteriores = new Map();
  for (const raiz of raizes)
    for (const conta of await listaDirs(raiz))
      for (const org of await listaDirs(conta)) {
        let nomes = [];
        try { nomes = (await fsp.readdir(org)).filter((n) => /^local_.*\.json$/.test(n)); } catch { continue; }
        for (const n of nomes) {
          const arq = path.join(org, n);
          let st;
          try { st = await fsp.stat(arq); } catch { continue; }
          let reg = lidosApp.get(arq);
          if (!reg || reg.mtime !== st.mtimeMs) {
            try {
              const o = JSON.parse(await fsp.readFile(arq, "utf8"));
              reg = { mtime: st.mtimeMs, dados: { id: o.sessionId, titulo: o.title || "", arquivado: !!o.isArchived, cli: o.cliSessionId, antes: o.priorCliSessionIds || [] } };
              lidosApp.set(arq, reg);
            } catch { continue; }
          }
          const d = reg.dados;
          if (!/^local_[A-Za-z0-9-]{1,64}$/.test(d.id || "")) continue;
          if (d.cli) diretos.set(d.cli, d);
          for (const c of d.antes) if (typeof c === "string") anteriores.set(c, d);
        }
      }
  sessoesApp.clear();
  for (const [k, v] of anteriores) sessoesApp.set(k, v);
  for (const [k, v] of diretos) sessoesApp.set(k, v); // o ID atual vale mais que um antigo
}
function abreNoClaude(id) {
  const url = "claude://code/continue?session=" + id;
  // No Windows, rundll32: o explorer.exe descarta o link quando é chamado por um processo escondido.
  const [cmd, args] = process.platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

// ---------- estado ----------
const sessoes = new Map(); // sessionId -> gerente
const agentes = new Map(); // agentId -> operário
const arquivos = new Map(); // caminho -> { pos, resto, alvo }
let primeiraLeitura = true;
const avisos = []; // fila para o navegador

function novoContador() {
  return { entrada: 0, saida: 0, cache: 0, custo: 0, ids: new Set() };
}
function gerente(id) {
  let s = sessoes.get(id);
  if (!s) {
    s = {
      id, titulo: "", prompt: "", cwd: "", modelo: "", tok: novoContador(),
      pendentes: new Map(), turno: false, ultimo: 0, inicio: 0, acao: "", acaoTs: 0,
      hookEsperando: null, fimTurno: 0,
    };
    sessoes.set(id, s);
  }
  return s;
}
function operario(id, sessao) {
  let a = agentes.get(id);
  if (!a) {
    a = {
      id, sessao, tipo: "agente", descricao: "", modelo: "", tok: novoContador(),
      pendentes: new Map(), ultimo: 0, inicio: 0, acao: "", acaoTs: 0, terminou: false, fim: 0,
    };
    agentes.set(id, a);
  }
  return a;
}

const base = (p) => (p ? String(p).split(/[\\/]/).filter(Boolean).pop() : "");
const corta = (t, n) => {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
function descreveAcao(nome, inp = {}) {
  switch (nome) {
    case "Read": return "📖 lendo " + base(inp.file_path);
    case "Edit": case "MultiEdit": return "✏️ editando " + base(inp.file_path);
    case "Write": return "📝 escrevendo " + base(inp.file_path);
    case "NotebookEdit": return "✏️ notebook " + base(inp.notebook_path);
    case "Bash": case "PowerShell": return "▶ " + corta(inp.description || inp.command, 34);
    case "Grep": return "🔎 procurando " + corta(inp.pattern, 22);
    case "Glob": return "🔎 arquivos " + corta(inp.pattern, 22);
    case "WebSearch": return "🌐 pesquisando " + corta(inp.query, 22);
    case "WebFetch": return "🌐 lendo site";
    case "Agent": case "Task": return "📣 chamou " + (inp.subagent_type || "agente");
    case "AskUserQuestion": return "❓ perguntando pra você";
    case "ExitPlanMode": return "📋 plano pra você aprovar";
    case "Skill": return "🧰 skill " + corta(inp.skill, 20);
    case "SendMessage": return "💬 mensagem";
    case "ToolSearch": return "🧰 carregando ferramentas";
    case "Workflow": return "🏭 workflow";
    case "SubagentHandback": return "📦 entregando o relatório";
    case "TaskStop": return "✋ parando tarefa";
    case "Monitor": return "⏳ esperando processo";
  }
  if (nome?.startsWith("mcp__ccd_")) return ""; // controles do app, não é trabalho
  if (nome?.startsWith("mcp__")) {
    const partes = nome.split("__");
    return "🔌 " + corta(partes.slice(2).join(" ").replace(/_/g, " "), 26);
  }
  return "⚙️ " + corta(nome, 26);
}
const ESPERA_VOCE = new Set(["AskUserQuestion", "ExitPlanMode"]);

// "Pendente": o agente está parado esperando algo de fora terminar (render, comando longo, processo).
const NAO_E_ESPERA = new Set(["Agent", "Task", ...ESPERA_VOCE]); // agente chamado = supervisionando
const ESPERA_CONHECIDA = /jobs?_wait|job_status|get_run|get_generation|get_operation|wait_for|generate_|upscale|render|export|reframe|motion_control|^Monitor$|TaskOutput|^Workflow$/i;
function descreveEspera(nome, inp = {}) {
  const n = String(nome || "");
  const mcp = n.startsWith("mcp__");
  const srv = mcp ? n.split("__")[1] : "";
  const ferr = mcp ? n.split("__").slice(2).join("_") : n;
  const onde = /higgsfield/i.test(srv) || /jobs_wait|ads_studio|soul_|seedance/i.test(ferr) ? " no Higgsfield"
    : /davinci/i.test(srv) ? " no DaVinci" : /blender/i.test(srv) ? " no Blender" : "";
  if (/jobs?_wait|job_status|get_run|get_generation|get_operation|wait_for/i.test(ferr)) return "render" + onde;
  if (/generate_video|video/i.test(ferr)) return "gerando vídeo" + onde;
  if (/generate_image|image/i.test(ferr)) return "gerando imagem" + onde;
  if (/generate_|upscale|render|export|reframe/i.test(ferr)) return "gerando" + onde;
  if (n === "Monitor" || n === "TaskOutput") return "um processo terminar";
  if (n === "Bash" || n === "PowerShell") return "comando: " + corta(inp.description || inp.command, 26);
  if (n === "WebFetch" || n === "WebSearch") return "resposta da web";
  if (n === "Workflow") return "o workflow";
  return corta(ferr.replace(/_/g, " "), 26);
}
// Ferramentas que não contam como "voltou a trabalhar" no meio de uma espera em laço.
const NEUTRA_NA_ESPERA = /^(ToolSearch|TaskOutput|SendMessage|mcp__ccd_)/;
function registraEspera(alvo, nome, inp, ts) {
  if (ESPERA_CONHECIDA.test(nome)) {
    if (!alvo.esperaDesde) { alvo.esperaDesde = ts; alvo.esperaTexto = descreveEspera(nome, inp); }
    else if (/generate_/i.test(nome)) alvo.esperaTexto = descreveEspera(nome, inp);
  } else if (!NEUTRA_NA_ESPERA.test(nome)) alvo.esperaDesde = 0;
}
function pendencia(alvo, agora) {
  // Espera em laço: o agente só chama "jobs wait"/status de novo e de novo (o Higgsfield espera de 15 em 15 s).
  if (alvo.turno !== false && alvo.esperaDesde && agora - alvo.esperaDesde > 45_000 && agora - alvo.ultimo < 10 * MIN)
    return { texto: alvo.esperaTexto, desde: alvo.esperaDesde, ate: 0, laco: true };
  let maisVelha = null;
  for (const p of alvo.pendentes.values()) {
    if (NAO_E_ESPERA.has(p.nome)) continue;
    if ((alvo.ultimaFala || 0) > p.ts + 3000) continue; // o agente seguiu em frente: não está esperando isso
    const limite = ESPERA_CONHECIDA.test(p.nome) ? 30_000 : 3 * MIN;
    if (agora - p.ts > limite && (!maisVelha || p.ts < maisVelha.ts)) maisVelha = p;
  }
  if (maisVelha) return { texto: maisVelha.espera, desde: maisVelha.ts, ate: 0 };
  if (alvo.turno === false && alvo.fundo && agora - alvo.fundo.desde < 60 * MIN)
    return { texto: alvo.fundo.texto, desde: alvo.fundo.desde, ate: 0 };
  if (!alvo.turno && alvo.acordaEm && agora < alvo.acordaEm + 2 * MIN)
    return { texto: "volta sozinho (agendado)", desde: alvo.acordaDesde, ate: alvo.acordaEm };
  return null;
}

function somaUso(alvo, msg) {
  if (!msg?.usage || !msg.model || msg.model === "<synthetic>") return;
  const id = msg.id || Math.random();
  if (alvo.tok.ids.has(id)) return; // a mesma resposta vem repetida em várias linhas
  alvo.tok.ids.add(id);
  const u = msg.usage;
  alvo.tok.entrada += u.input_tokens || 0;
  alvo.tok.saida += u.output_tokens || 0;
  alvo.tok.cache += (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  alvo.tok.custo += custoDe(msg.model, u);
  alvo.modelo = msg.model;
}

function processaLinha(o, alvo, ehGerente) {
  const ts = o.timestamp ? Date.parse(o.timestamp) : 0;
  if (ts) {
    if (!alvo.inicio) alvo.inicio = ts;
    if (ts > alvo.ultimo) alvo.ultimo = ts;
  }
  if (ehGerente) {
    if (o.cwd && !alvo.cwd) alvo.cwd = o.cwd;
    if (o.type === "custom-title" && o.customTitle) alvo.titulo = o.customTitle;
    else if (o.type === "agent-name" && o.agentName && !alvo.titulo) alvo.titulo = o.agentName;
    else if (o.type === "last-prompt" && o.lastPrompt) alvo.prompt = o.lastPrompt;
    if (o.type === "system" && o.subtype === "stop_hook_summary") fimDeTurno(alvo, ts);
  }
  if (o.type === "user" && o.message && !o.isMeta) {
    const c = o.message.content;
    const blocos = Array.isArray(c) ? c : [{ type: "text", text: String(c ?? "") }];
    let novoPedido = false;
    for (const b of blocos) {
      if (b.type === "tool_result") {
        // Algo ficou rodando depois da resposta? (comando em segundo plano, vídeo na fila do Higgsfield...)
        const p = alvo.pendentes.get(b.tool_use_id);
        const txt = typeof b.content === "string" ? b.content : JSON.stringify(b.content || "");
        if (/running in background with ID/i.test(txt)) { if (!alvo.fundo?.render) alvo.fundo = { texto: p?.espera || "tarefa em segundo plano", desde: ts }; }
        else if (p && /generate_|upscale|render|export/i.test(p.nome) && /status\W{1,6}(pending|queued|in_progress|processing|running)/i.test(txt))
          alvo.fundo = { texto: p.espera, desde: ts, render: true };
        alvo.pendentes.delete(b.tool_use_id);
      }
      else if (b.type === "text" && b.text) {
        novoPedido = true;
        if (b.text.startsWith("[Request interrupted")) alvo.pendentes.clear(); // comando interrompido não terá resultado
      }
    }
    if (ehGerente && novoPedido) {
      alvo.turno = true;
      alvo.hookEsperando = null;
      alvo.acordaEm = 0;
      alvo.esperaDesde = 0;
      alvo.fundo = null; // chegou mensagem nova (sua ou o aviso de que a tarefa terminou)
      const txt = blocos.find((b) => b.type === "text")?.text || "";
      if (!/^\s*</.test(txt) && !alvo.prompt) alvo.prompt = txt;
    }
  }
  if (o.type === "assistant" && o.message) {
    somaUso(alvo, o.message);
    if (ts > (alvo.ultimaFala || 0)) alvo.ultimaFala = ts;
    for (const b of o.message.content || []) {
      if (b.type === "tool_use") {
        alvo.pendentes.set(b.id, { nome: b.name, ts, espera: descreveEspera(b.name, b.input) });
        registraEspera(alvo, b.name, b.input, ts);
        if (b.name === "ScheduleWakeup" && !b.input?.stop) {
          alvo.acordaEm = ts + (Number(b.input?.delaySeconds) || 0) * 1000;
          alvo.acordaDesde = ts;
        }
        const d = descreveAcao(b.name, b.input);
        if (d) { alvo.acao = d; alvo.acaoTs = ts; }
      } else if (b.type === "text" && b.text?.trim() && !ehGerente) {
        alvo.acao = "💭 " + corta(b.text, 30); alvo.acaoTs = ts;
      }
    }
    if (ehGerente && o.message.id !== alvo.idFimTurno) {
      alvo.turno = true;
      if (o.message.stop_reason === "end_turn") { alvo.idFimTurno = o.message.id; fimDeTurno(alvo, ts); }
    }
  }
}
function fimDeTurno(s, ts) {
  s.esperaDesde = 0;
  if (!s.turno) return;
  s.turno = false;
  s.pendentes.clear();
  s.fimTurno = ts || Date.now();
  if (!primeiraLeitura) aviso("pronto", s.id, `${nomeGerente(s)} terminou: sua vez`);
}

async function leNovas(caminho, aoLer) {
  let st;
  try { st = await fsp.stat(caminho); } catch { return false; }
  let reg = arquivos.get(caminho);
  if (!reg) { reg = { pos: 0, resto: "", mtime: 0 }; arquivos.set(caminho, reg); }
  if (st.size < reg.pos) { reg.pos = 0; reg.resto = ""; }
  if (st.size === reg.pos) return false;
  const fh = await fsp.open(caminho, "r");
  try {
    const PEDACO = 8 * 1024 * 1024;
    while (reg.pos < st.size) {
      const n = Math.min(PEDACO, st.size - reg.pos);
      const buf = Buffer.alloc(n);
      const { bytesRead } = await fh.read(buf, 0, n, reg.pos);
      reg.pos += bytesRead;
      const texto = reg.resto + buf.toString("utf8", 0, bytesRead);
      const linhas = texto.split("\n");
      reg.resto = linhas.pop();
      for (const l of linhas) {
        if (!l.trim()) continue;
        try { aoLer(JSON.parse(l)); } catch { /* linha quebrada */ }
      }
      if (bytesRead === 0) break;
    }
  } finally { await fh.close(); }
  return true;
}

async function varre() {
  const limite = Date.now() - JANELA_H * 60 * MIN;
  let projetos = [];
  try { projetos = await fsp.readdir(PASTA, { withFileTypes: true }); } catch { projetos = []; }
  for (const p of projetos) {
    if (!p.isDirectory()) continue;
    const dir = path.join(PASTA, p.name);
    let itens;
    try { itens = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const it of itens) {
      if (!it.isFile() || !it.name.endsWith(".jsonl")) continue;
      const arq = path.join(dir, it.name);
      let st;
      try { st = await fsp.stat(arq); } catch { continue; }
      if (st.mtimeMs < limite && !sessoes.has(it.name.slice(0, -6))) continue;
      const id = it.name.slice(0, -6);
      const s = gerente(id);
      await leNovas(arq, (o) => processaLinha(o, s, true));
      await varreOperarios(path.join(dir, id), id, limite);
    }
  }
  await leSessoesApp();
  await varreGoogle();
  primeiraLeitura = false;
}

async function varreOperarios(dirSessao, sessaoId, limite) {
  const dir = path.join(dirSessao, "subagents");
  let itens;
  try { itens = await fsp.readdir(dir); } catch { return; }
  for (const nome of itens) {
    if (!nome.endsWith(".jsonl")) continue;
    const arq = path.join(dir, nome);
    const id = nome.replace(/^agent-/, "").replace(/\.jsonl$/, "");
    let st;
    try { st = await fsp.stat(arq); } catch { continue; }
    if (st.mtimeMs < limite && !agentes.has(id)) continue;
    const a = operario(id, sessaoId);
    const mudou = await leNovas(arq, (o) => processaLinha(o, a, false));
    const metaArq = arq.replace(/\.jsonl$/, ".meta.json");
    try {
      const mst = await fsp.stat(metaArq);
      const reg = arquivos.get(metaArq);
      if (!reg || reg.mtime !== mst.mtimeMs || mudou) {
        arquivos.set(metaArq, { mtime: mst.mtimeMs });
        const m = JSON.parse(await fsp.readFile(metaArq, "utf8"));
        a.tipo = m.agentType || a.tipo;
        a.descricao = m.description || a.descricao;
        if (!a.modelo) a.modelo = m.model || "";
        a.profundidade = m.spawnDepth || 1;
        // Parado pelo usuário (app ou TaskStop): o meta ganha stoppedByUser e não vem finished.
        // Sai do escritório como concluído, mas sem aviso de "entregou".
        if (m.stoppedByUser && !a.terminou) {
          a.terminou = true;
          a.parado = true;
          a.fim = a.ultimo || mst.mtimeMs;
        } else if (m.finished && !a.terminou) {
          a.terminou = true;
          a.fim = a.ultimo || mst.mtimeMs;
          if (!primeiraLeitura) aviso("concluido", a.id, `${a.tipo} terminou: ${corta(a.descricao, 40)}`);
        }
      }
    } catch { /* sem meta ainda */ }
  }
}

// ---------- status ----------
function nomeGerente(s) {
  return corta(sessoesApp.get(s.id)?.titulo || s.titulo || s.prompt || "sessão " + s.id.slice(0, 6), 40);
}
// A sala segue o grupo da barra lateral do Claude: nome do repositório (remote "origin") e,
// sem git, o nome da pasta. Relido a cada 30 s, então muda sozinho quando o repositório muda.
const cacheGit = new Map(); // pasta -> { nome, raiz, ts }
function grupoDoGit(pasta) {
  const c = cacheGit.get(pasta);
  if (c && Date.now() - c.ts < 30_000) return c;
  let dir = pasta, nome = null, raiz = null;
  for (let i = 0; i < 40; i++) {
    const g = path.join(dir, ".git");
    try {
      const st = fs.statSync(g);
      let gitdir = g;
      if (st.isFile()) {
        const m = fs.readFileSync(g, "utf8").match(/gitdir:\s*(.+)/);
        if (m) gitdir = path.resolve(dir, m[1].trim());
      }
      let comum = gitdir;
      try { comum = path.resolve(gitdir, fs.readFileSync(path.join(gitdir, "commondir"), "utf8").trim()); } catch { /* não é worktree */ }
      raiz = path.basename(comum).toLowerCase() === ".git" ? path.dirname(comum) : dir;
      try {
        const cfg = fs.readFileSync(path.join(comum, "config"), "utf8");
        const url = cfg.match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/)?.[1];
        if (url) nome = url.replace(/\.git$/i, "").split(/[\\/:]/).filter(Boolean).pop() || null;
      } catch { /* sem config */ }
      break;
    } catch { /* sem .git aqui: sobe uma pasta */ }
    const pai = path.dirname(dir);
    if (pai === dir) break;
    dir = pai;
  }
  const r = { nome, raiz, ts: Date.now() };
  cacheGit.set(pasta, r);
  return r;
}
function sala(cwd) {
  if (!cwd) return { chave: "?", nome: "Sem pasta" };
  const norm = cwd.replace(/\//g, "\\").replace(/\\+$/, "");
  const git = grupoDoGit(norm);
  const raiz = git.raiz ? git.raiz.replace(/\//g, "\\") : norm;
  const nome = git.nome || base(raiz) || norm;
  return { chave: raiz.toLowerCase(), nome, caminho: raiz };
}

const DADOS = arg("--dados", AQUI);
try { fs.mkdirSync(DADOS, { recursive: true }); } catch { /* já existe */ }
const ARQ_MANUAL = path.join(DADOS, "estado-manual.json");
let manual = {}; // sessionId -> { modo: "casa" | "presente", ate: atividade no momento }
try { manual = JSON.parse(fs.readFileSync(ARQ_MANUAL, "utf8")); } catch { /* primeira vez */ }
const salvaManual = () => fs.writeFile(ARQ_MANUAL, JSON.stringify(manual, null, 1), () => {});
function atividadeDe(id) {
  let t = sessoes.get(id)?.ultimo || 0;
  for (const a of agentes.values()) if (a.sessao === id && a.ultimo > t) t = a.ultimo;
  return t;
}
function defineManual(id, modo) {
  if (!sessoes.has(id)) return false;
  if (modo === "casa" || modo === "presente") manual[id] = { modo, ate: atividadeDe(id) };
  else delete manual[id];
  salvaManual();
  return true;
}

const ARQ_CONFIG = path.join(DADOS, "config.json");
let config = { nome: "" };
try { const c = JSON.parse(fs.readFileSync(ARQ_CONFIG, "utf8")); if (typeof c.nome === "string") config.nome = c.nome; } catch { /* primeira vez */ }
// Texto sem caracteres de controle, sem espaços nas pontas, até 30 caracteres; null se inválido.
function nomeValido(v) {
  if (typeof v !== "string") return null;
  const n = v.trim();
  if (n.length > 30 || /[\u0000-\u001f\u007f-\u009f]/.test(n)) return null;
  return n;
}
const origemLocal = (o) => !o || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o);

const estadoAnterior = new Map();
function estado() {
  const agora = Date.now();
  const salas = new Map();
  const equipes = new Map();
  for (const a of agentes.values()) {
    if (!equipes.has(a.sessao)) equipes.set(a.sessao, []);
    equipes.get(a.sessao).push(a);
  }
  for (const s of sessoes.values()) {
    const equipe = (equipes.get(s.id) || []).map((a) => {
      let status = "trabalhando";
      const pa = a.terminou ? null : pendencia(a, agora);
      if (a.terminou) status = "concluido";
      else if (pa && agora - a.ultimo < 45 * MIN) status = "aguardando";
      else if (agora - a.ultimo > 45 * MIN) status = "sumiu";
      else if (agora - a.ultimo > TRAVADO_MS) status = "travado";
      return {
        id: a.id, tipo: a.tipo, descricao: a.descricao, modelo: a.modelo, status,
        acao: pa ? pa.texto : a.acao, desde: pa ? pa.desde : a.ultimo, inicio: a.inicio, fim: a.fim, ultimo: a.ultimo,
        tokens: a.tok.entrada + a.tok.saida + a.tok.cache, saida: a.tok.saida, custo: a.tok.custo,
        profundidade: a.profundidade || 1,
      };
    });
    const ativos = equipe.filter((a) => a.status === "trabalhando" || a.status === "travado" || a.status === "aguardando");
    const pend = [...s.pendentes.values()];
    const pg = pendencia(s, agora);
    let status;
    if (pend.some((p) => ESPERA_VOCE.has(p.nome)) || (s.hookEsperando && s.hookEsperando.ts >= s.ultimo - 1000))
      status = "esperando";
    else if (pg?.laco) status = "aguardando";
    else if (s.turno && agora - s.ultimo < 20_000) status = "trabalhando";
    else if (pg) status = "aguardando";
    else if (s.turno && agora - s.ultimo < TRAVADO_MS) status = "trabalhando";
    else if (s.turno && ativos.length) status = "supervisionando";
    else if (s.turno && agora - s.ultimo < 30 * MIN) status = "travado";
    else if (ativos.length) status = "supervisionando";
    else status = agora - s.ultimo > CASA_MS ? "casa" : "ocioso";
    const m = manual[s.id];
    let liberado = false;
    if (m?.modo === "casa") {
      const atv = Math.max(s.ultimo, ...equipe.map((a) => a.ultimo));
      if (atv <= m.ate + 1500) { status = "casa"; liberado = true; }
      else { delete manual[s.id]; salvaManual(); if (!primeiraLeitura) aviso("voltou", s.id, `${nomeGerente(s)} voltou ao escritório`); }
    } else if (m?.modo === "presente" && status === "casa") status = "ocioso";
    const doApp = sessoesApp.get(s.id);
    if (doApp?.arquivado && status !== "trabalhando" && status !== "esperando") status = "casa"; // arquivada no app
    if (!s.cwd && !equipe.length && !s.tok.ids.size) continue; // arquivo vazio
    const r = sala(s.cwd);
    if (!salas.has(r.chave)) salas.set(r.chave, { ...r, inicio: s.inicio, gerentes: [] });
    const sl = salas.get(r.chave); sl.inicio = Math.min(sl.inicio || s.inicio, s.inicio || sl.inicio);
    const custoEquipe = equipe.reduce((t, a) => t + a.custo, 0);
    salas.get(r.chave).gerentes.push({
      id: s.id, nome: nomeGerente(s), modelo: s.modelo, status, liberado, app: doApp?.id || null,
      acao: status === "esperando" && s.hookEsperando ? "✋ " + corta(s.hookEsperando.msg, 30) : status === "aguardando" ? pg.texto : s.acao,
      desde: status === "aguardando" ? pg.desde : status === "ocioso" || status === "casa" ? s.fimTurno || s.ultimo : s.ultimo,
      ate: status === "aguardando" ? pg.ate : 0,
      inicio: s.inicio, ultimo: s.ultimo,
      tokens: s.tok.entrada + s.tok.saida + s.tok.cache, saida: s.tok.saida,
      custo: s.tok.custo, custoEquipe, equipe,
    });
  }
  // operários Google (integrados na sala do repositório; se não houver gerente presente, entra um gerente virtual)
  const limite = agora - JANELA_H * 60 * MIN;
  let claudeOperarios = 0;
  for (const a of agentes.values()) {
    if (!a.ultimo || a.ultimo >= limite) claudeOperarios++;
  }
  const gEstado = estadoGoogle({ agora, limite, travadoMs: TRAVADO_MS, sumiuMs: 45 * MIN, claudeOperarios });
  const googlePorSala = new Map();
  for (const op of gEstado.operarios) {
    const r = op.pasta
      ? sala(op.pasta)
      : op.repo
        ? { chave: "repo:" + op.repo.toLowerCase(), nome: op.repo, caminho: "" }
        : { chave: "?", nome: "Sem pasta", caminho: "" };
    if (!googlePorSala.has(r.chave)) googlePorSala.set(r.chave, { sala: r, ops: [] });
    googlePorSala.get(r.chave).ops.push(op.item);
  }
  for (const [chave, { sala: r, ops }] of googlePorSala) {
    const menorInicio = Math.min(...ops.map((a) => a.inicio || a.ultimo || agora));
    const maiorUltimo = Math.max(...ops.map((a) => a.ultimo || a.inicio || 0));
    if (!salas.has(chave)) salas.set(chave, { ...r, inicio: menorInicio, gerentes: [] });
    const sl = salas.get(chave);
    sl.inicio = Math.min(sl.inicio || menorInicio, menorInicio || sl.inicio);
    const presentes = sl.gerentes.filter((g) => g.status !== "casa");
    if (presentes.length) {
      const alvo = presentes.reduce((best, g) => (g.ultimo > best.ultimo ? g : best), presentes[0]);
      alvo.equipe.push(...ops);
      if (alvo.status === "ocioso" && ops.some((a) => a.status === "trabalhando" || a.status === "travado" || a.status === "aguardando")) {
        alvo.status = "supervisionando";
        alvo.desde = alvo.ultimo;
      }
    } else {
      const ativos = ops.filter((a) => a.status === "trabalhando" || a.status === "travado" || a.status === "aguardando");
      const status = ativos.length ? "supervisionando" : (agora - maiorUltimo > CASA_MS ? "casa" : "ocioso");
      sl.gerentes.push({
        id: "google:" + chave,
        nome: "Operários Google",
        modelo: "",
        status,
        liberado: false,
        app: null,
        google: true,
        acao: ativos.length ? `${ativos.length} operário${ativos.length > 1 ? "s" : ""} Google` : "",
        desde: maiorUltimo,
        ate: 0,
        inicio: menorInicio,
        ultimo: maiorUltimo,
        tokens: 0,
        saida: 0,
        custo: 0,
        custoEquipe: 0,
        equipe: ops,
      });
    }
  }
  // avisos de mudança de status (travado / esperando)
  for (const sl of salas.values())
    for (const g of sl.gerentes) {
      const antes = estadoAnterior.get(g.id);
      if (antes && antes !== g.status && !primeiraLeitura) {
        if (g.status === "esperando") aviso("esperando", g.id, `${g.nome} está esperando você`);
        if (g.status === "travado") aviso("travado", g.id, `${g.nome} parou de dar sinal`);
      }
      estadoAnterior.set(g.id, g.status);
      for (const a of g.equipe) {
        const k = "a:" + a.id;
        const ant = estadoAnterior.get(k);
        if (ant && ant !== a.status && !primeiraLeitura) {
          if (a.status === "travado") aviso("travado", a.id, `${a.tipo} (${corta(a.descricao, 30)}) parou de dar sinal`);
          else if (a.google && a.status === "concluido") aviso("concluido", a.id, `${a.tipo} terminou: ${corta(a.descricao, 40)}`);
          else if (a.google && a.status === "sem_cota") aviso("travado", a.id, `Cota do Google esgotada (${a.tipo})`);
          else if (a.google && a.status === "erro") aviso("travado", a.id, `${a.tipo} falhou: ${corta(a.descricao, 40)}`);
        }
        estadoAnterior.set(k, a.status);
      }
    }
  const lista = [...salas.values()]
    .map((sl) => ({ ...sl, ultimo: Math.max(...sl.gerentes.map((g) => g.ultimo)) }))
    .sort((a, b) => a.inicio - b.inicio);
  return { agora, versao: VERSAO, usuario: config.nome, janelaHoras: JANELA_H, salas: lista, google: gEstado.resumo, avisos: avisos.splice(0) };
}

const ultimoAviso = new Map();
function aviso(tipo, id, texto) {
  const k = tipo + ":" + id, agora = Date.now();
  if (agora - (ultimoAviso.get(k) || 0) < 60_000) return; // mesmo aviso repetido em menos de 1 min
  ultimoAviso.set(k, agora);
  avisos.push({ tipo, id, texto, ts: agora });
}

// ---------- hooks (aviso instantâneo de permissão) ----------
function recebeHook(h) {
  if (!h?.session_id) return;
  const s = sessoes.get(h.session_id);
  if (!s) return;
  const ev = h.hook_event_name;
  if (ev === "PermissionRequest") {
    s.hookEsperando = { msg: "permissão: " + (h.tool_name || "ferramenta"), ts: Date.now() };
    s.ultimo = Math.max(s.ultimo, Date.now() - 500);
  } else if (ev === "Notification") {
    const msg = String(h.message || "");
    if (/permiss|permission|approve|aprova/i.test(msg) || ["permission_prompt", "elicitation_dialog"].includes(h.notification_type)) {
      s.hookEsperando = { msg, ts: Date.now() };
      s.ultimo = Math.max(s.ultimo, Date.now() - 500);
    }
  } else if (ev === "UserPromptSubmit" || ev === "PostToolUse") {
    s.hookEsperando = null;
  } else if (ev === "Stop") {
    s.hookEsperando = null;
  }
  agendaEnvio(true);
}

// ---------- servidor ----------
const clientes = new Set();
let ultimoJson = "";
let timer = null;
function agendaEnvio(forcar) {
  if (timer) return;
  timer = setTimeout(async () => {
    timer = null;
    await varre();
    const e = estado();
    const json = JSON.stringify(e);
    const semAvisos = JSON.stringify({ ...e, agora: 0, avisos: [] });
    if (!forcar && semAvisos === ultimoJson && !e.avisos.length) return;
    ultimoJson = semAvisos;
    for (const c of clientes) c.write(`data: ${json}\n\n`);
  }, forcar ? 50 : 0);
}

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "POST" && url.pathname === "/hook") {
    let corpo = "";
    req.on("data", (c) => { corpo += c; if (corpo.length > 1e6) req.destroy(); });
    req.on("end", () => {
      try { recebeHook(JSON.parse(corpo)); } catch { /* ignora */ }
      res.writeHead(204).end();
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/liberar") {
    let corpo = "";
    req.on("data", (c) => { corpo += c; if (corpo.length > 1e4) req.destroy(); });
    req.on("end", () => {
      let ok = false;
      try { const b = JSON.parse(corpo); ok = defineManual(String(b.id), b.modo); } catch { /* ignora */ }
      res.writeHead(ok ? 204 : 400).end();
      agendaEnvio(true);
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/abrir") {
    // Só a própria página pode pedir (outro site no navegador não abre sessões por aqui).
    const origem = req.headers.origin;
    if (origem && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origem)) return res.writeHead(403).end();
    let corpo = "";
    req.on("data", (c) => { corpo += c; if (corpo.length > 1e4) req.destroy(); });
    req.on("end", () => {
      let id = "";
      try { id = String(JSON.parse(corpo).id || ""); } catch { /* ignora */ }
      if (!/^local_[A-Za-z0-9-]{1,64}$/.test(id)) return res.writeHead(400).end();
      abreNoClaude(id);
      res.writeHead(204).end();
    });
    return;
  }
  if (url.pathname === "/config" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ nome: config.nome }));
    return;
  }
  if (url.pathname === "/config" && req.method === "POST") {
    if (!origemLocal(req.headers.origin)) return res.writeHead(403).end();
    let corpo = "";
    req.on("data", (c) => { corpo += c; if (corpo.length > 1e4) req.destroy(); });
    req.on("end", () => {
      let nome = null;
      try { nome = nomeValido(JSON.parse(corpo).nome); } catch { /* ignora */ }
      if (nome === null) return res.writeHead(400).end();
      config.nome = nome;
      fs.writeFile(ARQ_CONFIG, JSON.stringify(config, null, 1), () => {});
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ nome }));
      agendaEnvio(true);
    });
    return;
  }
  if (url.pathname === "/eventos") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    clientes.add(res);
    res.write(`data: ${JSON.stringify(estado())}\n\n`);
    req.on("close", () => clientes.delete(res));
    return;
  }
  if (req.method === "GET" && url.pathname === "/google/conversa") {
    const id = url.searchParams.get("id") || "";
    const r = await leConversaGoogle(id);
    if (!r.ok) {
      res.writeHead(r.status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify({ erro: r.erro }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify(r.eventos));
    return;
  }
  if (url.pathname === "/estado") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(estado()));
    return;
  }
  const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const arq = path.join(AQUI, "public", path.normalize(rel).replace(/^(\.\.[\\/])+/, ""));
  if (!arq.startsWith(path.join(AQUI, "public"))) return res.writeHead(403).end();
  fs.readFile(arq, (err, dados) => {
    if (err) return res.writeHead(404).end("não achei");
    res.writeHead(200, { "content-type": TIPOS[path.extname(arq)] || "application/octet-stream", "cache-control": "no-store" }).end(dados);
  });
});

await varre();
servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Escritório dos agentes em http://localhost:${PORTA} (sessões das últimas ${JANELA_H} h)`);
});
setInterval(() => agendaEnvio(false), 1500);
setInterval(() => { for (const c of clientes) c.write(": ping\n\n"); }, 20000);
