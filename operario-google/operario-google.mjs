#!/usr/bin/env node
// Operário Google: executa UMA chamada ao Antigravity CLI (agy) em modo headless, num papel
// (leitor, criador ou revisor), e devolve ao orquestrador só um resumo curto.
//
// Regras de segurança (risco de ban da conta Google):
// - usa só o executável oficial `agy`, chamado como processo; nunca toca em tokens/OAuth;
// - no máximo OPERARIO_GOOGLE_MAX chamadas simultâneas (padrão 1) e intervalo mínimo entre chamadas;
// - erro de cota/429/403: grava bloqueio, registra no log e sai com código 4. Sem retry.
// - modelos Carbon são proibidos.
//
// Uso:
//   node operario-google.mjs --papel criador --tarefa "..." --pasta C:\repo --permitidos "a.css,b.ts"
//        [--modelo <id>] [--pronto "critério"] [--verificar "npm test"] [--contexto "retorno do revisor"]
//   node operario-google.mjs --papel leitor  --tarefa "pergunta" --pasta C:\repo
//   node operario-google.mjs --papel revisor --tarefa "o que foi pedido" --pasta C:\repo --base <commit> --permitidos "..."
//        [--pronto ...] [--verificacao-ok sim|nao]
//   Comuns: [--timeout 600] [--id <id>] [--esteira <id>] [--mostrar-diff] [--max-diff 300] [--json]
//   node operario-google.mjs --cota | --liberar
//
// Códigos de saída: 0 ok | 2 argumentos | 3 falha/timeout | 4 cota (parar) | 5 mexeu fora do escopo (revertido)
//                   6 verificação falhou | 7 ocupado | 8 não concluiu | 9 revisor reprovou

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline";

// ---------- configuração ----------
// Degraus Gemini (cota barata) e, só quando o orquestrador libera com --claude, os degraus Claude (cota cara).
export const ESCADA_GEMINI = [
  "gemini-4-neon-low",
  "gemini-4-neon-medium",
  "gemini-4-neon-high",
  "gemini-4-hydrogen-high",
  "gemini-4-hydrogen-xhigh",
];
export const ESCADA_CLAUDE = [
  "claude-sonnet-5-5-medium",
  "claude-sonnet-5-5-high",
  "claude-opus-5-5-medium",
  "claude-opus-5-5-high",
];
export const ESCADA = [...ESCADA_GEMINI, ...ESCADA_CLAUDE];
const MODELO_PADRAO = {
  leitor: process.env.OPERARIO_GOOGLE_MODELO_LEITOR || "gemini-4-neon-medium",
  criador: process.env.OPERARIO_GOOGLE_MODELO_CRIADOR || ESCADA[0],
  revisor: process.env.OPERARIO_GOOGLE_MODELO_REVISOR || "gemini-4-hydrogen-high",
};
const MAX_SIMULTANEOS = Math.min(2, Math.max(1, Number(process.env.OPERARIO_GOOGLE_MAX) || 1));
const INTERVALO_MIN_S = Number(process.env.OPERARIO_GOOGLE_INTERVALO) || 15;
const COTA_MINIMA = 0.02; // abaixo de 2% na janela de 5h, nem tenta
export const DIR = process.env.OPERARIO_GOOGLE_DIR || path.join(os.homedir(), ".claude", "operario-google");
const LOG = path.join(DIR, "eventos.jsonl");
const CONVERSAS = path.join(DIR, "conversas");
const ESTADO = path.join(DIR, "estado.json");
const BLOQUEIO = path.join(DIR, "bloqueio.json");
fs.mkdirSync(CONVERSAS, { recursive: true });

// ---------- utilitários ----------
export function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) o[k] = true;
    else { o[k] = v; i++; }
  }
  return o;
}
const agora = () => new Date().toISOString();
export const lerJson = (f, padrao) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return padrao; } };
const gravarJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
export const registrar = (evento) => fs.appendFileSync(LOG, JSON.stringify({ ts: agora(), ...evento }) + "\n");
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
export const corta = (s, n) => (s && s.length > n ? s.slice(0, n) + "…" : s || "");

function acharExe(nome, extras) {
  const r = spawnSync("where.exe", [nome], { encoding: "utf8" });
  if (r.status === 0) return r.stdout.split(/\r?\n/)[0].trim();
  for (const e of extras) if (fs.existsSync(e)) return e;
  return null;
}
// OPERARIO_GOOGLE_AGY: só para testes (aponta para um agy falso .mjs que simula erros sem chamar o Google)
const AGY = process.env.OPERARIO_GOOGLE_AGY || acharExe("agy", [path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "agy.exe")]);
export const GIT = acharExe("git", ["C:\\Program Files\\Git\\cmd\\git.exe"]);
const cmdAgy = (a) => (AGY.endsWith(".mjs") ? [process.execPath, [AGY, ...a]] : [AGY, a]);

export function git(pasta, ...a) {
  const r = spawnSync(GIT, a, { cwd: pasta, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout || "", err: r.stderr || "" };
}
const hashArquivo = (f) => { try { return crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex"); } catch { return "ausente"; } };
export const normaliza = (p) => p.replace(/\\/g, "/").replace(/^\.\//, "");

// status --porcelain → mapa caminho → { hash, rastreado }
function fotoSuja(raiz) {
  const r = git(raiz, "status", "--porcelain", "-uall", "-z");
  const m = new Map();
  for (const ent of r.out.split("\0").filter(Boolean)) {
    const p = normaliza(ent.slice(3));
    m.set(p, { hash: hashArquivo(path.join(raiz, p)), novo: ent.startsWith("??") });
  }
  return m;
}

// ---------- cota (só leitura; não chama modelo) ----------
export function lerCota() {
  if (!AGY) return null;
  const [exe, a] = cmdAgy(["usage", "--json"]);
  const r = spawnSync(exe, a, { encoding: "utf8", timeout: 30000, windowsHide: true });
  try {
    const j = JSON.parse(r.stdout);
    const g = {};
    for (const grupo of j.command.data.groups) {
      const chave = /gemini/i.test(grupo.name) ? "gemini" : "terceiros";
      g[chave] = {};
      for (const b of grupo.buckets) g[chave][b.window] = { restante: b.remaining_fraction, reset: b.reset_time };
    }
    return g;
  } catch { return null; }
}
export const grupoDoModelo = (m) => (/^(claude|gpt)/i.test(m) ? "terceiros" : "gemini");
export const bloqueioAtivo = () => {
  const b = lerJson(BLOQUEIO, null);
  return b && Date.now() < new Date(b.ate).getTime() ? b : null;
};

// ---------- trava de concorrência ----------
function vivo(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
async function pegarVaga(id, esperaMaxMs) {
  const fim = Date.now() + esperaMaxMs;
  while (Date.now() < fim) {
    for (let i = 0; i < MAX_SIMULTANEOS; i++) {
      const f = path.join(DIR, `vaga-${i}.lock`);
      const v = lerJson(f, null);
      if (v && vivo(v.pid)) continue;
      try { fs.rmSync(f, { force: true }); fs.writeFileSync(f, JSON.stringify({ pid: process.pid, id, desde: agora() }), { flag: "wx" }); }
      catch { continue; }
      const est = lerJson(ESTADO, {});
      const falta = (est.ultimaChamadaFim || 0) + INTERVALO_MIN_S * 1000 - Date.now();
      if (falta > 0) await dormir(falta);
      return f;
    }
    await dormir(2000);
  }
  return null;
}

// ---------- prompts por papel ----------
const REGRAS_COMUNS = [
  "- não rode comandos de terminal (git, npm, build, testes, instalação de pacotes);",
  "- não use navegador, MCP nem acesse servidores remotos;",
  "- trabalhe somente dentro da pasta atual.",
];

function promptCriador({ tarefa, permitidos, pronto, verificar, contexto }) {
  return [
    "Você é um operário CRIADOR executando UMA tarefa fechada neste repositório.",
    "", "OBJETIVO:", tarefa,
    "", "ARQUIVOS QUE VOCÊ PODE CRIAR OU ALTERAR (somente estes):", ...permitidos.map((p) => `- ${p}`),
    "", "VOCÊ NÃO PODE:", "- criar, alterar, renomear ou apagar qualquer arquivo fora da lista acima;", ...REGRAS_COMUNS,
    "Você pode LER qualquer arquivo do repositório para entender o padrão existente, e deve seguir esse padrão.",
    "", "CRITÉRIO DE PRONTO:", pronto || "A tarefa do objetivo está cumprida, sem quebrar nada que já existia.",
    verificar ? `Depois que você terminar, será rodado por fora: ${verificar} — e ele precisa passar.` : "",
    contexto ? `\nRETORNO DA TENTATIVA ANTERIOR (corrija estes pontos; o trabalho anterior continua nos arquivos):\n${contexto}` : "",
    "", "Se não for possível cumprir sem violar estas regras, não faça nada pela metade: pare e explique o motivo.",
    "Responda no formato JSON pedido: resumo curto (até 5 linhas), arquivos alterados, se considera pronto e por quê.",
  ].join("\n");
}

function promptLeitor({ tarefa, contexto }) {
  return [
    "Você é um operário LEITOR. Sua função é ler o repositório e responder a pergunta abaixo, sem alterar nada.",
    "", "PERGUNTA / O QUE INVESTIGAR:", tarefa,
    contexto ? `\nCONTEXTO:\n${contexto}` : "",
    "", "VOCÊ NÃO PODE:", "- criar, alterar ou apagar qualquer arquivo;", ...REGRAS_COMUNS,
    "", "Responda no formato JSON pedido. Seja objetivo e concreto: cite arquivos, funções e números de linha.",
  ].join("\n");
}

function promptRevisor({ tarefa, permitidos, pronto, diff, verificacao }) {
  return [
    "Você é um operário REVISOR. Outro operário fez a tarefa abaixo. Revise o trabalho com rigor, sem alterar nada.",
    "", "TAREFA PEDIDA:", tarefa,
    "", "ARQUIVOS QUE ELE PODIA ALTERAR:", ...permitidos.map((p) => `- ${p}`),
    "", "CRITÉRIO DE PRONTO:", pronto || "A tarefa está cumprida, sem quebrar nada que já existia.",
    verificacao ? `\nRESULTADO DA VERIFICAÇÃO AUTOMÁTICA: ${verificacao}` : "",
    "", "MUDANÇAS FEITAS (git diff):", "```diff", diff || "(nenhuma mudança)", "```",
    "", "Leia os arquivos inteiros que precisar para checar se a mudança encaixa no resto do código.",
    "Reprove se: não cumpre o pedido, quebra algo existente, tem bug, ignora o padrão do projeto, ou deixa trabalho pela metade.",
    "Não reprove por gosto pessoal ou detalhe cosmético irrelevante.",
    "", "VOCÊ NÃO PODE:", "- criar, alterar ou apagar qualquer arquivo;", ...REGRAS_COMUNS,
    "", "Responda no formato JSON pedido. Em 'problemas', liste cada problema de forma acionável (arquivo, o que está errado, como corrigir).",
  ].join("\n");
}

const SCHEMAS = {
  criador: { type: "object", properties: { resumo: { type: "string" }, arquivos: { type: "array", items: { type: "string" } }, pronto: { type: "boolean" }, motivo: { type: "string" } }, required: ["resumo", "arquivos", "pronto"] },
  leitor: { type: "object", properties: { resposta: { type: "string" }, arquivos_relevantes: { type: "array", items: { type: "string" } } }, required: ["resposta"] },
  revisor: { type: "object", properties: { aprovado: { type: "boolean" }, resumo: { type: "string" }, problemas: { type: "array", items: { type: "string" } } }, required: ["aprovado", "resumo", "problemas"] },
};

// ---------- execução do agy com eventos ao vivo ----------
function rodarAgy({ prompt, papel, modelo, pasta, timeoutS, id, base }) {
  return new Promise((resolve) => {
    const a = ["-p", prompt, "--model", modelo, "--mode", "accept-edits", "--output-format", "stream-json",
      "--json-schema", JSON.stringify(SCHEMAS[papel]), "--print-timeout", `${timeoutS}s`, "--disable-slash-commands"];
    const [exe, aa] = cmdAgy(a);
    const p = spawn(exe, aa, { cwd: pasta, windowsHide: true });
    const conversa = path.join(CONVERSAS, `${id}.jsonl`);
    const escreveConversa = (e) => fs.appendFileSync(conversa, JSON.stringify({ ts: agora(), ...e }) + "\n");
    escreveConversa({ t: "prompt", papel, modelo, texto: corta(prompt, 4000) });
    let resultado = null, err = "", textoAcum = "", ultimoFlush = 0, passos = 0;
    const flush = (forcar) => {
      if (!textoAcum || (!forcar && Date.now() - ultimoFlush < 800)) return;
      escreveConversa({ t: "texto", d: textoAcum }); textoAcum = ""; ultimoFlush = Date.now();
    };
    readline.createInterface({ input: p.stdout }).on("line", (linha) => {
      let e; try { e = JSON.parse(linha); } catch { return; }
      if (e.event === "result") { resultado = e.result; return; }
      const s = e.step_update; if (!s) return;
      if (s.step_type === "agent_response" && s.text_delta) { textoAcum += s.text_delta; flush(s.state === "DONE"); }
      if (s.step_type === "tool" && s.state === "ACTIVE") {
        flush(true); passos++;
        const par = s.tool_info?.parameters || {};
        const alvo = par.Path || par.path || par.TargetFile || par.File || par.Query || par.query || "";
        const alvoCurto = typeof alvo === "string" ? corta(normaliza(path.relative(pasta, alvo) || alvo), 120) : "";
        escreveConversa({ t: "ferramenta", nome: s.tool_name, alvo: alvoCurto });
        registrar({ ...base, evento: "progresso", ferramenta: s.tool_name, alvo: alvoCurto, passos });
      }
    });
    p.stderr.on("data", (d) => (err += d));
    const mata = setTimeout(() => spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"]), (timeoutS + 30) * 1000);
    p.on("close", (code) => { clearTimeout(mata); flush(true); escreveConversa({ t: "fim", status: resultado?.status || "ERRO" }); resolve({ code, resultado, err }); });
    p.on("error", (e) => { clearTimeout(mata); resolve({ code: -1, resultado, err: String(e) }); });
  });
}

const RE_COTA = /\b(429|403)\b|RESOURCE_EXHAUSTED|PERMISSION_DENIED|quota|rate.?limit|exhausted|too many requests/i;

// desfaz mudanças que o operário fez nesta chamada fora do permitido (só arquivos que estavam limpos antes)
function reverter(raiz, arquivos, antes) {
  const revertidos = [];
  for (const p of arquivos) {
    if (antes.has(p)) continue; // já estava sujo antes: não mexe, só acusa
    const rastreado = git(raiz, "ls-files", "--error-unmatch", "--", p).ok;
    if (rastreado) { if (git(raiz, "checkout", "--", p).ok) revertidos.push(p); }
    else { try { fs.rmSync(path.join(raiz, p), { force: true }); revertidos.push(p); } catch {} }
  }
  return revertidos;
}

// ---------- uma chamada ----------
export async function executar(o) {
  if (!AGY) return { codigo: 2, texto: "ERRO: agy não encontrado." };
  if (!GIT) return { codigo: 2, texto: "ERRO: git não encontrado." };
  const papel = ["leitor", "criador", "revisor"].includes(o.papel) ? o.papel : "criador";
  if (!o.tarefa || !o.pasta || (papel !== "leitor" && !o.permitidos)) {
    return { codigo: 2, texto: "Uso: --papel leitor|criador|revisor --tarefa \"...\" --pasta <repo> [--permitidos \"a,b\"]" };
  }
  const pasta = path.resolve(o.pasta);
  if (!git(pasta, "rev-parse", "--is-inside-work-tree").ok) return { codigo: 2, texto: `ERRO: ${pasta} não é um repositório git.` };
  const raiz = normaliza(git(pasta, "rev-parse", "--show-toplevel").out.trim());
  const modelo = o.modelo || MODELO_PADRAO[papel];
  if (/carbon/i.test(modelo) || modelo === "gemini-pro-orchestrator") {
    return { codigo: 2, texto: `ERRO: o modelo ${modelo} (família Carbon) está proibido. Use Neon, Hydrogen ou Claude dentro do agy.` };
  }
  const timeoutS = Number(o.timeout) || 600;
  const permitidos = papel === "leitor" ? [] : String(o.permitidos).split(",").map((s) => normaliza(s.trim())).filter(Boolean);
  const id = o.id || `g-${Date.now().toString(36)}`;
  const base = { id, papel, modelo, esteira: o.esteira || null, pasta: raiz, repo: path.basename(raiz) };

  const bloq = bloqueioAtivo();
  if (bloq) {
    registrar({ ...base, evento: "recusado", motivo: "cota_bloqueada", ate: bloq.ate });
    return { codigo: 4, status: "cota", texto: `COTA BLOQUEADA até ${bloq.ate} (${corta(bloq.motivo, 120)}). Parar de usar o Google.` };
  }

  registrar({ ...base, evento: "fila", tarefa: corta(String(o.tarefa), 140) });
  const vaga = await pegarVaga(id, 15 * 60 * 1000);
  if (!vaga) { registrar({ ...base, evento: "recusado", motivo: "ocupado" }); return { codigo: 7, status: "ocupado", texto: "OCUPADO: outro operário Google está rodando." }; }

  try {
    const grupo = grupoDoModelo(modelo);
    const cotaAntes = lerCota();
    const r5 = cotaAntes?.[grupo]?.["5h"]?.restante;
    if (r5 !== undefined && r5 < COTA_MINIMA) {
      gravarJson(BLOQUEIO, { desde: agora(), ate: cotaAntes[grupo]["5h"].reset, motivo: "cota_5h_baixa" });
      registrar({ ...base, evento: "cota_esgotada", cota: cotaAntes });
      return { codigo: 4, status: "cota", texto: `COTA BAIXA (${(r5 * 100).toFixed(1)}% na janela de 5h). Parar de usar o Google.` };
    }

    // diff para o revisor
    let diffRevisao = "";
    if (papel === "revisor") {
      const baseCommit = o.base || "HEAD";
      const novos = permitidos.filter((p) => fs.existsSync(path.join(raiz, p)) && !git(raiz, "ls-files", "--error-unmatch", "--", p).ok);
      if (novos.length) git(raiz, "add", "--intent-to-add", "--", ...novos);
      diffRevisao = git(raiz, "diff", baseCommit, "--", ...permitidos).out;
      // A linha de comando do Windows aceita ~32k caracteres: o diff vai cortado e o revisor lê o resto nos arquivos.
      if (diffRevisao.length > 12000) diffRevisao = diffRevisao.slice(0, 12000) + "\n… (diff cortado por tamanho; leia os arquivos permitidos inteiros para revisar o resto)";
    }

    const prompt = papel === "criador" ? promptCriador({ tarefa: o.tarefa, permitidos, pronto: o.pronto, verificar: o.verificar, contexto: o.contexto })
      : papel === "leitor" ? promptLeitor({ tarefa: o.tarefa, contexto: o.contexto })
      : promptRevisor({ tarefa: o.tarefa, permitidos, pronto: o.pronto, diff: diffRevisao, verificacao: o["verificacao-ok"] ? (o["verificacao-ok"] === "sim" ? "passou" : "FALHOU") : "" });

    const antes = fotoSuja(raiz);
    registrar({ ...base, evento: "inicio", tarefa: corta(String(o.tarefa), 140), permitidos, cota_antes: cotaAntes });
    const t0 = Date.now();
    const r = await rodarAgy({ prompt, papel, modelo, pasta: raiz, timeoutS, id, base });
    const duracao = Math.round((Date.now() - t0) / 100) / 10;
    gravarJson(ESTADO, { ...lerJson(ESTADO, {}), ultimaChamadaFim: Date.now() });

    const j = r.resultado;
    const erroAgy = (r.err.match(/AGY_ERROR: (.*)/) || [])[1] || "";
    const textoErro = [j?.error, erroAgy, j?.status === "SUCCESS" ? "" : r.err].filter(Boolean).join(" ").trim();

    if (j?.status !== "SUCCESS" && RE_COTA.test(textoErro)) {
      const reset = cotaAntes?.[grupo]?.["5h"]?.reset;
      const ate = reset && new Date(reset) > new Date() ? reset : new Date(Date.now() + 5 * 3600e3).toISOString();
      gravarJson(BLOQUEIO, { desde: agora(), ate, motivo: corta(textoErro, 200) });
      registrar({ ...base, evento: "cota_esgotada", duracao_s: duracao, erro: corta(textoErro, 300) });
      return { codigo: 4, status: "cota", texto: `COTA/LIMITE do Google atingido: ${corta(textoErro, 200)}\nBloqueado até ${ate}. Parar de usar o Google.` };
    }

    // o que mudou no repositório
    const depois = fotoSuja(raiz);
    const mudados = [...depois.entries()].filter(([p, v]) => antes.get(p)?.hash !== v.hash).map(([p]) => p);
    for (const [p] of antes) if (!depois.has(p)) mudados.push(p);
    const fora = mudados.filter((p) => !permitidos.includes(p));
    const revertidos = fora.length ? reverter(raiz, fora, antes) : [];
    const dentro = mudados.filter((p) => permitidos.includes(p));

    let verif = null;
    if (papel === "criador" && o.verificar && j?.status === "SUCCESS" && !fora.length) {
      const v = spawnSync(o.verificar, { cwd: raiz, shell: true, encoding: "utf8", timeout: 10 * 60 * 1000, windowsHide: true });
      const saida = ((v.stdout || "") + (v.stderr || "")).trim().split("\n");
      verif = { cmd: o.verificar, ok: v.status === 0, final: saida.slice(-15).join("\n") };
    }

    const cotaDepois = lerCota();
    const consumo = (w) => {
      const a = cotaAntes?.[grupo]?.[w]?.restante, d = cotaDepois?.[grupo]?.[w]?.restante;
      return a !== undefined && d !== undefined ? Math.round((a - d) * 10000) / 100 : null;
    };

    let resp = null;
    try { resp = JSON.parse(j?.response); } catch {}
    let status;
    if (j?.status !== "SUCCESS") status = /timeout/i.test(textoErro) ? "timeout" : "falha";
    else if (fora.length) status = "fora_do_escopo";
    else if (verif && !verif.ok) status = "verificacao_falhou";
    else if (papel === "criador" && resp?.pronto === false) status = "nao_concluido";
    else if (papel === "revisor" && resp?.aprovado === false) status = "reprovado";
    else if (papel === "revisor" && !resp) status = "falha";
    else status = "ok";
    const codigo = { ok: 0, falha: 3, timeout: 3, fora_do_escopo: 5, verificacao_falhou: 6, nao_concluido: 8, reprovado: 9 }[status];

    registrar({
      ...base, evento: "fim", status, duracao_s: duracao,
      tokens: j?.usage || null, consumo_5h_pp: consumo("5h"), consumo_semanal_pp: consumo("weekly"),
      cota_depois: cotaDepois, arquivos: dentro, fora_do_escopo: fora, revertidos,
      verificacao: verif ? { cmd: verif.cmd, ok: verif.ok } : null,
      resumo: corta(resp?.resumo || resp?.resposta || "", 300),
      erro: status === "ok" ? undefined : corta(textoErro, 300),
    });

    // relatório curto
    const out = [];
    out.push(`GOOGLE[${id}] ${papel} status=${status} modelo=${modelo} tempo=${duracao}s tokens=${j?.usage?.total_tokens ?? "?"} cota5h=-${consumo("5h") ?? "?"}pp`);
    if (papel === "criador" && resp) out.push(`RESUMO: ${corta(resp.resumo, 600)}${resp.pronto ? "" : `\nNÃO CONCLUIU: ${corta(resp.motivo, 300)}`}`);
    if (papel === "leitor" && resp) out.push(`RESPOSTA: ${resp.resposta}`);
    if (papel === "revisor" && resp) out.push(`REVISÃO: ${resp.aprovado ? "APROVADO" : "REPROVADO"} — ${corta(resp.resumo, 400)}${resp.problemas?.length ? "\n- " + resp.problemas.join("\n- ") : ""}`);
    if (!resp && j?.response) out.push(`RESPOSTA: ${corta(j.response, 800)}`);
    if (status === "falha" || status === "timeout") out.push(`ERRO: ${corta(textoErro, 400)}`);
    if (papel === "criador") out.push(`ARQUIVOS: ${dentro.length ? dentro.join(", ") : "(nenhum)"}`);
    if (fora.length) out.push(`⚠ MEXEU FORA DO ESCOPO: ${fora.join(", ")} — revertidos: ${revertidos.join(", ") || "nenhum (já estavam sujos)"}`);
    if (verif) out.push(`VERIFICAÇÃO (${verif.cmd}): ${verif.ok ? "passou" : "FALHOU\n" + verif.final}`);
    if (o["mostrar-diff"] && dentro.length) {
      const maxDiff = Number(o["max-diff"]) || 300;
      const novos = dentro.filter((p) => !git(raiz, "ls-files", "--error-unmatch", "--", p).ok);
      if (novos.length) git(raiz, "add", "--intent-to-add", "--", ...novos);
      const linhas = git(raiz, "diff", "--", ...dentro).out.split("\n");
      out.push("DIFF:\n" + (linhas.length > maxDiff ? linhas.slice(0, maxDiff).join("\n") + `\n… (${linhas.length} linhas)` : linhas.join("\n")));
    }
    return { codigo, status, texto: out.join("\n"), resp, verif, arquivos: dentro, tokens: j?.usage?.total_tokens || 0, duracao, consumo5h: consumo("5h") };
  } catch (e) {
    registrar({ ...base, evento: "erro", erro: corta(String(e?.stack || e), 400) });
    // 11 = erro do próprio wrapper (não do modelo): quem chama não deve subir de modelo por isso.
    return { codigo: 11, status: "erro_interno", texto: `ERRO no wrapper: ${e?.message || e}` };
  } finally {
    fs.rmSync(vaga, { force: true });
  }
}

// ---------- linha de comando ----------
async function main() {
  const o = args(process.argv.slice(2));
  if (o.cota) { console.log(JSON.stringify(lerCota(), null, 2)); return 0; }
  if (o.liberar) {
    const c = lerCota();
    if (c && c.gemini?.["5h"]?.restante > COTA_MINIMA) { fs.rmSync(BLOQUEIO, { force: true }); console.log("Bloqueio retirado."); return 0; }
    console.log("Cota ainda baixa ou ilegível; bloqueio mantido."); return 4;
  }
  const r = await executar(o);
  console.log(o.json ? JSON.stringify(r) : r.texto);
  return r.codigo;
}

import { fileURLToPath } from "node:url";
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main().then((c) => process.exit(c ?? 0));
}
