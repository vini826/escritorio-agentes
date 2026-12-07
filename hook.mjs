// Hook do Claude Code: avisa o escritório na hora (permissão pedida, prompt novo, fim de turno).
// Nunca bloqueia nem decide nada: só repassa o evento e sai. Se o escritório estiver fechado, ignora.
import http from "node:http";

const porta = Number(process.argv[2]) || process.env.ESCRITORIO_PORTA || 3300;
let corpo = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (corpo += c));
process.stdin.on("end", () => {
  const req = http.request(
    { host: "127.0.0.1", port: porta, path: "/hook", method: "POST", headers: { "content-type": "application/json" }, timeout: 400 },
    (res) => { res.resume(); res.on("end", () => process.exit(0)); },
  );
  req.on("error", () => process.exit(0));
  req.on("timeout", () => { req.destroy(); process.exit(0); });
  req.end(corpo);
});
setTimeout(() => process.exit(0), 1500).unref();
