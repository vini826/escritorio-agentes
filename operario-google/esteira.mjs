#!/usr/bin/env node
// Esteira do operário Google: leva UMA tarefa do começo ao commit, sem o orquestrador ler código.
//   criador → verificação → revisor → (reprovado? refaz com o retorno) → 2 falhas no mesmo modelo sobe na ESCADA → commit
//
// Uso:
//   node esteira.mjs --titulo "Botão azul" --tarefa "..." --pasta C:\repo --permitidos "a.css,b.js"
//        [--pronto "critério"] [--verificar "npm test"] [--nivel bracal|medio|dificil] [--sem-commit]
//        [--inicio <modelo>]   começa neste degrau (o orquestrador escolhe modelo e esforço; vence --nivel)
//        [--teto <modelo>]     não passa deste degrau (padrão: gemini-4-hydrogen-xhigh)
//        [--claude]            libera os degraus Claude (Sonnet → Opus). Só quando o Gemini já não deu conta.
//
// Escada: neon-low → neon-medium → neon-high → hydrogen-high → hydrogen-xhigh | sonnet-medium → sonnet-high → opus-medium → opus-high
// Gemini: 2 falhas por degrau. Claude: 1 falha por degrau. Revisor: sempre Gemini (Hydrogen), nunca Claude.
//
// Saída: uma linha de resultado + resumo da revisão.
// Código: 0 commitado | 4 cota | 10 ninguém conseguiu até o teto | 11 erro do wrapper | 2 argumentos

import path from "node:path";
import { args, executar, git, registrar, corta, ESCADA, ESCADA_GEMINI, ESCADA_CLAUDE, bloqueioAtivo } from "./operario-google.mjs";

const INICIO = { bracal: "gemini-4-neon-low", medio: "gemini-4-neon-high", dificil: "gemini-4-hydrogen-high" };
const TETO_PADRAO = ESCADA_GEMINI.at(-1);
const falhasPermitidas = (modelo) => (ESCADA_CLAUDE.includes(modelo) ? 1 : 2);

// revisor: sempre Gemini (barato) e diferente do criador; Hydrogen xhigh para trabalho de degrau alto
function modeloRevisor(criador) {
  const i = ESCADA.indexOf(criador);
  if (i < ESCADA.indexOf("gemini-4-hydrogen-high")) return "gemini-4-hydrogen-high";
  return criador === "gemini-4-hydrogen-xhigh" ? "gemini-4-hydrogen-high" : "gemini-4-hydrogen-xhigh";
}

async function main() {
  const o = args(process.argv.slice(2));
  if (!o.tarefa || !o.pasta || !o.permitidos) {
    console.log("Uso: --titulo \"...\" --tarefa \"...\" --pasta <repo> --permitidos \"a,b\" [--pronto ...] [--verificar \"cmd\"] [--nivel bracal|medio|dificil]");
    return 2;
  }
  const pasta = path.resolve(o.pasta);
  const raiz = git(pasta, "rev-parse", "--show-toplevel").out.trim();
  if (!raiz) { console.log("ERRO: não é repositório git."); return 2; }
  const baseCommit = git(raiz, "rev-parse", "HEAD").out.trim();
  const permitidos = String(o.permitidos).split(",").map((s) => s.trim()).filter(Boolean);
  const sujos = git(raiz, "status", "--porcelain", "--", ...permitidos).out.trim();
  if (sujos) { console.log(`ERRO: arquivos permitidos já têm mudanças não commitadas:\n${sujos}\nCommite ou descarte antes.`); return 2; }

  const idEsteira = `e-${Date.now().toString(36)}`;
  const titulo = o.titulo || corta(String(o.tarefa), 60);
  const inicioModelo = o.inicio || INICIO[o.nivel] || INICIO.bracal;
  const tetoModelo = o.teto || (o.claude ? ESCADA.at(-1) : TETO_PADRAO);
  let degrau = ESCADA.indexOf(inicioModelo);
  const tetoIdx = ESCADA.indexOf(tetoModelo);
  if (degrau < 0 || tetoIdx < 0 || tetoIdx < degrau) { console.log(`ERRO: --inicio/--teto inválidos. Degraus: ${ESCADA.join(", ")}`); return 2; }
  if (ESCADA_CLAUDE.includes(tetoModelo) && !o.claude) { console.log("ERRO: teto em modelo Claude exige --claude (decisão explícita do orquestrador)."); return 2; }
  let falhasNoDegrau = 0, contexto = "", tentativas = 0;
  const historico = [];
  let tokens = 0, cota = 0, tempo = 0;
  registrar({ evento: "esteira_inicio", esteira: idEsteira, titulo, repo: path.basename(raiz), pasta: raiz, nivel: o.nivel || "bracal", permitidos });

  const terminar = (status, linha, extra = {}) => {
    registrar({ evento: "esteira_fim", esteira: idEsteira, titulo, status, tentativas, historico, tokens, consumo_5h_pp: Math.round(cota * 100) / 100, duracao_s: Math.round(tempo), ...extra });
    console.log(linha);
  };

  while (degrau <= tetoIdx) {
    if (bloqueioAtivo()) { terminar("cota", `ESTEIRA[${idEsteira}] "${titulo}": PAROU — cota do Google bloqueada. Nada foi commitado.`); return 4; }
    const modelo = ESCADA[degrau];
    tentativas++;
    const c = await executar({ papel: "criador", tarefa: o.tarefa, pasta: raiz, permitidos: o.permitidos, pronto: o.pronto, verificar: o.verificar, contexto, modelo, esteira: idEsteira, timeout: o.timeout });
    tokens += c.tokens || 0; cota += c.consumo5h || 0; tempo += c.duracao || 0;
    if (c.codigo === 4) { terminar("cota", `ESTEIRA[${idEsteira}] "${titulo}": PAROU — ${c.texto}`); return 4; }
    if (c.codigo === 7) { tentativas--; continue; }
    if (c.codigo === 11) { terminar("erro_interno", `ESTEIRA[${idEsteira}] "${titulo}": PAROU — erro no wrapper (não é culpa do modelo): ${c.texto}`); return 11; }
    let reprovacao = "";
    if (c.codigo === 0) {
      const revisorModelo = modeloRevisor(modelo);
      const r = await executar({ papel: "revisor", tarefa: o.tarefa, pasta: raiz, permitidos: o.permitidos, pronto: o.pronto, base: baseCommit,
        "verificacao-ok": c.verif ? (c.verif.ok ? "sim" : "nao") : undefined, modelo: revisorModelo, esteira: idEsteira, timeout: o.timeout });
      tokens += r.tokens || 0; cota += r.consumo5h || 0; tempo += r.duracao || 0;
      if (r.codigo === 4) { terminar("cota", `ESTEIRA[${idEsteira}] "${titulo}": PAROU na revisão — ${r.texto}`); return 4; }
      if (r.codigo === 11) { terminar("erro_interno", `ESTEIRA[${idEsteira}] "${titulo}": PAROU na revisão — erro no wrapper (não é culpa do modelo): ${r.texto}. Mudanças deixadas sem commit.`); return 11; }
      historico.push({ modelo, criador: c.status, revisor: revisorModelo, revisao: r.status });
      if (r.codigo === 0) {
        let commit = null;
        if (!o["sem-commit"]) {
          const autor = git(raiz, "log", "-1", "--format=%an|%ae").out.trim().split("|");
          const arquivos = git(raiz, "status", "--porcelain", "-uall", "--", ...permitidos).out.split("\n").filter(Boolean).map((l) => l.slice(3));
          git(raiz, "add", "--", ...arquivos);
          const msg = `${titulo}\n\nFeito pelo operário Google (${modelo}), revisado por ${revisorModelo}.\nEsteira ${idEsteira}, ${tentativas} tentativa(s).\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
          const cm = git(raiz, "-c", `user.name=${autor[0] || "operario"}`, "-c", `user.email=${autor[1] || "operario@local"}`, "commit", "-q", "-m", msg);
          commit = cm.ok ? git(raiz, "rev-parse", "--short", "HEAD").out.trim() : null;
        }
        terminar("ok", `ESTEIRA[${idEsteira}] "${titulo}": ✅ APROVADO e ${commit ? `commitado ${commit}` : "NÃO commitado"} — feito por ${modelo}, revisado por ${revisorModelo}, ${tentativas} tentativa(s), ${Math.round(tempo)}s, ${tokens} tokens, cota5h -${cota.toFixed(2)}pp\nREVISÃO: ${corta(r.resp?.resumo, 400)}`, { commit, modelo, revisor: revisorModelo });
        return 0;
      }
      reprovacao = r.resp?.problemas?.length ? r.resp.problemas.map((p) => `- ${p}`).join("\n") : corta(r.texto, 1500);
    } else {
      historico.push({ modelo, criador: c.status });
      reprovacao = corta(c.texto, 1500);
    }
    contexto = reprovacao;
    falhasNoDegrau++;
    if (falhasNoDegrau >= falhasPermitidas(modelo)) { degrau++; falhasNoDegrau = 0; }
  }

  terminar("ninguem_conseguiu", `ESTEIRA[${idEsteira}] "${titulo}": ❌ NINGUÉM CONSEGUIU (do ${inicioModelo} ao ${tetoModelo}). Mudanças deixadas sem commit para análise.${ESCADA_CLAUDE.includes(tetoModelo) ? "" : " Se valer a pena, o orquestrador pode rodar de novo com --claude (Sonnet → Opus)."}\nÚLTIMO RETORNO:\n${corta(contexto, 1200)}`);
  return 10;
}

main().then((c) => process.exit(c ?? 0));
