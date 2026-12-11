// agy FALSO para teste: simula cota esgotada (429) sem chamar o Google.
// Uso: $env:OPERARIO_GOOGLE_AGY = "<caminho>\agy-falso-429.mjs"
import fs from "node:fs";
const cont = process.env.AGY_FALSO_CONTADOR;
if (cont) fs.appendFileSync(cont, process.argv.slice(2, 3).join(" ") + "\n");
if (process.argv[2] === "usage") {
  const b = (w) => ({ window: w, remaining_fraction: 0.5, reset_time: new Date(Date.now() + 3600e3).toISOString() });
  console.log(JSON.stringify({ status: "SUCCESS", command: { data: { groups: [{ name: "Gemini Models", buckets: [b("weekly"), b("5h")] }] } } }));
  process.exit(0);
}
console.error('AGY_ERROR: {"short_error":"429 Too Many Requests: quota exceeded","status":"RESOURCE_EXHAUSTED","retryable":true}');
console.log(JSON.stringify({ status: "ERROR", response: "", error: "429 Too Many Requests: quota exceeded" }));
process.exit(1);
