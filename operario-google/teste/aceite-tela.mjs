// Teste de aceite (mínimo, estático) da TELA dos operários Google. A conferência visual é feita depois no navegador.
// Uso: node operario-google/teste/aceite-tela.mjs
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const js = fs.readFileSync(path.join(RAIZ, "public", "escritorio.js"), "utf8");
const html = fs.readFileSync(path.join(RAIZ, "public", "index.html"), "utf8");
const falhas = [];
const confere = (c, m) => { if (!c) falhas.push(m); };

const chk = spawnSync(process.execPath, ["--check", path.join(RAIZ, "public", "escritorio.js")], { encoding: "utf8" });
confere(chk.status === 0, "public/escritorio.js tem erro de sintaxe: " + chk.stderr);
for (const t of ["google-criador", "google-revisor", "google-leitor"]) confere(js.includes(`"${t}"`) || js.includes(`'${t}'`) || js.includes(`${t}:`), `escritorio.js deveria ter cor/estação para ${t}`);
confere(js.includes("/google/conversa"), "escritorio.js deveria buscar /google/conversa para a conversa ao vivo");
confere(/sem_cota/.test(js), "escritorio.js deveria tratar o status sem_cota");
confere(/['"]erro['"]/.test(js), "escritorio.js deveria tratar o status erro");
confere(/\.google\b/.test(js), "escritorio.js deveria ler estado.google (economia)");
confere(/id=["']conversa/.test(html) || /conversa/.test(js), "deveria existir uma área de conversa ao vivo");
confere(/economia/i.test(html + js), "deveria existir um painel de economia");

if (falhas.length) { console.log("ACEITE TELA FALHOU:\n- " + falhas.join("\n- ")); process.exit(1); }
console.log("ACEITE TELA OK");
