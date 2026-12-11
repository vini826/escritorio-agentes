// Teste de aceite da integração dos operários Google no SERVIDOR do escritório.
// Sobe server.mjs numa porta de teste com um log falso e confere /estado e /google/conversa.
// Uso: node operario-google/teste/aceite-servidor.mjs   (sai 0 se passou)
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "og-aceite-"));
const projetos = path.join(tmp, "projetos"); fs.mkdirSync(projetos);
const dirLog = path.join(tmp, "og"); fs.mkdirSync(path.join(dirLog, "conversas"), { recursive: true });
// repositório git falso para a sala
const repo = path.join(tmp, "repo-falso"); fs.mkdirSync(repo);
const GIT = fs.existsSync("C:\\Program Files\\Git\\cmd\\git.exe") ? "C:\\Program Files\\Git\\cmd\\git.exe" : "git";
spawnSync(GIT, ["init", "-q"], { cwd: repo });
const pasta = repo.replace(/\\/g, "/");

const agora = Date.now();
const ts = (s) => new Date(agora - s * 1000).toISOString();
const base = (id, papel, modelo) => ({ id, papel, modelo, esteira: "e-1", pasta, repo: "repo-falso" });
const linhas = [
  { ts: ts(300), evento: "esteira_inicio", esteira: "e-1", titulo: "Botão azul", repo: "repo-falso", pasta, nivel: "bracal" },
  // g-a: criador trabalhando agora
  { ts: ts(60), ...base("g-a", "criador", "gemini-4-neon-low"), evento: "fila", tarefa: "Deixar o botão azul" },
  { ts: ts(50), ...base("g-a", "criador", "gemini-4-neon-low"), evento: "inicio", tarefa: "Deixar o botão azul" },
  { ts: ts(5), ...base("g-a", "criador", "gemini-4-neon-low"), evento: "progresso", ferramenta: "edit_file", alvo: "style.css", passos: 3 },
  // g-b: revisor que terminou ok
  { ts: ts(200), ...base("g-b", "revisor", "gemini-4-hydrogen-high"), evento: "inicio", tarefa: "Revisar botão" },
  { ts: ts(150), ...base("g-b", "revisor", "gemini-4-hydrogen-high"), evento: "fim", status: "ok", duracao_s: 50, tokens: { total_tokens: 20000 }, consumo_5h_pp: 0.2, consumo_semanal_pp: 0.05,
    cota_depois: { gemini: { "5h": { restante: 0.9, reset: ts(-3600) }, weekly: { restante: 0.8, reset: ts(-86400) } } }, resumo: "Aprovado" },
  // g-c: bateu na cota
  { ts: ts(100), ...base("g-c", "leitor", "gemini-4-neon-medium"), evento: "inicio", tarefa: "Ler server" },
  { ts: ts(90), ...base("g-c", "leitor", "gemini-4-neon-medium"), evento: "cota_esgotada", erro: "429" },
  // g-d: criador que falhou
  { ts: ts(80), ...base("g-d", "criador", "gemini-4-neon-high"), evento: "inicio", tarefa: "Outra coisa" },
  { ts: ts(70), ...base("g-d", "criador", "gemini-4-neon-high"), evento: "fim", status: "verificacao_falhou", duracao_s: 10, tokens: { total_tokens: 5000 }, consumo_5h_pp: 0.1 },
  { ts: ts(60), evento: "esteira_fim", esteira: "e-1", titulo: "Botão azul", status: "ok", tentativas: 1, tokens: 25000, consumo_5h_pp: 0.3, duracao_s: 60 },
];
fs.writeFileSync(path.join(dirLog, "eventos.jsonl"), linhas.map((l) => JSON.stringify(l)).join("\n") + "\n");
fs.writeFileSync(path.join(dirLog, "conversas", "g-a.jsonl"), [
  { ts: ts(50), t: "prompt", papel: "criador", modelo: "gemini-4-neon-low", texto: "Você é um operário CRIADOR..." },
  { ts: ts(40), t: "ferramenta", nome: "read_file", alvo: "style.css" },
  { ts: ts(30), t: "texto", d: "Vou trocar a cor do botão." },
].map((l) => JSON.stringify(l)).join("\n") + "\n");

const PORTA = 3391;
const srv = spawn(process.execPath, ["server.mjs", "--porta", String(PORTA), "--horas", "12", "--projetos", projetos],
  { cwd: RAIZ, env: { ...process.env, OPERARIO_GOOGLE_DIR: dirLog }, windowsHide: true });
let logSrv = ""; srv.stdout.on("data", (d) => (logSrv += d)); srv.stderr.on("data", (d) => (logSrv += d));

const falhas = [];
const confere = (cond, msg) => { if (!cond) falhas.push(msg); };
const pega = async (rota) => { const r = await fetch(`http://127.0.0.1:${PORTA}${rota}`); return { status: r.status, json: await r.json().catch(() => null) }; };

try {
  let e = null;
  for (let i = 0; i < 40 && !e; i++) { await new Promise((r) => setTimeout(r, 250)); try { e = (await pega("/estado")).json; } catch {} }
  if (!e) throw new Error("servidor não respondeu /estado\n" + logSrv);

  const ops = [];
  for (const sl of e.salas || []) for (const g of sl.gerentes || []) for (const a of g.equipe || []) ops.push({ ...a, _sala: sl });
  const op = (id) => ops.find((a) => a.id === id);
  confere(op("g-a"), "g-a não aparece em nenhuma equipe de nenhuma sala");
  confere(op("g-a")?.google === true, "g-a deveria ter google: true");
  confere(op("g-a")?.tipo === "google-criador", `g-a tipo deveria ser google-criador (veio ${op("g-a")?.tipo})`);
  confere(op("g-a")?.status === "trabalhando", `g-a status deveria ser trabalhando (veio ${op("g-a")?.status})`);
  confere(String(op("g-a")?.acao || "").includes("style.css"), `g-a acao deveria citar style.css (veio ${op("g-a")?.acao})`);
  confere(op("g-a")?.modelo === "gemini-4-neon-low", "g-a modelo errado");
  confere((op("g-a")?._sala?.caminho || "").toLowerCase().replace(/\\/g, "/") === pasta.toLowerCase(), `g-a deveria estar na sala do repo-falso (sala ${op("g-a")?._sala?.caminho})`);
  confere(op("g-b")?.status === "concluido", `g-b status deveria ser concluido (veio ${op("g-b")?.status})`);
  confere(op("g-b")?.tipo === "google-revisor", "g-b tipo deveria ser google-revisor");
  confere(op("g-c")?.status === "sem_cota", `g-c status deveria ser sem_cota (veio ${op("g-c")?.status})`);
  confere(op("g-d")?.status === "erro", `g-d status deveria ser erro (veio ${op("g-d")?.status})`);

  const g = e.google;
  confere(g && typeof g === "object", "estado deveria ter o campo google (economia)");
  confere(g?.esteiras?.total === 1 && g?.esteiras?.ok === 1, `google.esteiras deveria ser {total:1, ok:1} (veio ${JSON.stringify(g?.esteiras)})`);
  confere(g?.chamadas?.total === 4, `google.chamadas.total deveria ser 4 (veio ${g?.chamadas?.total})`);
  confere(g?.chamadas?.porPapel?.criador === 2 && g?.chamadas?.porPapel?.revisor === 1 && g?.chamadas?.porPapel?.leitor === 1, `google.chamadas.porPapel errado: ${JSON.stringify(g?.chamadas?.porPapel)}`);
  confere(g?.tokens === 25000, `google.tokens deveria ser 25000 (veio ${g?.tokens})`);
  confere(Math.abs((g?.consumo5h_pp ?? -1) - 0.3) < 1e-9, `google.consumo5h_pp deveria ser 0.3 (veio ${g?.consumo5h_pp})`);
  confere(typeof g?.tempo_s === "number" && g.tempo_s >= 60, `google.tempo_s deveria somar as durações (veio ${g?.tempo_s})`);
  confere(g?.cota?.gemini?.["5h"]?.restante === 0.9, "google.cota deveria trazer a última cota_depois conhecida");
  confere(g?.semCota === true, "google.semCota deveria ser true (houve cota_esgotada)");
  confere(typeof g?.claudePoupadoUsd === "number" && g.claudePoupadoUsd > 0, `google.claudePoupadoUsd deveria ser > 0 (veio ${g?.claudePoupadoUsd})`);
  confere(typeof g?.claudeOperarios === "number", "google.claudeOperarios (quantos subagentes Claude na janela) deveria ser número");

  const c = await pega("/google/conversa?id=g-a");
  confere(c.status === 200 && Array.isArray(c.json) && c.json.length === 3, `/google/conversa?id=g-a deveria devolver array com 3 eventos (status ${c.status})`);
  const ruim = await pega("/google/conversa?id=..%2F..%2Fsegredo");
  confere(ruim.status === 400 || ruim.status === 404, `/google/conversa com id inválido deveria dar 400/404 (deu ${ruim.status})`);
} catch (err) {
  falhas.push(String(err?.message || err));
} finally {
  srv.kill();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

if (falhas.length) { console.log("ACEITE FALHOU:\n- " + falhas.join("\n- ")); process.exit(1); }
console.log("ACEITE OK"); process.exit(0);
