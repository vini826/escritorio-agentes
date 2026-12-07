// Liga (ou desliga) o hook do escritório no ~/.claude/settings.json deste PC.
// Uso: node instalar.mjs [--porta N] -> liga, apontando para a pasta onde este arquivo está
//      node instalar.mjs --remover -> tira só as entradas do escritório
// Faz backup em ~/.claude/settings.json.escritorio.backup antes de mexer.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EVENTOS = ["Notification", "PermissionRequest", "UserPromptSubmit", "Stop"];
const aqui = path.dirname(fileURLToPath(import.meta.url));
const hook = path.join(aqui, "hook.mjs").replace(/\\/g, "/");
const arq = path.join(os.homedir(), ".claude", "settings.json");
const remover = process.argv.includes("--remover");
const iPorta = process.argv.indexOf("--porta");
const porta = iPorta > -1 ? Number(process.argv[iPorta + 1]) : 0;
const node = process.execPath.split(path.sep).join("/");
const comando = `"${node}" "${hook}"` + (porta ? ` ${porta}` : "");

let cfg = {};
if (fs.existsSync(arq)) {
  cfg = JSON.parse(fs.readFileSync(arq, "utf8"));
  fs.copyFileSync(arq, arq + ".escritorio.backup");
}
cfg.hooks ??= {};
const ehNosso = (g) => (g.hooks || []).some((h) => /escritorio-agentes|EscritorioAgentes/i.test(String(h.command || "")) || String(h.command || "").includes(hook));
for (const ev of EVENTOS) {
  const lista = (cfg.hooks[ev] || []).filter((g) => !ehNosso(g));
  if (!remover) lista.push({ matcher: "", hooks: [{ type: "command", command: comando, timeout: 3, async: true }] });
  if (lista.length) cfg.hooks[ev] = lista;
  else delete cfg.hooks[ev];
}
fs.mkdirSync(path.dirname(arq), { recursive: true });
fs.writeFileSync(arq, JSON.stringify(cfg, null, 2) + "\n");
console.log(remover ? "Hook do escritório removido." : `Hook ligado: ${hook}`);
console.log("Vale para as sessões do Claude Code abertas a partir de agora.");
