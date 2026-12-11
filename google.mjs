// Integração dos operários Google no servidor do escritório.
// Lê ~/.claude/operario-google/eventos.jsonl, bloqueio.json e conversas/<id>.jsonl (sem dependências).
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const DIR_GOOGLE = process.env.OPERARIO_GOOGLE_DIR || path.join(os.homedir(), ".claude", "operario-google");
const ARQ_EVENTOS = path.join(DIR_GOOGLE, "eventos.jsonl");
const DIR_CONVERSAS = path.join(DIR_GOOGLE, "conversas");
const ARQ_BLOQUEIO = path.join(DIR_GOOGLE, "bloqueio.json");
const ID_CONVERSA = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const COTA_MINIMA = 0.02;

const regEventos = { pos: 0, resto: "" };
const operarios = new Map(); // id -> estado interno do operário Google
const esteiras = new Map(); // esteiraId -> estado interno da esteira
let ultimaCota = null;
let ultimaCotaTs = 0;
let ultimaCotaOkTs = 0;
let ultimaCotaEsgotadaTs = 0;
let bloqueio = null;

const base = (p) => (p ? String(p).split(/[\\/]/).filter(Boolean).pop() : "");
const corta = (t, n) => {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

function limpaEstado() {
  regEventos.pos = 0;
  regEventos.resto = "";
  operarios.clear();
  esteiras.clear();
  ultimaCota = null;
  ultimaCotaTs = 0;
  ultimaCotaOkTs = 0;
  ultimaCotaEsgotadaTs = 0;
}

function totalTokens(t) {
  if (typeof t === "number") return Number.isFinite(t) ? t : 0;
  if (!t || typeof t !== "object") return 0;
  if (typeof t.total_tokens === "number" && Number.isFinite(t.total_tokens)) return t.total_tokens;
  return (Number(t.input_tokens ?? t.prompt_tokens) || 0)
    + (Number(t.output_tokens ?? t.completion_tokens) || 0)
    + (Number(t.cache_read_input_tokens ?? t.cached_tokens) || 0)
    + (Number(t.cache_creation_input_tokens) || 0);
}

function saidaTokens(t) {
  if (!t || typeof t !== "object") return 0;
  return Number(t.output_tokens ?? t.completion_tokens) || 0;
}

// Estimativa de quanto teria custado em API Claude Sonnet (in: US$2/M, out: US$10/M, cache read: US$0.1/M).
// Quando só temos total_tokens, assume distribuição típica de subagente (80% entrada, 20% saída = US$3.6/M).
function claudePoupadoDe(op) {
  if (!op.tokens || op.tokens <= 0) return 0;
  const t = op.tokensObj;
  if (t && typeof t === "object") {
    const inp = Number(t.input_tokens ?? t.prompt_tokens) || 0;
    const out = Number(t.output_tokens ?? t.completion_tokens) || 0;
    const cr = Number(t.cache_read_input_tokens ?? t.cached_tokens) || 0;
    const cc = Number(t.cache_creation_input_tokens) || 0;
    if (inp || out || cr || cc) return (inp * 2 + out * 10 + cc * 2.5 + cr * 0.1) / 1e6;
  }
  return (op.tokens * 3.6) / 1e6;
}

function descreveAcaoGoogle(ferramenta, alvo) {
  const f = String(ferramenta || "").trim();
  const a = String(alvo || "").trim();
  const arq = base(a) || corta(a, 28);
  const fLow = f.toLowerCase();
  if (!f && !a) return "";
  if (/^(read|read_file|view_file|view_file_outline|view_code_item)$/.test(fLow)) return "📖 lendo " + arq;
  if (/^(edit|edit_file|multiedit|replace_file_content|multi_replace_file_content)$/.test(fLow)) return "✏️ editando " + arq;
  if (/^(write|write_file|write_to_file)$/.test(fLow)) return "📝 escrevendo " + arq;
  if (/^(grep|grep_search|glob|find_by_name|list_dir)$/.test(fLow)) return "🔎 procurando " + corta(a, 24);
  if (/^(bash|powershell|run_command)$/.test(fLow)) return "▶ " + corta(a, 30);
  if (/^(websearch|search_web|webfetch)$/.test(fLow)) return "🌐 pesquisando " + corta(a, 24);
  if (fLow === "finish") return "📦 finalizando";
  return "⚙️ " + corta(f + (a ? " " + arq : ""), 32);
}

function descreveFimGoogle(op) {
  if (op.estado === "concluido") return op.resumo ? "✓ " + corta(op.resumo, 40) : "✓ concluído";
  if (op.statusDetalhe === "verificacao_falhou") return "✗ verificação falhou";
  if (op.statusDetalhe === "reprovado") return "✗ reprovado";
  if (op.statusDetalhe === "fora_do_escopo") return "⚠ fora do escopo";
  if (op.statusDetalhe === "timeout") return "⏱ tempo esgotado";
  if (op.statusDetalhe === "nao_concluido") return "✗ não concluiu";
  return "✗ " + corta(op.erro || op.statusDetalhe || "erro", 30);
}

function registraCota(cota, ts, depois) {
  if (!cota || typeof cota !== "object") return;
  if (ts >= ultimaCotaTs || !ultimaCota) {
    ultimaCota = cota;
    ultimaCotaTs = ts;
  }
  const rest = cota?.gemini?.["5h"]?.restante;
  if (depois && (typeof rest !== "number" || rest >= COTA_MINIMA) && ts >= ultimaCotaOkTs) {
    ultimaCotaOkTs = ts;
  }
}

function obtemOperario(o) {
  let op = operarios.get(o.id);
  if (!op) {
    op = {
      id: o.id,
      papel: o.papel || "criador",
      modelo: o.modelo || "",
      esteira: o.esteira || null,
      pasta: o.pasta || "",
      repo: o.repo || "",
      tarefa: "",
      inicio: 0,
      fim: 0,
      ultimo: 0,
      acao: "",
      passos: 0,
      estado: "fila",
      statusDetalhe: "",
      duracao_s: null,
      tokens: 0,
      saida: 0,
      tokensObj: null,
      consumo5h_pp: null,
      consumoSemanal_pp: null,
      resumo: "",
      erro: "",
      iniciou: false,
    };
    operarios.set(o.id, op);
  }
  if (o.papel) op.papel = o.papel;
  if (o.modelo) op.modelo = o.modelo;
  if (o.esteira) op.esteira = o.esteira;
  if (o.pasta) op.pasta = o.pasta;
  if (o.repo) op.repo = o.repo;
  if (o.tarefa) op.tarefa = o.tarefa;
  return op;
}

function processaEvento(o) {
  if (!o || typeof o !== "object") return;
  const ts = o.ts ? (Date.parse(o.ts) || 0) : 0;
  const ev = o.evento;

  if (o.cota_depois) registraCota(o.cota_depois, ts, true);
  else if (o.cota_antes) registraCota(o.cota_antes, ts, false);
  else if (o.cota) registraCota(o.cota, ts, false);

  if (ev === "esteira_inicio" && o.esteira) {
    const est = esteiras.get(o.esteira) || {
      id: o.esteira, titulo: "", repo: "", pasta: "", nivel: "",
      inicio: ts, ultimo: ts, fim: 0, status: "andamento",
      tentativas: 0, tokens: 0, consumo5h_pp: 0, duracao_s: 0,
    };
    if (o.titulo) est.titulo = o.titulo;
    if (o.repo) est.repo = o.repo;
    if (o.pasta) est.pasta = o.pasta;
    if (o.nivel) est.nivel = o.nivel;
    if (ts && (!est.inicio || ts < est.inicio)) est.inicio = ts;
    if (ts > est.ultimo) est.ultimo = ts;
    esteiras.set(o.esteira, est);
    return;
  }

  if (ev === "esteira_fim" && o.esteira) {
    const est = esteiras.get(o.esteira) || {
      id: o.esteira, titulo: "", repo: "", pasta: "", nivel: "",
      inicio: ts, ultimo: ts, fim: 0, status: "ok",
      tentativas: 0, tokens: 0, consumo5h_pp: 0, duracao_s: 0,
    };
    if (o.titulo) est.titulo = o.titulo;
    est.status = o.status || "ok";
    est.fim = ts;
    if (ts > est.ultimo) est.ultimo = ts;
    if (typeof o.tentativas === "number") est.tentativas = o.tentativas;
    if (typeof o.tokens === "number") est.tokens = o.tokens;
    if (typeof o.consumo_5h_pp === "number") est.consumo5h_pp = o.consumo_5h_pp;
    if (typeof o.duracao_s === "number") est.duracao_s = o.duracao_s;
    esteiras.set(o.esteira, est);
    return;
  }

  if (ev === "cota_esgotada" && ts >= ultimaCotaEsgotadaTs) ultimaCotaEsgotadaTs = ts;
  if (ev === "recusado" && o.motivo === "cota_bloqueada" && ts >= ultimaCotaEsgotadaTs) ultimaCotaEsgotadaTs = ts;

  if (!o.id) return;
  const op = obtemOperario(o);
  if (ts) {
    if (!op.inicio) op.inicio = ts;
    if (ts > op.ultimo) op.ultimo = ts;
  }

  if (ev === "fila") {
    if (!op.iniciou && !op.fim) {
      op.estado = "fila";
      op.acao = "⏳ na fila";
    }
  } else if (ev === "inicio") {
    op.iniciou = true;
    if (ts) op.inicio = ts;
    if (!op.fim) {
      op.estado = "trabalhando";
      if (!op.acao || op.acao === "⏳ na fila") op.acao = "🚀 iniciando";
    }
  } else if (ev === "progresso") {
    op.iniciou = true;
    if (typeof o.passos === "number") op.passos = o.passos;
    if (!op.fim) op.estado = "trabalhando";
    const d = descreveAcaoGoogle(o.ferramenta, o.alvo);
    if (d) op.acao = d;
  } else if (ev === "fim") {
    op.iniciou = true;
    op.fim = ts || Date.now();
    op.statusDetalhe = o.status || "ok";
    op.estado = o.status === "ok" ? "concluido" : "erro";
    if (typeof o.duracao_s === "number" && Number.isFinite(o.duracao_s)) op.duracao_s = o.duracao_s;
    if (o.tokens !== undefined && o.tokens !== null) {
      op.tokens = totalTokens(o.tokens);
      op.saida = saidaTokens(o.tokens);
      op.tokensObj = o.tokens;
    }
    if (typeof o.consumo_5h_pp === "number" && Number.isFinite(o.consumo_5h_pp)) op.consumo5h_pp = o.consumo_5h_pp;
    if (typeof o.consumo_semanal_pp === "number" && Number.isFinite(o.consumo_semanal_pp)) op.consumoSemanal_pp = o.consumo_semanal_pp;
    if (o.resumo) op.resumo = String(o.resumo);
    if (o.erro) op.erro = String(o.erro);
    op.acao = descreveFimGoogle(op);
  } else if (ev === "cota_esgotada") {
    op.iniciou = true;
    op.fim = ts || Date.now();
    op.estado = "sem_cota";
    op.statusDetalhe = "cota_esgotada";
    if (typeof o.duracao_s === "number" && Number.isFinite(o.duracao_s)) op.duracao_s = o.duracao_s;
    if (o.erro) op.erro = String(o.erro);
    op.acao = "🚫 cota esgotada";
  } else if (ev === "recusado") {
    op.fim = ts || Date.now();
    op.statusDetalhe = o.motivo || "recusado";
    if (o.motivo === "cota_bloqueada") {
      op.estado = "sem_cota";
      op.acao = "🚫 cota bloqueada";
    } else {
      op.estado = "erro";
      op.acao = "⏳ " + corta(o.motivo || "recusado", 24);
    }
  } else if (ev === "erro") {
    op.iniciou = true;
    op.fim = ts || Date.now();
    op.estado = "erro";
    op.statusDetalhe = "erro";
    if (o.erro) op.erro = String(o.erro);
    op.acao = "✗ " + corta(o.erro || "erro", 30);
  }
}

export async function varreGoogle() {
  try {
    const raw = await fsp.readFile(ARQ_BLOQUEIO, "utf8");
    bloqueio = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    bloqueio = null;
  }

  let st;
  try {
    st = await fsp.stat(ARQ_EVENTOS);
  } catch {
    if (regEventos.pos > 0 || operarios.size || esteiras.size) limpaEstado();
    return false;
  }

  if (st.size < regEventos.pos) limpaEstado();
  if (st.size === regEventos.pos) return false;

  const fh = await fsp.open(ARQ_EVENTOS, "r");
  try {
    const PEDACO = 8 * 1024 * 1024;
    while (regEventos.pos < st.size) {
      const n = Math.min(PEDACO, st.size - regEventos.pos);
      const buf = Buffer.alloc(n);
      const { bytesRead } = await fh.read(buf, 0, n, regEventos.pos);
      regEventos.pos += bytesRead;
      const texto = regEventos.resto + buf.toString("utf8", 0, bytesRead);
      const linhas = texto.split("\n");
      regEventos.resto = linhas.pop();
      for (const l of linhas) {
        const limpa = l.replace(/^\uFEFF/, "").trim();
        if (!limpa) continue;
        try { processaEvento(JSON.parse(limpa)); } catch { /* linha quebrada */ }
      }
      if (bytesRead === 0) break;
    }
  } finally {
    await fh.close();
  }
  return true;
}

export function estadoGoogle({ agora, limite, travadoMs, sumiuMs, claudeOperarios = 0 }) {
  const lista = [];
  const porPapel = { criador: 0, revisor: 0, leitor: 0 };
  let chTotal = 0, chOk = 0, chErro = 0, chSemCota = 0, chAtivas = 0;
  let tokens = 0, consumo5h = 0, consumoSemanal = 0, tempoS = 0, poupado = 0;

  for (const op of operarios.values()) {
    const refTs = op.ultimo || op.inicio || 0;
    if (refTs && refTs < limite) continue;

    let status = op.estado;
    if (status === "fila") {
      if (op.ultimo && agora - op.ultimo > sumiuMs) status = "sumiu";
      else status = "aguardando";
    } else if (status === "trabalhando") {
      if (op.ultimo && agora - op.ultimo > sumiuMs) status = "sumiu";
      else if (op.ultimo && agora - op.ultimo > travadoMs) status = "travado";
    }

    const duracao = op.duracao_s !== null
      ? op.duracao_s
      : op.fim && op.inicio && op.fim >= op.inicio
        ? Math.round((op.fim - op.inicio) / 100) / 10
        : null;

    if (op.iniciou) {
      chTotal++;
      porPapel[op.papel] = (porPapel[op.papel] || 0) + 1;
      if (status === "concluido") chOk++;
      else if (status === "sem_cota") chSemCota++;
      else if (status === "erro") chErro++;
      else if (status === "trabalhando" || status === "travado" || status === "aguardando") chAtivas++;
    }

    tokens += op.tokens || 0;
    if (typeof op.consumo5h_pp === "number" && op.consumo5h_pp > 0) consumo5h += op.consumo5h_pp;
    if (typeof op.consumoSemanal_pp === "number" && op.consumoSemanal_pp > 0) consumoSemanal += op.consumoSemanal_pp;
    if (typeof duracao === "number" && duracao > 0) tempoS += duracao;
    poupado += claudePoupadoDe(op);

    lista.push({
      pasta: op.pasta,
      repo: op.repo,
      item: {
        id: op.id,
        google: true,
        tipo: `google-${op.papel || "criador"}`,
        papel: op.papel || "criador",
        esteira: op.esteira || null,
        descricao: op.tarefa || "",
        modelo: op.modelo || "",
        status,
        statusDetalhe: op.statusDetalhe || "",
        acao: op.acao || "",
        desde: op.ultimo || op.inicio || agora,
        inicio: op.inicio || op.ultimo || agora,
        fim: op.fim || 0,
        ultimo: op.ultimo || op.inicio || agora,
        duracao_s: duracao,
        passos: op.passos || 0,
        tokens: op.tokens || 0,
        saida: op.saida || 0,
        custo: 0,
        consumo5h_pp: op.consumo5h_pp,
        consumoSemanal_pp: op.consumoSemanal_pp,
        resumo: op.resumo || "",
        erro: op.erro || "",
        profundidade: 1,
      },
    });
  }

  let estTotal = 0, estOk = 0, estAndamento = 0, estFalhas = 0;
  for (const est of esteiras.values()) {
    const refTs = est.ultimo || est.inicio || 0;
    if (refTs && refTs < limite) continue;
    estTotal++;
    if (est.status === "ok") estOk++;
    else if (est.status === "andamento") estAndamento++;
    else estFalhas++;
  }

  const bloqueioAtivo = Boolean(bloqueio?.ate && Date.parse(bloqueio.ate) > agora);
  const rest = ultimaCota?.gemini?.["5h"]?.restante;
  const cotaBaixa = typeof rest === "number" && rest < COTA_MINIMA;
  const semCota = bloqueioAtivo
    || cotaBaixa
    || (ultimaCotaEsgotadaTs >= limite && ultimaCotaEsgotadaTs >= ultimaCotaOkTs);

  return {
    operarios: lista,
    resumo: {
      esteiras: { total: estTotal, ok: estOk, emAndamento: estAndamento, falhas: estFalhas },
      chamadas: { total: chTotal, ok: chOk, erro: chErro, semCota: chSemCota, ativas: chAtivas, porPapel },
      tokens,
      consumo5h_pp: Math.round(consumo5h * 10000) / 10000,
      consumoSemanal_pp: Math.round(consumoSemanal * 10000) / 10000,
      tempo_s: Math.round(tempoS * 10) / 10,
      cota: ultimaCota,
      semCota,
      claudePoupadoUsd: Math.round(poupado * 10000) / 10000,
      claudeOperarios,
    },
  };
}

export async function leConversaGoogle(id) {
  if (typeof id !== "string" || !ID_CONVERSA.test(id)) {
    return { ok: false, status: 400, erro: "id inválido" };
  }
  const baseDir = path.resolve(DIR_CONVERSAS);
  const arq = path.resolve(baseDir, `${id}.jsonl`);
  if (!arq.startsWith(baseDir + path.sep)) {
    return { ok: false, status: 400, erro: "id inválido" };
  }
  let texto;
  try {
    texto = await fsp.readFile(arq, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return { ok: false, status: 404, erro: "conversa não encontrada" };
    return { ok: false, status: 500, erro: "erro ao ler conversa" };
  }
  const eventos = [];
  for (const linha of texto.split(/\r?\n/)) {
    const limpa = linha.replace(/^\uFEFF/, "").trim();
    if (!limpa) continue;
    try { eventos.push(JSON.parse(limpa)); } catch { /* linha quebrada */ }
  }
  return { ok: true, status: 200, eventos };
}
