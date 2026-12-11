#!/usr/bin/env node
// Operário Google: executa UMA tarefa fechada com o Antigravity CLI (agy) em modo headless
// e devolve ao orquestrador só um resumo curto + o git diff.
//
// Regras de segurança (risco de ban da conta Google):
// - usa só o executável oficial `agy`, chamado como processo; nunca toca em tokens/OAuth;
// - no máximo OPERARIO_GOOGLE_MAX chamadas simultâneas (padrão 1) e intervalo mínimo entre chamadas;
// - erro de cota/429/403: grava bloqueio, registra no log e sai com código 4 (devolver ao Claude). Sem retry.
//
// Uso:
//   node operario-google.mjs --tarefa "..." --pasta C:\repo --nivel bracal|medio
//        --permitidos "src/a.css,src/b.ts" [--pronto "critério"] [--verificar "npm test"]
//        [--modelo <id>] [--timeout 600] [--max-diff 300] [--id <id>]
//   node operario-google.mjs --cota      (mostra a cota, sem chamar modelo)
//   node operario-google.mjs --liberar   (tira o bloqueio de cota, se a cota voltou)
//
// Códigos de saída: 0 ok | 2 argumentos | 3 falha/timeout | 4 cota (devolver ao Claude)
//                   5 mexeu fora do escopo | 6 verificação falhou | 7 ocupado
//                   8 operário disse que não concluiu (conta como falha para subir de nível)

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

// ---------- configuração ----------
const MODELOS = {
  bracal: process.env.OPERARIO_GOOGLE_MODELO_BRACAL || "gemini-4-neon-low",
  medio: process.env.OPERARIO_GOOGLE_MODELO_MEDIO || "gemini-4-neon-high",
};
const MAX_SIMULTANEOS = Math.min(2, Math.max(1, Number(process.env.OPERARIO_GOOGLE_MAX) || 1));
const INTERVALO_MIN_S = Number(process.env.OPERARIO_GOOGLE_INTERVALO) || 15;
const COTA_MINIMA = 0.02; // abaixo de 2% na janela de 5h, nem tenta
const DIR = process.env.OPERARIO_GOOGLE_DIR || path.join(os.homedir(), ".claude", "operario-google");
const LOG = path.join(DIR, "eventos.jsonl");
const ESTADO = path.join(DIR, "estado.json");
const BLOQUEIO = path.join(DIR, "bloqueio.json");
fs.mkdirSync(DIR, { recursive: true });

// ---------- utilitários ----------
function args(argv) {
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
const lerJson = (f, padrao) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return padrao; } };
const gravarJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
const registrar = (evento) => fs.appendFileSync(LOG, JSON.stringify({ ts: agora(), ...evento }) + "\n");
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const corta = (s, n) => (s && s.length > n ? s.slice(0, n) + "…" : s || "");

function acharExe(nome, extras) {
  const r = spawnSync("where.exe", [nome], { encoding: "utf8" });
  if (r.status === 0) return r.stdout.split(/\r?\n/)[0].trim();
  for (const e of extras) if (fs.existsSync(e)) return e;
  return null;
}
// OPERARIO_GOOGLE_AGY: só para testes (aponta para um agy falso .mjs que simula erros sem chamar o Google)
const AGY = process.env.OPERARIO_GOOGLE_AGY || acharExe("agy", [path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "agy.exe")]);
const GIT = acharExe("git", ["C:\\Program Files\\Git\\cmd\\git.exe"]);

function git(pasta, ...a) {
  const r = spawnSync(GIT, a, { cwd: pasta, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout || "", err: r.stderr || "" };
}

function hashArquivo(f) {
  try { return crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex"); } catch { return "ausente"; }
}

// status --porcelain → mapa caminho → hash do conteúdo atual
function fotoSuja(pasta) {
  const r = git(pasta, "status", "--porcelain", "-uall", "-z");
  const m = new Map();
  for (const ent of r.out.split("\0").filter(Boolean)) {
    const p = ent.slice(3);
    m.set(p, hashArquivo(path.join(pasta, p)));
  }
  return m;
}

const normaliza = (p) => p.replace(/\\/g, "/").replace(/^\.\//, "");

// ---------- cota (só leitura; não chama modelo) ----------
function lerCota() {
  if (!AGY) return null;
  const [exe, pre] = AGY.endsWith(".mjs") ? [process.execPath, [AGY]] : [AGY, []];
  const r = spawnSync(exe, [...pre, "usage", "--json"], { encoding: "utf8", timeout: 30000 });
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
const grupoDoModelo = (m) => (/^(claude|gpt)/i.test(m) ? "terceiros" : "gemini");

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
      // intervalo mínimo desde a última chamada
      const est = lerJson(ESTADO, {});
      const falta = (est.ultimaChamadaFim || 0) + INTERVALO_MIN_S * 1000 - Date.now();
      if (falta > 0) await dormir(falta);
      return f;
    }
    await dormir(2000);
  }
  return null;
}

// ---------- prompt fechado ----------
function montarPrompt({ tarefa, permitidos, pronto, verificar }) {
  return [
    "Você é um operário executando UMA tarefa fechada neste repositório. Trabalhe somente dentro da pasta atual.",
    "",
    "OBJETIVO:",
    tarefa,
    "",
    "ARQUIVOS QUE VOCÊ PODE CRIAR OU ALTERAR (somente estes):",
    ...permitidos.map((p) => `- ${p}`),
    "",
    "VOCÊ NÃO PODE:",
    "- criar, alterar, renomear ou apagar qualquer arquivo fora da lista acima;",
    "- rodar comandos de terminal (git, npm, build, testes, instalação de pacotes): a verificação será feita depois, por fora;",
    "- mudar configurações do sistema ou do projeto que não estejam na lista.",
    "Você pode LER qualquer arquivo do repositório para entender o padrão existente, e deve seguir esse padrão.",
    "",
    "CRITÉRIO DE PRONTO:",
    pronto || "A tarefa do objetivo está cumprida, sem quebrar nada que já existia.",
    verificar ? `Depois que você terminar, será rodado: ${verificar} — e ele precisa passar.` : "",
    "",
    "Se não for possível cumprir sem violar estas regras, não faça nada pela metade: pare e explique o motivo.",
    "",
    "Responda no formato JSON pedido: resumo curto (até 5 linhas), lista de arquivos alterados, se considera pronto e por quê.",
  ].filter((l) => l !== null).join("\n");
}

const SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    resumo: { type: "string" },
    arquivos: { type: "array", items: { type: "string" } },
    pronto: { type: "boolean" },
    motivo: { type: "string" },
  },
  required: ["resumo", "arquivos", "pronto"],
});

// ---------- execução do agy ----------
function rodarAgy({ prompt, modelo, pasta, timeoutS }) {
  return new Promise((resolve) => {
    const a = ["-p", prompt, "--model", modelo, "--mode", "accept-edits", "--output-format", "json",
      "--json-schema", SCHEMA, "--print-timeout", `${timeoutS}s`, "--disable-slash-commands"];
    const [exe, pre] = AGY.endsWith(".mjs") ? [process.execPath, [AGY]] : [AGY, []];
    const p = spawn(exe, [...pre, ...a], { cwd: pasta, windowsHide: true });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    const mata = setTimeout(() => {
      spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"]);
    }, (timeoutS + 30) * 1000);
    p.on("close", (code) => { clearTimeout(mata); resolve({ code, out, err }); });
    p.on("error", (e) => { clearTimeout(mata); resolve({ code: -1, out, err: String(e) }); });
  });
}

const RE_COTA = /\b(429|403)\b|RESOURCE_EXHAUSTED|PERMISSION_DENIED|quota|rate.?limit|exhausted|too many requests/i;

// ---------- principal ----------
async function main() {
  const o = args(process.argv.slice(2));

  if (o.cota) { console.log(JSON.stringify(lerCota(), null, 2)); return 0; }
  if (o.liberar) {
    const c = lerCota();
    if (c && c.gemini?.["5h"]?.restante > COTA_MINIMA) { fs.rmSync(BLOQUEIO, { force: true }); console.log("Bloqueio retirado."); return 0; }
    console.log("Cota ainda baixa ou ilegível; bloqueio mantido."); return 4;
  }

  if (!AGY) { console.log("ERRO: agy não encontrado."); return 2; }
  if (!GIT) { console.log("ERRO: git não encontrado."); return 2; }
  if (!o.tarefa || !o.pasta || !o.permitidos) {
    console.log("Uso: --tarefa \"...\" --pasta <repo> --permitidos \"a,b\" [--nivel bracal|medio] [--pronto ...] [--verificar \"cmd\"]");
    return 2;
  }
  const pasta = path.resolve(o.pasta);
  if (!git(pasta, "rev-parse", "--is-inside-work-tree").ok) { console.log(`ERRO: ${pasta} não é um repositório git.`); return 2; }
  const raiz = git(pasta, "rev-parse", "--show-toplevel").out.trim();
  const nivel = o.nivel === "medio" ? "medio" : "bracal";
  const modelo = o.modelo || MODELOS[nivel];
  if (/carbon/i.test(modelo) || modelo === "gemini-pro-orchestrator") {
    console.log(`ERRO: o modelo ${modelo} (família Carbon) está proibido. Use Neon, Hydrogen ou Claude dentro do agy.`);
    return 2;
  }
  const timeoutS = Number(o.timeout) || 600;
  const maxDiff = Number(o["max-diff"]) || 300;
  const permitidos = String(o.permitidos).split(",").map((s) => normaliza(s.trim())).filter(Boolean);
  const id = o.id || `g-${Date.now().toString(36)}`;
  const base = { id, nivel, modelo, pasta: raiz, repo: path.basename(raiz) };

  // bloqueio de cota vigente?
  const bloq = lerJson(BLOQUEIO, null);
  if (bloq && Date.now() < new Date(bloq.ate).getTime()) {
    registrar({ ...base, evento: "recusado", motivo: "cota_bloqueada", ate: bloq.ate });
    console.log(`COTA BLOQUEADA até ${bloq.ate} (${bloq.motivo}). Devolva a tarefa a um subagente Claude.`);
    return 4;
  }

  const vaga = await pegarVaga(id, 10 * 60 * 1000);
  if (!vaga) { registrar({ ...base, evento: "recusado", motivo: "ocupado" }); console.log("OCUPADO: outro operário Google está rodando."); return 7; }

  let codigo = 3;
  try {
    const grupo = grupoDoModelo(modelo);
    const cotaAntes = lerCota();
    const r5 = cotaAntes?.[grupo]?.["5h"]?.restante;
    if (r5 !== undefined && r5 < COTA_MINIMA) {
      gravarJson(BLOQUEIO, { desde: agora(), ate: cotaAntes[grupo]["5h"].reset, motivo: "cota_5h_baixa" });
      registrar({ ...base, evento: "cota_esgotada", cota: cotaAntes });
      console.log(`COTA BAIXA (${(r5 * 100).toFixed(1)}% na janela de 5h). Devolva a tarefa a um subagente Claude.`);
      return (codigo = 4);
    }

    const antes = fotoSuja(raiz);
    const prompt = montarPrompt({ tarefa: o.tarefa, permitidos, pronto: o.pronto, verificar: o.verificar });
    registrar({ ...base, evento: "inicio", tarefa: corta(String(o.tarefa), 140), permitidos, cota_antes: cotaAntes });
    const t0 = Date.now();
    const r = await rodarAgy({ prompt, modelo, pasta: raiz, timeoutS });
    const duracao = Math.round((Date.now() - t0) / 100) / 10;
    gravarJson(ESTADO, { ...lerJson(ESTADO, {}), ultimaChamadaFim: Date.now() });

    let j = null;
    try { j = JSON.parse(r.out.trim().split(/\r?\n/).filter((l) => l.startsWith("{")).pop()); } catch {}
    const erroAgy = (r.err.match(/AGY_ERROR: (.*)/) || [])[1] || "";
    const textoErro = [j?.error, erroAgy, j?.status === "SUCCESS" ? "" : r.err].join(" ");

    // cota/429/403: para tudo, sem retry
    if (j?.status !== "SUCCESS" && RE_COTA.test(textoErro)) {
      const reset = cotaAntes?.[grupo]?.["5h"]?.reset;
      const ate = reset && new Date(reset) > new Date() ? reset : new Date(Date.now() + 5 * 3600e3).toISOString();
      gravarJson(BLOQUEIO, { desde: agora(), ate, motivo: corta(textoErro.trim(), 200) });
      registrar({ ...base, evento: "cota_esgotada", duracao_s: duracao, erro: corta(textoErro.trim(), 300) });
      console.log(`COTA/LIMITE do Google atingido: ${corta(textoErro.trim(), 200)}\nOperário Google bloqueado até ${ate}. Devolva a tarefa a um subagente Claude.`);
      return (codigo = 4);
    }

    // o que mudou no repositório (comparando com a foto de antes)
    const depois = fotoSuja(raiz);
    const mudados = [...depois.entries()].filter(([p, h]) => antes.get(p) !== h).map(([p]) => normaliza(p));
    for (const [p] of antes) if (!depois.has(p)) mudados.push(normaliza(p) + " (revertido/apagado)");
    const dentroDaRaiz = (p) => normaliza(path.relative(raiz, path.resolve(pasta, p)));
    const permRel = permitidos.map(dentroDaRaiz);
    const fora = mudados.filter((p) => !permRel.includes(p.replace(/ \(.*\)$/, "")));

    // novos arquivos permitidos entram no diff via intent-to-add
    const novos = mudados.filter((p) => !fora.includes(p) && !git(raiz, "ls-files", "--error-unmatch", p).ok);
    if (novos.length) git(raiz, "add", "--intent-to-add", "--", ...novos);
    const alvoDiff = mudados.map((p) => p.replace(/ \(.*\)$/, ""));
    const diffTxt = alvoDiff.length ? git(raiz, "diff", "--", ...alvoDiff).out : "";
    const linhas = diffTxt.split("\n");
    const diff = linhas.length > maxDiff ? linhas.slice(0, maxDiff).join("\n") + `\n… (diff cortado: ${linhas.length} linhas no total)` : diffTxt;

    // verificação feita por fora (o agy não roda comandos)
    let verif = null;
    if (o.verificar && j?.status === "SUCCESS") {
      const v = spawnSync(o.verificar, { cwd: raiz, shell: true, encoding: "utf8", timeout: 10 * 60 * 1000 });
      const saida = ((v.stdout || "") + (v.stderr || "")).trim().split("\n");
      verif = { cmd: o.verificar, ok: v.status === 0, final: saida.slice(-15).join("\n") };
    }

    const cotaDepois = lerCota();
    const consumo = (w) => {
      const a = cotaAntes?.[grupo]?.[w]?.restante, d = cotaDepois?.[grupo]?.[w]?.restante;
      return a !== undefined && d !== undefined ? Math.round((a - d) * 10000) / 100 : null; // em pontos percentuais
    };

    let resp = null;
    try { resp = JSON.parse(j?.response); } catch {}
    const status = j?.status !== "SUCCESS" ? (/timeout/i.test(textoErro) ? "timeout" : "falha")
      : fora.length ? "fora_do_escopo" : verif && !verif.ok ? "verificacao_falhou"
      : resp?.pronto === false ? "nao_concluido" : "ok";
    codigo = { ok: 0, falha: 3, timeout: 3, fora_do_escopo: 5, verificacao_falhou: 6, nao_concluido: 8 }[status];

    registrar({
      ...base, evento: "fim", status, duracao_s: duracao,
      tokens: j?.usage || null, consumo_5h_pp: consumo("5h"), consumo_semanal_pp: consumo("weekly"),
      cota_depois: cotaDepois, arquivos: mudados, fora_do_escopo: fora,
      verificacao: verif ? { cmd: verif.cmd, ok: verif.ok } : null,
      pronto_declarado: resp?.pronto ?? null, erro: status === "ok" ? undefined : corta(textoErro.trim(), 300),
    });

    // ---------- relatório curto para o orquestrador ----------
    const tok = j?.usage?.total_tokens;
    const out = [];
    out.push(`OPERÁRIO GOOGLE [${id}] status=${status} modelo=${modelo} tempo=${duracao}s tokens=${tok ?? "?"} cota5h=-${consumo("5h") ?? "?"}pp semanal=-${consumo("weekly") ?? "?"}pp`);
    if (resp) {
      out.push(`RESUMO: ${corta(resp.resumo, 800)}`);
      out.push(`PRONTO (segundo ele): ${resp.pronto ? "sim" : "não"}${resp.motivo ? " — " + corta(resp.motivo, 300) : ""}`);
    } else if (j?.response) out.push(`RESPOSTA: ${corta(j.response, 800)}`);
    if (status === "falha" || status === "timeout") out.push(`ERRO: ${corta(textoErro.trim(), 400)}`);
    out.push(`ARQUIVOS ALTERADOS: ${mudados.length ? mudados.join(", ") : "(nenhum)"}`);
    if (fora.length) out.push(`⚠ FORA DO ESCOPO: ${fora.join(", ")} — revise ou desfaça.`);
    if (verif) out.push(`VERIFICAÇÃO (${verif.cmd}): ${verif.ok ? "passou" : "FALHOU"}${verif.ok ? "" : "\n" + verif.final}`);
    if (diff) out.push("DIFF:\n" + diff);
    console.log(out.join("\n"));
    return codigo;
  } catch (e) {
    registrar({ ...base, evento: "erro", erro: corta(String(e?.stack || e), 400) });
    console.log(`ERRO no wrapper: ${e?.message || e}`);
    return 3;
  } finally {
    fs.rmSync(vaga, { force: true });
  }
}

main().then((c) => process.exit(c ?? 0));
