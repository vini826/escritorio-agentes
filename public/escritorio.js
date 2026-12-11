// Escritório dos agentes: desenho em pixel art (tudo feito à mão aqui, sem imagens).
"use strict";

// ---------- medidas (pixels lógicos) ----------
const SALA_W = 336, SALA_H = 212, VAO = 10;
const PORTA = { x: 7, y: 194 };
const CORREDOR_Y = 194;
const MESAS_GERENTE = [20, 96, 172].map((x) => ({ x, y: 40, w: 48, h: 14 }));
const LINHAS = [88, 120, 152];
const ESTACOES = {
  obra: { nome: "OBRA", cols: [14, 62], corredor: [8, 54], rotuloX: 54 },
  qualidade: { nome: "QUALIDADE", cols: [118], corredor: [108], rotuloX: 134 },
  pesquisa: { nome: "PESQUISA", cols: [180], corredor: [170], rotuloX: 196 },
};
const COPA_X = 232;
const DIVISA_Y = 118; // copa (em cima, quem está pendente) x descanso (embaixo, quem está ocioso)
const MESAS_COPA = [{ x: 259, y: 88 }, { x: 309, y: 88 }];
const ASSENTOS = {
  copa: [
    { x: 247, y: 90, tipo: "cadeira" }, { x: 271, y: 90, tipo: "cadeira" }, { x: 297, y: 90, tipo: "cadeira" }, { x: 321, y: 90, tipo: "cadeira" },
    { x: 252, y: 64, tipo: "balcao" }, { x: 270, y: 64, tipo: "balcao" }, { x: 288, y: 64, tipo: "balcao" },
  ],
  descanso: [
    { x: 256, y: 168, tipo: "sofa" }, { x: 274, y: 168, tipo: "sofa" }, { x: 292, y: 168, tipo: "sofa" }, { x: 320, y: 160, tipo: "poltrona" },
  ],
};
function assentoExtra(area, i) {
  return area === "copa" ? { x: 250 + (i % 6) * 14, y: 112, tipo: "pe" } : { x: 250 + (i % 6) * 14, y: 200, tipo: "pe" };
}
const FRASES = {
  copa: [
    "e esse render, hein?", "o Higgsfield tá com fila hoje", "já já sai", "café tá bom hoje", "mais um cafezinho?",
    "quem fez esse café?", "e a sua tarefa, como tá?", "bora que o prazo aperta", "isso vai ficar bonito",
    "me passa o açúcar?", "fila de render é a fila do banco", "tô só esperando terminar", "viu o placar de custos?",
    "segunda-feira, né…", "daqui a pouco eu volto pra mesa",
  ],
};
// Frases do descanso citam a pessoa pelo nome definido por ela (sem nome: "você").
function frasesDescanso() {
  const nome = (dados.usuario || "").trim();
  return [
    "terminei minha parte", nome ? `esperando resposta de ${nome}…` : "esperando a sua resposta…", "alguém tem tarefa pra mim?", "que dia, hein",
    "vou tirar um cochilo", "pronto, entreguei", "bora um café?", nome ? `${nome} já viu?` : "você já viu?", "sofá bom esse",
  ];
}
const FUNCAO = {
  builder: "obra", designer: "obra", executor: "obra", "general-purpose": "obra", claude: "obra", fork: "obra",
  revisor: "qualidade", verificador: "qualidade",
  Explore: "pesquisa", "pesquisador-web": "pesquisa", "web-fetch": "pesquisa", Plan: "pesquisa", "claude-code-guide": "pesquisa",
  "google-criador": "obra", "google-revisor": "qualidade", "google-leitor": "pesquisa",
};
const COR_TIPO = {
  builder: "#f2b632", designer: "#e9609b", executor: "#b8bec8", "general-purpose": "#f4f1e8", claude: "#d97757", fork: "#d97757",
  revisor: "#4f8fe6", verificador: "#3fb56b", Explore: "#a06be6", "pesquisador-web": "#f08a3c", "web-fetch": "#e86f3a",
  Plan: "#36c2c2", "claude-code-guide": "#8fd14f",
  "google-criador": "#4285f4", "google-revisor": "#34a853", "google-leitor": "#fbbc05",
};
const COR_STATUS = {
  trabalhando: "#3fb56b", supervisionando: "#4f8fe6", esperando: "#e5484d", travado: "#f0a030",
  ocioso: "#a3a7b5", aguardando: "#b48cf0", casa: "#6b6f7d", concluido: "#6c7a89", sumiu: "#555a66",
  erro: "#ea4335", sem_cota: "#f08a3c",
};
const PISOS = [
  ["#b07a4a", "#a56f40", "#8c5c34"], ["#6f7f95", "#667589", "#55627a"], ["#5f8a6a", "#577f61", "#466a50"],
  ["#9a6f9e", "#8f6593", "#75527a"], ["#a68f5a", "#9b8452", "#806c42"],
];
const JAQUETAS = ["#2f3e63", "#4a2f5c", "#2e5a4c", "#5c3a2e", "#3a3a44", "#22465e"];
const CABELOS = ["#2a1c14", "#6b3f1f", "#d9b25f", "#1e1e1e", "#8c2f1f", "#b8b8c0"];
const PELES = ["#f2c9a0", "#d9a577", "#a8714a", "#7a4d30", "#f5d5b5"];

// ---------- sprites ----------
const GERENTE = [
  "............",
  "...hhhhhh...",
  "..hhhhhhhh..",
  "..hSSSSSSh..",
  "...SSSSSS...",
  "...SeSSeS...",
  "...SSSSSS...",
  "....SSSS....",
  "..JJWWWWJJ..",
  ".JJJWTTWJJJ.",
  ".SJJJTTJJJS.",
  ".SJJJTTJJJS.",
  "..JJJJJJJJ..",
  "...KKKKKK...",
];
const OPERARIO = [
  "....HHHH....",
  "...HHHHHH...",
  "..HHHHHHHH..",
  ".HHHHHHHHHH.",
  "...SSSSSS...",
  "...SeSSeS...",
  "...SSSSSS...",
  "....SSSS....",
  "..VCCCCCCV..",
  ".SVCCCCCCVS.",
  ".SVYYYYYYVS.",
  ".SVCCCCCCVS.",
  "..VCCCCCCV..",
  "...PPPPPP...",
];
const OPERARIO_GOOGLE = [
  "....WWWW....",
  "...WHHHHW...",
  "..WW1234WW..",
  ".WWWWWWWWWW.",
  "...SSSSSS...",
  "...SeSSeS...",
  "...SSSSSS...",
  "....SSSS....",
  "..VVWWWWVV..",
  ".SVVW14WVVS.",
  ".SVVW23WVVS.",
  ".SVVWWWWVVS.",
  "..VVVVVVVV..",
  "...PPPPPP...",
];
const PERNAS = {
  parado: ["...PP..PP...", "...PP..PP...", "...BB..BB..."],
  passoA: ["..PP....PP..", ".PP......PP.", ".BB......BB."],
  passoB: ["....PPPP....", "....PPPP....", "....BBBB...."],
};
const cacheSprite = new Map();
function sprite(linhas, paleta) {
  const chave = linhas.join("") + JSON.stringify(paleta);
  let c = cacheSprite.get(chave);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = 12; c.height = linhas.length;
  const g = c.getContext("2d");
  linhas.forEach((l, y) => [...l].forEach((ch, x) => {
    if (ch !== "." && paleta[ch]) { g.fillStyle = paleta[ch]; g.fillRect(x, y, 1, 1); }
  }));
  cacheSprite.set(chave, c);
  return c;
}
function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); }
function escurece(hex, f = 0.7) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) * f, g = ((n >> 8) & 255) * f, b = (n & 255) * f;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function paletaGerente(id, status) {
  const h = hash(id);
  return {
    h: CABELOS[h % CABELOS.length], S: PELES[(h >> 3) % PELES.length], e: "#1a1a1a",
    J: JAQUETAS[(h >> 5) % JAQUETAS.length], W: "#f1efe8", T: status === "esperando" ? "#e5484d" : "#c8302f",
    K: "#23252d", P: "#23252d", B: "#121212",
  };
}
function paletaOperario(id, tipo) {
  const h = hash(id);
  const cor = COR_TIPO[tipo] || `hsl(${hash(tipo) % 360} 65% 60%)`;
  return {
    H: cor, S: PELES[h % PELES.length], e: "#1a1a1a", V: cor, C: "#3b4a5a", Y: "#f6f0a8",
    P: "#2d3a6b", B: "#4a2f1d",
  };
}
function paletaGerenteGoogle(id, status) {
  const h = hash(id);
  return {
    h: CABELOS[h % CABELOS.length], S: PELES[(h >> 3) % PELES.length], e: "#1a1a1a",
    J: "#243b6b", W: "#f1efe8", T: status === "esperando" ? "#ea4335" : "#4285f4",
    K: "#23252d", P: "#23252d", B: "#121212",
  };
}
function paletaOperarioGoogle(id, tipo) {
  const h = hash(id);
  const cor = COR_TIPO[tipo] || "#4285f4";
  return {
    W: "#eef2f8", H: cor, V: cor,
    1: "#4285f4", 2: "#ea4335", 3: "#fbbc05", 4: "#34a853",
    S: PELES[h % PELES.length], e: "#1a1a1a",
    P: "#263248", B: "#1e2430",
  };
}
function nomeCurtoGoogle(tipo, papel) {
  const p = papel || String(tipo || "").replace(/^google-/, "") || "op";
  return "G·" + p;
}
function corpo(ent, pernas) {
  const base = ent.tipo === "gerente" ? GERENTE : ent.google ? OPERARIO_GOOGLE : OPERARIO;
  const p = pernas.map((l) => (ent.tipo === "gerente" ? l.replace(/P/g, "K") : l));
  return sprite([...base, ...p], ent.paleta);
}

// ---------- estado ----------
const tela = document.getElementById("tela");
const ctx = tela.getContext("2d");
let dados = { salas: [] };
let escala = 2, colunas = 1;
const salas = new Map(); // chave -> { info, ox, oy, idx, vagas: {obra:[], ...}, copa: [] }
const ents = new Map(); // id -> entidade
let primeiro = true;
let foco = null;
let mouse = null;

function sala(chave) {
  let s = salas.get(chave);
  if (!s) {
    s = { chave, idx: salas.size, vagas: { obra: [], qualidade: [], pesquisa: [] }, copa: [], descanso: [], mesas: [] };
    salas.set(chave, s);
  }
  return s;
}
function vagasEstacao(est) {
  const e = ESTACOES[est], lista = [];
  e.cols.forEach((x, ci) => LINHAS.forEach((y, li) => lista.push({ x, y, ci, li, corredor: e.corredor[ci] })));
  return lista;
}

let versaoDaPagina = null;
function aplicaEstado(e) {
  // Saiu versão nova do programa: recarrega a página para não ficar com o código antigo.
  if (e.versao) { if (versaoDaPagina && versaoDaPagina !== e.versao) { location.reload(); return; } versaoDaPagina = e.versao; }
  dados = e;
  const vistas = new Set();
  const visiveis = e.salas.filter((s) => s.gerentes.some((g) => g.status !== "casa" || ents.has(g.id)));
  // salas que não têm ninguém somem do desenho
  for (const k of [...salas.keys()]) if (!visiveis.some((s) => s.chave === k)) salas.delete(k);
  let i = 0;
  for (const s of visiveis) { sala(s.chave).info = s; sala(s.chave).idx = i++; }

  for (const s of visiveis) {
    const sl = sala(s.chave);
    const gerentes = s.gerentes.filter((g) => g.status !== "casa");
    const ids = gerentes.map((g) => g.id);
    sl.mesas = [0, 1, 2].map((i) => (ids.includes(sl.mesas[i]) ? sl.mesas[i] : null));
    for (const id of ids) if (!sl.mesas.includes(id)) { const livre = sl.mesas.indexOf(null); if (livre > -1) sl.mesas[livre] = id; }
    gerentes.forEach((g) => {
      const gi = Math.max(0, sl.mesas.indexOf(g.id));
      const semMesa = !sl.mesas.includes(g.id);
      vistas.add(g.id);
      let ent = ents.get(g.id);
      const mesa = MESAS_GERENTE[gi];
      const naMesa = { x: mesa.x + 16, y: mesa.y + 6 };
      const palGer = g.google ? paletaGerenteGoogle(g.id, g.status) : paletaGerente(g.id, g.status);
      if (!ent) {
        ent = { id: g.id, tipo: "gerente", google: !!g.google, sala: s.chave, x: naMesa.x, y: naMesa.y, caminho: [], paleta: palGer };
        ents.set(g.id, ent);
      }
      ent.dados = g; ent.google = !!g.google; ent.sala = s.chave; ent.mesa = mesa; ent.paleta = palGer;
      const destino = g.status === "aguardando" ? "copa" : g.status === "ocioso" || semMesa ? "descanso" : "mesa";
      const vaiPraCopa = destino !== "mesa";
      if (vaiPraCopa && ent.lugar !== destino) {
        const daMesa = !ent.lugar || ent.lugar === "mesa";
        soltaArea(sl, g.id);
        const alvo = pegaArea(sl, destino, g.id);
        ent.lugar = destino; ent.assento = alvo;
        const inicio = daMesa ? [{ x: ent.x, y: 66 }, { x: COPA_X - 4, y: 66 }] : [{ x: COPA_X - 4, y: ent.y }];
        ir(ent, [...inicio, { x: COPA_X - 4, y: alvo.y - 8 }, { x: alvo.x, y: alvo.y - 8 }, { x: alvo.x, y: alvo.y }], primeiro);
      } else if (!vaiPraCopa && ent.lugar !== "mesa") {
        soltaArea(sl, g.id);
        ent.lugar = "mesa"; ent.assento = naMesa;
        ir(ent, [{ x: COPA_X - 4, y: ent.y }, { x: COPA_X - 4, y: 66 }, { x: naMesa.x, y: 66 }, naMesa], primeiro || ent.caminho.length === 0 && ent.x === naMesa.x && ent.y === naMesa.y);
      } else if (!vaiPraCopa && ent.lugar === "mesa" && (ent.assento?.x !== naMesa.x || ent.assento?.y !== naMesa.y)) {
        ent.assento = naMesa; ir(ent, [{ x: ent.x, y: 66 }, { x: naMesa.x, y: 66 }, naMesa], false);
      }

      for (const a of g.equipe) {
        let op = ents.get(a.id);
        const ativo = a.status === "trabalhando" || a.status === "travado" || a.status === "aguardando";
        if (!op && !ativo) continue;
        vistas.add(a.id);
        const est = FUNCAO[a.tipo] || "obra";
        if (!op) {
          const vaga = pegaVaga(sl, est, a.id);
          const palOp = a.google ? paletaOperarioGoogle(a.id, a.tipo) : paletaOperario(a.id, a.tipo);
          op = { id: a.id, tipo: "operario", google: !!a.google, sala: s.chave, estacao: est, vaga, paleta: palOp, caminho: [] };
          const alvo = vaga ? { x: vaga.x + 12, y: vaga.y + 4 } : { x: ESTACOES[est].rotuloX + (hash(a.id) % 5) * 10 - 20, y: 182 };
          op.assento = alvo; op.base = alvo; op.lugar = vaga ? "mesa" : "pe";
          if (primeiro) { op.x = alvo.x; op.y = alvo.y; }
          else {
            op.x = PORTA.x; op.y = PORTA.y;
            const cx = vaga ? vaga.corredor : alvo.x;
            ir(op, [{ x: cx, y: CORREDOR_Y }, { x: cx, y: alvo.y - 10 }, { x: alvo.x, y: alvo.y - 10 }, alvo], false);
          }
          ents.set(a.id, op);
        }
        op.dados = a; op.chefe = g.id; op.google = !!a.google;
        if (op.tipo === "operario") op.paleta = a.google ? paletaOperarioGoogle(a.id, a.tipo) : paletaOperario(a.id, a.tipo);
        if (!ativo && !op.saindo) {
          op.saindo = true;
          soltaVaga(sl, op);
          if (op.lugar === "copa") {
            soltaArea(sl, op.id);
            ir(op, [{ x: COPA_X - 4, y: op.y }, { x: COPA_X - 4, y: CORREDOR_Y }, PORTA], false);
          } else {
            const cx = op.vaga ? op.vaga.corredor : op.x;
            ir(op, [{ x: op.x, y: op.y - 10 }, { x: cx, y: op.y - 10 }, { x: cx, y: CORREDOR_Y }, PORTA], false);
          }
          op.lugar = "saindo";
        } else if (!op.saindo) {
          const cx = op.vaga ? op.vaga.corredor : op.base.x;
          if (a.status === "aguardando" && op.lugar !== "copa") {
            const alvo = pegaArea(sl, "copa", op.id);
            const inicio = op.lugar === "mesa" ? [{ x: op.x, y: op.y - 10 }, { x: cx, y: op.y - 10 }, { x: cx, y: 66 }] : [{ x: op.x, y: 66 }];
            op.lugar = "copa"; op.assento = alvo;
            ir(op, [...inicio, { x: COPA_X - 4, y: 66 }, { x: COPA_X - 4, y: alvo.y - 8 }, { x: alvo.x, y: alvo.y - 8 }, alvo], primeiro);
          } else if (a.status !== "aguardando" && op.lugar === "copa") {
            soltaArea(sl, op.id);
            const b = op.base;
            op.lugar = op.vaga ? "mesa" : "pe"; op.assento = b;
            ir(op, [{ x: COPA_X - 4, y: op.y }, { x: COPA_X - 4, y: 66 }, { x: cx, y: 66 }, { x: cx, y: b.y - 10 }, { x: b.x, y: b.y - 10 }, b], false);
          }
        }
      }
    });
  }
  // quem sumiu do estado: gerente vai embora pela porta, operário some
  for (const [id, ent] of ents) {
    if (vistas.has(id) || ent.saindo) continue;
    if (ent.tipo === "gerente" && salas.has(ent.sala) && !primeiro) {
      ent.saindo = true; ent.lugar = "saindo";
      const sl = salas.get(ent.sala); soltaArea(sl, id);
      ir(ent, [{ x: ent.x, y: 66 }, { x: 8, y: 66 }, { x: 8, y: CORREDOR_Y }, PORTA], false);
    } else if (ent.tipo === "operario" && salas.has(ent.sala) && !primeiro) {
      ent.saindo = true; ent.lugar = "saindo";
      const sl = salas.get(ent.sala); soltaVaga(sl, ent);
      const cx = ent.vaga ? ent.vaga.corredor : ent.x;
      ir(ent, [{ x: ent.x, y: ent.y - 10 }, { x: cx, y: ent.y - 10 }, { x: cx, y: CORREDOR_Y }, PORTA], false);
    } else ents.delete(id);
  }
  primeiro = false;
  medidas();
  painel();
  painelEconomia();
  atualizaConversaSeAberta();
  for (const av of e.avisos || []) mostraAviso(av);
}

function fechaSalaVazia(chave) {
  const sl = salas.get(chave); if (!sl) return;
  const presente = (sl.info?.gerentes || []).some((g) => g.status !== "casa");
  const alguem = [...ents.values()].some((e) => e.sala === chave && e.tipo === "gerente");
  if (presente || alguem) return;
  for (const [id, e] of ents) if (e.sala === chave) ents.delete(id);
  salas.delete(chave);
  [...salas.values()].sort((a, b) => a.idx - b.idx).forEach((x, i) => (x.idx = i));
  medidas();
}

function pegaArea(sl, area, id) {
  const lista = sl[area];
  let i = lista.indexOf(id);
  if (i < 0) { i = lista.indexOf(null); if (i < 0) i = lista.length; lista[i] = id; }
  return i < ASSENTOS[area].length ? ASSENTOS[area][i] : assentoExtra(area, i);
}
function soltaArea(sl, id) {
  for (const area of ["copa", "descanso"]) sl[area] = sl[area].map((x) => (x === id ? null : x));
}
function pegaVaga(sl, est, id) {
  const todas = vagasEstacao(est);
  const usadas = sl.vagas[est];
  for (let i = 0; i < todas.length; i++) if (!usadas[i]) { usadas[i] = id; return { ...todas[i], i }; }
  return null;
}
function soltaVaga(sl, op) {
  if (op.vaga && sl.vagas[op.estacao][op.vaga.i] === op.id) sl.vagas[op.estacao][op.vaga.i] = null;
}
function ir(ent, pontos, instantaneo) {
  if (instantaneo) { const f = pontos[pontos.length - 1]; ent.x = f.x; ent.y = f.y; ent.caminho = []; return; }
  ent.caminho = pontos.map((p) => ({ x: p.x, y: p.y }));
}

// ---------- layout ----------
function medidas() {
  const palco = document.getElementById("palco");
  const n = Math.max(1, salas.size);
  const largura = palco.clientWidth - 16;
  const altura = palco.clientHeight - 16;
  // escolhe quantas colunas deixam todas as salas visíveis sem rolar, com o maior zoom possível
  colunas = 1; escala = 0;
  for (let c = 1; c <= n; c++) {
    const l = Math.ceil(n / c);
    const e = Math.min(3, largura / (c * (SALA_W + VAO) + VAO), altura / (l * (SALA_H + VAO + 14) + VAO));
    if (e > escala + 0.01) { escala = e; colunas = c; }
  }
  if (escala >= 2) escala = Math.floor(escala * 2) / 2;
  const linhas = Math.ceil(n / colunas);
  const lw = colunas * (SALA_W + VAO) + VAO, lh = linhas * (SALA_H + VAO + 14) + VAO;
  const dpr = window.devicePixelRatio || 1;
  tela.width = Math.round(lw * escala * dpr); tela.height = Math.round(lh * escala * dpr);
  tela.style.width = Math.round(lw * escala) + "px"; tela.style.height = Math.round(lh * escala) + "px";
  for (const sl of salas.values()) {
    sl.ox = VAO + (sl.idx % colunas) * (SALA_W + VAO);
    sl.oy = VAO + 14 + Math.floor(sl.idx / colunas) * (SALA_H + VAO + 14);
  }
  document.getElementById("vazio").hidden = salas.size > 0;
  tela.hidden = salas.size === 0;
}
window.addEventListener("resize", medidas);

// ---------- desenho ----------
let t = 0;
function r(x, y, w, h, cor) { ctx.fillStyle = cor; ctx.fillRect(x, y, w, h); }
function texto(s, x, y, tam, cor, alinha = "left", peso = "600") {
  ctx.font = `${peso} ${tam}px "Cascadia Mono", Consolas, monospace`;
  ctx.textAlign = alinha; ctx.textBaseline = "top"; ctx.fillStyle = cor; ctx.fillText(s, x, y);
}

function desenhaSala(sl) {
  const piso = PISOS[hash(sl.chave) % PISOS.length];
  // piso em tábuas
  for (let y = 28; y < SALA_H; y += 6)
    for (let x = 0; x < COPA_X; x += 24) {
      const off = ((y / 6) % 2) * 12;
      r(x + off - 12, y, 24, 6, piso[(x / 24 + y / 6) % 2 ? 0 : 1]);
      r(x + off - 12, y + 5, 24, 1, piso[2]);
    }
  r(-12, 28, 12, SALA_H - 28, piso[0]);
  // piso da copa (ladrilho)
  for (let y = 28; y < SALA_H; y += 8)
    for (let x = COPA_X; x < SALA_W; x += 8) r(x, y, 8, 8, ((x + y) / 8) % 2 ? "#e9e4d6" : "#cfc8b6");
  r(COPA_X - 2, 28, 2, SALA_H - 28, "#00000030");
  // parede do fundo
  r(0, 0, SALA_W, 28, "#e8dcc4");
  r(0, 22, SALA_W, 6, "#bfae8e");
  r(0, 27, SALA_W, 1, "#7d6c50");
  for (const wx of [14, 64, 236]) {
    r(wx, 4, 30, 15, "#6b5a40"); r(wx + 2, 6, 26, 11, "#9fd2ee"); r(wx + 2, 6, 26, 4, "#c4e6f7"); r(wx + 14, 6, 2, 11, "#6b5a40");
  }
  // placa com o nome da sala
  const nome = (sl.info?.nome || "").toUpperCase();
  ctx.font = `700 7px "Cascadia Mono", Consolas, monospace`;
  const pw = Math.min(170, ctx.measureText(nome).width + 12);
  r(SALA_W / 2 - pw / 2 - 1, 3, pw + 2, 15, "#000"); r(SALA_W / 2 - pw / 2, 4, pw, 13, "#2b3a2f");
  ctx.save(); ctx.beginPath(); ctx.rect(SALA_W / 2 - pw / 2 + 3, 4, pw - 6, 13); ctx.clip();
  texto(nome, SALA_W / 2, 7, 7, "#f2e7c4", "center", "700"); ctx.restore();
  // paredes laterais e porta
  r(0, 28, 3, SALA_H - 28, "#7d6c50"); r(SALA_W - 3, 28, 3, SALA_H - 28, "#7d6c50"); r(0, SALA_H - 3, SALA_W, 3, "#7d6c50");
  r(0, 178, 3, 30, piso[0]); r(0, 176, 5, 2, "#5a3d22"); r(0, 208, 5, 2, "#5a3d22");
  texto("PORTA", 5, 200, 4, "#00000070");
  // rótulos das estações
  for (const [k, e] of Object.entries(ESTACOES)) {
    texto(e.nome, e.rotuloX, 69, 6, "#ffffffb0", "center", "800");
    r(e.rotuloX - 20, 77, 40, 1, "#ffffff40");
  }
  // ---- COPA (em cima): balcão com cafeteira, micro-ondas, xícaras e geladeira
  r(238, 28, 82, 18, "#7a5a3c"); r(238, 28, 82, 4, "#c9b48f"); r(238, 45, 82, 2, "#4e3826");
  for (let x = 242; x < 318; x += 14) r(x, 34, 1, 10, "#5f452e"); // portas do armário
  r(244, 17, 16, 12, "#e4e4ea"); r(246, 19, 9, 7, "#2a2e38"); r(256, 20, 2, 6, "#9aa0ad"); // micro-ondas
  r(274, 15, 12, 14, "#2c2c34"); r(276, 17, 8, 4, "#5ee08a"); r(278, 23, 4, 4, "#111"); // cafeteira
  if (Math.floor(t / 700) % 2) r(279, 12, 1, 3, "#ffffff80"); else r(281, 11, 1, 3, "#ffffff80");
  r(292, 25, 3, 4, "#f4f1e8"); r(297, 25, 3, 4, "#e9609b"); r(302, 25, 3, 4, "#4f8fe6"); // xícaras
  r(308, 22, 9, 7, "#f2b632"); r(309, 21, 3, 2, "#3f9a4f"); // fruteira
  r(320, 12, 13, 34, "#dfe6ec"); r(320, 26, 13, 1, "#9aa6b2"); r(330, 16, 1, 6, "#9aa6b2"); r(330, 30, 1, 8, "#9aa6b2"); // geladeira
  texto("COPA", COPA_X + 52, 106, 6, "#9c8f73", "center", "800");
  // divisória baixa entre a copa e o descanso
  r(COPA_X, DIVISA_Y, SALA_W - COPA_X - 3, 4, "#8a7a5c"); r(COPA_X, DIVISA_Y, SALA_W - COPA_X - 3, 1, "#b5a47f");
  // ---- DESCANSO (embaixo): tapete, planta, abajur
  r(240, 136, 90, 64, "#5c6f8f"); r(242, 138, 86, 60, "#6c80a2");
  for (let x = 246; x < 326; x += 8) r(x, 196, 4, 2, "#5c6f8f"); // franja
  r(240, 128, 10, 10, "#7a4b2a"); r(238, 116 + 6, 14, 10, "#3f9a4f"); r(241, 119 + 6, 8, 5, "#55b865"); // planta
  r(326, 126, 2, 20, "#3a3a44"); r(321, 122, 12, 6, "#f2dd9a"); // abajur
  texto("DESCANSO", COPA_X + 52, 202, 6, "#c7d0e0", "center", "800");
}

function frenteMesaGerente(m, ligado, nome, google) {
  r(m.x, m.y + 4, m.w, m.h, "#5a3d22"); r(m.x, m.y + 4, m.w, 3, "#7a5432"); r(m.x + 2, m.y + m.h + 4, 3, 4, "#3a2716"); r(m.x + m.w - 5, m.y + m.h + 4, 3, 4, "#3a2716");
  // monitores
  for (const mx of [m.x + 27, m.x + 37]) {
    r(mx, m.y - 6, 10, 8, "#111"); r(mx + 1, m.y - 5, 8, 6, ligado ? (Math.floor(t / 400 + mx) % 3 ? "#4fa3e0" : "#63b8f0") : "#2a2e38");
    if (ligado) for (let i = 0; i < 3; i++) r(mx + 2, m.y - 4 + i * 2, 2 + ((t / 150 + i * 3 + mx) % 5 | 0), 1, "#d9f2ff");
    r(mx + 4, m.y + 2, 2, 2, "#111");
  }
  if (google) {
    r(m.x + 6, m.y + 8, 9, 1, "#4285f4"); r(m.x + 15, m.y + 8, 9, 1, "#ea4335");
    r(m.x + 24, m.y + 8, 9, 1, "#fbbc05"); r(m.x + 33, m.y + 8, 9, 1, "#34a853");
  }
  // placa de nome
  r(m.x + 6, m.y + 9, m.w - 12, 7, "#d8c79a"); r(m.x + 6, m.y + 15, m.w - 12, 1, "#8f7f55");
  ctx.save(); ctx.beginPath(); ctx.rect(m.x + 7, m.y + 9, m.w - 14, 7); ctx.clip();
  texto(google ? "GOOGLE" : nome ? curto(nome, 15) : "GERENTE", m.x + m.w / 2, m.y + 10.2, 4.2, "#3a2a14", "center", "800"); ctx.restore();
}
function frenteMesaOperario(v, ligado, cor, rotulo, google) {
  r(v.x, v.y + 2, 32, 12, "#8a6a48"); r(v.x, v.y + 2, 32, 3, "#a5845f"); r(v.x + 1, v.y + 14, 2, 4, "#5a3d22"); r(v.x + 29, v.y + 14, 2, 4, "#5a3d22");
  r(v.x + 20, v.y - 6, 10, 8, "#111"); r(v.x + 21, v.y - 5, 8, 6, ligado ? (cor || "#4fa3e0") : "#2a2e38");
  if (ligado) for (let i = 0; i < 3; i++) r(v.x + 22, v.y - 4 + i * 2, 1 + ((t / 120 + i * 2 + v.x) % 6 | 0), 1, "#ffffffcc");
  r(v.x + 24, v.y + 2, 2, 1, "#111");
  r(v.x + 6, v.y + 3, 10, 2, "#2c2c34"); // teclado
  if (google) {
    r(v.x + 21, v.y - 7, 2, 1, "#4285f4"); r(v.x + 23, v.y - 7, 2, 1, "#ea4335");
    r(v.x + 25, v.y - 7, 2, 1, "#fbbc05"); r(v.x + 27, v.y - 7, 2, 1, "#34a853");
    r(v.x + 1, v.y + 13, 8, 1, "#4285f4"); r(v.x + 9, v.y + 13, 7, 1, "#ea4335");
    r(v.x + 16, v.y + 13, 7, 1, "#fbbc05"); r(v.x + 23, v.y + 13, 8, 1, "#34a853");
  }
  if (rotulo) {
    ctx.save(); ctx.beginPath(); ctx.rect(v.x + 1, v.y + 6, 30, 7); ctx.clip();
    texto(rotulo, v.x + 16, v.y + 7, 4.2, "#2a1a0a", "center", "800"); ctx.restore();
  }
}

function andando(ent) { return ent.caminho.length > 0; }
function pernas(ent) {
  if (!andando(ent)) return PERNAS.parado;
  return Math.floor(t / 140) % 2 ? PERNAS.passoA : PERNAS.passoB;
}
function desenhaPessoa(ent, sentado) {
  const d = ent.dados || {};
  const trabalhando = d.status === "trabalhando";
  const bob = sentado && trabalhando && Math.floor(t / 260 + hash(ent.id)) % 2 ? 1 : 0;
  const img = corpo(ent, sentado ? PERNAS.parado : pernas(ent));
  const x = Math.round(ent.x - 6), y = Math.round(sentado ? ent.y - 18 + bob : ent.y - 17);
  if (d.status === "travado" || d.status === "casa") ctx.globalAlpha = 0.7;
  if (!sentado) r(x + 2, Math.round(ent.y) - 1, 8, 2, "#00000035");
  ctx.drawImage(img, x, y);
  ctx.globalAlpha = 1;
  ent.caixa = { x, y, w: 12, h: 17 };
}

function xicara(e, lado, sentado) {
  const x = Math.round(e.x) + (lado > 0 ? 4 : -7), y = Math.round(e.y) - (sentado ? 9 : 8);
  r(x, y, 3, 3, "#f4f1e8"); r(x, y, 3, 1, "#6b3f1f"); r(x + (lado > 0 ? 3 : -1), y + 1, 1, 1, "#f4f1e8");
  if (Math.floor((t + hash(e.id)) / 600) % 2) r(x + 1, y - 3, 1, 2, "#ffffff90");
}
// Quem está na copa (ou no descanso) com mais gente conversa: um fala de cada vez.
function conversa(e) {
  if ((e.lugar !== "copa" && e.lugar !== "descanso") || andando(e)) return null;
  const roda = [...ents.values()].filter((o) => o.sala === e.sala && o.lugar === e.lugar && !andando(o) && !o.saindo).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (roda.length < 2) return null;
  const vez = Math.floor(t / 3800);
  const fala = roda[vez % roda.length] === e;
  if (!fala) return { calado: true };
  const lista = e.lugar === "descanso" ? frasesDescanso() : FRASES[e.lugar];
  let frase = lista[hash(e.id + ":" + vez) % lista.length];
  if (e.lugar === "copa" && e.dados?.acao && hash("x" + vez) % 3 === 0) frase = "tô esperando " + e.dados.acao.replace(/^comando: /, "o comando ");
  return { frase };
}

function balao(ent) {
  const d = ent.dados; if (!d) return;
  const x = Math.round(ent.x), topo = Math.round(["mesa", "copa", "descanso"].includes(ent.lugar) && !andando(ent) ? ent.y - 20 : ent.y - 19);
  let txt = "", cor = "#fff", borda = "#000";
  const conv = !ent.saindo && !(foco === ent.id || mouse?.ent === ent) ? conversa(ent) : null;
  if (conv?.calado) return;
  if (ent.saindo && ent.tipo === "operario") {
    if (d.status === "sem_cota") { txt = "🚫 sem cota"; cor = "#ffe4cc"; borda = "#b85600"; }
    else if (d.status === "erro") { txt = d.acao || "✗ erro"; cor = "#ffd9da"; borda = "#b42318"; }
    else { txt = "✓ pronto"; cor = "#dff7e6"; }
  }
  else if (ent.saindo) txt = "👋 indo pra casa";
  else if (d.status === "sem_cota") { txt = "🚫 sem cota"; cor = "#ffe4cc"; borda = "#b85600"; }
  else if (d.status === "erro") { txt = d.acao || "✗ erro"; cor = "#ffd9da"; borda = "#b42318"; }
  else if (d.status === "esperando") { txt = Math.floor(t / 400) % 2 ? "❗ precisa de você" : "❗"; cor = "#ffd9da"; borda = "#a11"; }
  else if (d.status === "travado") { txt = "❓ sem sinal " + tempo(Date.now() - d.ultimo); cor = "#ffe8c2"; }
  else if (conv?.frase) { txt = "💬 " + conv.frase; cor = "#ffffff"; borda = "#333"; }
  else if (d.status === "aguardando") {
    const resta = d.ate ? Math.max(0, d.ate - Date.now()) : 0;
    txt = "☕ pendente: " + (d.acao || "algo terminar") + (resta ? " · volta em " + tempo(resta + 59000) : " · " + tempo(Date.now() - d.desde));
    cor = "#efe3ff"; borda = "#5b3b8c";
  }
  else if (d.status === "ocioso") { const ms = Date.now() - d.desde; txt = ms > 15 * 60000 ? (Math.floor(t / 600) % 2 ? "💤 z z" : "💤 z") : "✓ livre · " + tempo(ms); cor = "#eceff5"; }
  else if (d.status === "supervisionando") { const n = (d.equipe || []).filter((a) => a.status === "trabalhando").length; txt = `👀 ${n} na equipe`; cor = "#dbe8ff"; }
  else if (d.acao) txt = d.acao;
  if (!txt) return;
  const realce = foco === ent.id || mouse?.ent === ent;
  const max = realce ? 60 : conv?.frase ? 34 : d.status === "aguardando" ? 30 : 19;
  if (txt.length > max) txt = txt.slice(0, max - 1) + "…";
  ctx.font = `600 5px "Cascadia Mono", Consolas, monospace`;
  const w = Math.ceil(ctx.measureText(txt).width) + 6, h = 9;
  let bx = Math.round(x - w / 2);
  const sl = salas.get(ent.sala);
  bx = Math.max(2, Math.min(SALA_W - w - 2, bx));
  const by = topo - h - 3;
  r(bx - 1, by - 1, w + 2, h + 2, borda); r(bx, by, w, h, cor);
  r(x - 1, by + h + 1, 3, 1, borda); r(x, by + h + 2, 1, 1, borda);
  texto(txt, bx + 3, by + 2, 5, "#151515", "left", "600");
}
function plaquinha(ent) {
  const d = ent.dados; if (!d) return;
  if (ent.tipo === "gerente" && ent.lugar === "mesa" && !andando(ent)) return; // a mesa já diz
  if ((ent.lugar === "copa" || ent.lugar === "descanso") && !andando(ent) && foco !== ent.id && mouse?.ent !== ent) return; // muito perto: nome só no mouse
  const nome = ent.tipo === "gerente" ? curto(d.nome, 16) : ent.google ? nomeCurtoGoogle(d.tipo, d.papel) : d.tipo;
  ctx.font = `700 4.2px "Cascadia Mono", Consolas, monospace`;
  const w = Math.ceil(ctx.measureText(nome).width) + 4;
  if (ent.tipo === "operario" && ent.lugar === "mesa" && !andando(ent)) return; // nome na mesa
  r(Math.round(ent.x - w / 2), Math.round(ent.y + 2), w, 6, "#000000a0");
  texto(nome, ent.x, ent.y + 2.6, 4.2, "#fff", "center", "700");
}
function curto(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function tempo(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "agora";
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60);
  return h + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
}

function anda(dt) {
  const vel = 0.07 * dt; // px lógicos por ms
  for (const [id, ent] of ents) {
    if (!ent.caminho.length) continue;
    const alvo = ent.caminho[0];
    const dx = alvo.x - ent.x, dy = alvo.y - ent.y, dist = Math.hypot(dx, dy);
    if (dist <= vel) { ent.x = alvo.x; ent.y = alvo.y; ent.caminho.shift(); }
    else { ent.x += (dx / dist) * vel; ent.y += (dy / dist) * vel; }
    if (!ent.caminho.length && ent.saindo) {
      ents.delete(id);
      if (ent.tipo === "operario") { const sl = salas.get(ent.sala); if (sl) soltaVaga(sl, ent); }
      else fechaSalaVazia(ent.sala);
    }
  }
}

let antes = performance.now();
function quadro(agora) {
  const dt = Math.min(100, agora - antes); antes = agora; t = agora;
  anda(dt);
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, tela.width, tela.height);
  ctx.imageSmoothingEnabled = false;
  for (const sl of salas.values()) {
    if (sl.ox == null) continue;
    ctx.setTransform(escala * dpr, 0, 0, escala * dpr, sl.ox * escala * dpr, sl.oy * escala * dpr);
    // título acima da sala
    const info = sl.info || { gerentes: [] };
    const nTrab = info.gerentes.reduce((n, g) => n + g.equipe.filter((a) => a.status === "trabalhando").length + (g.status === "trabalhando" ? 1 : 0), 0);
    const nOc = info.gerentes.filter((g) => g.status === "ocioso").length;
    texto(`${info.caminho || ""}`, 0, -11, 5, "#8c90a3", "left", "500");
    texto(`${nTrab} trabalhando · ${nOc} ocioso${nOc === 1 ? "" : "s"}`, SALA_W, -11, 5, "#c9ccd8", "right", "700");
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, SALA_W, SALA_H); ctx.clip();
    desenhaSala(sl);

    const daSala = [...ents.values()].filter((e) => e.sala === sl.chave);
    const sentadoNaMesa = (e) => e.lugar === "mesa" && !andando(e) && e.x === e.assento?.x && e.y === e.assento?.y;
    // mesas de gerente
    MESAS_GERENTE.forEach((m, i) => {
      const id = sl.mesas[i];
      const ent = id && ents.get(id);
      const sentado = ent && ent.tipo === "gerente" && sentadoNaMesa(ent);
      const ligado = sentado && ["trabalhando", "supervisionando", "esperando"].includes(ent.dados?.status);
      r(m.x + 10, m.y - 10, 12, 14, "#262833"); r(m.x + 11, m.y - 9, 10, 4, "#363a48");
      if (sentado) desenhaPessoa(ent, true);
      if (id || i === 0) frenteMesaGerente(m, ligado, ent?.dados?.nome, !!ent?.google);
    });
    // mesas dos operários
    for (const est of Object.keys(ESTACOES)) {
      vagasEstacao(est).forEach((v, i) => {
        const id = sl.vagas[est][i];
        const ent = id && ents.get(id);
        const sentado = ent && sentadoNaMesa(ent);
        r(v.x + 7, v.y - 9, 10, 11, "#262833"); r(v.x + 8, v.y - 8, 8, 3, "#363a48");
        if (sentado) desenhaPessoa(ent, true);
        const cor = ent ? COR_TIPO[ent.dados?.tipo] : null;
        const rot = ent ? (ent.google ? nomeCurtoGoogle(ent.dados?.tipo, ent.dados?.papel) : curto(ent.dados?.tipo, 12)) : "";
        frenteMesaOperario(v, sentado && ent.dados?.status === "trabalhando", cor ? escurece(cor, 0.85) : null, rot, !!ent?.google);
        if (sentado && ent.dados?.status === "aguardando") { r(v.x + 2, v.y - 2, 4, 4, "#f4f1e8"); r(v.x + 2, v.y - 2, 4, 1, "#6b3f1f"); r(v.x + 6, v.y - 1, 1, 2, "#f4f1e8"); if (Math.floor(t / 500) % 2) r(v.x + 3, v.y - 5, 1, 2, "#ffffff90"); }
      });
    }
    const parado = (e, area, tipo) => e.lugar === area && !andando(e) && e.assento?.tipo === tipo;
    // copa: cadeiras (encosto), quem está sentado, assento da cadeira por cima das pernas, mesinha
    for (const a of ASSENTOS.copa) if (a.tipo === "cadeira") { r(a.x - 5, a.y - 14, 10, 6, "#4a5a78"); r(a.x - 5, a.y - 14, 10, 1, "#6a7c9c"); }
    for (const e of daSala) if (parado(e, "copa", "cadeira")) { desenhaPessoa(e, true); xicara(e, e.assento.x < 260 || (e.assento.x > 290 && e.assento.x < 310) ? 1 : -1, true); }
    for (const a of ASSENTOS.copa) if (a.tipo === "cadeira") { r(a.x - 6, a.y - 3, 12, 4, "#5a6b8a"); r(a.x - 5, a.y + 1, 1, 4, "#333a48"); r(a.x + 4, a.y + 1, 1, 4, "#333a48"); }
    for (const m of MESAS_COPA) {
      r(m.x - 6, m.y - 8, 12, 4, "#8a6a48"); r(m.x - 5, m.y - 9, 10, 1, "#a5845f"); r(m.x - 1, m.y - 4, 2, 7, "#5a3d22"); r(m.x - 4, m.y + 2, 8, 1, "#5a3d22");
      r(m.x - 3, m.y - 11, 2, 2, "#f4f1e8"); r(m.x + 1, m.y - 11, 3, 2, "#e8d9a8"); // xícara e biscoito
    }
    // descanso: sofá e poltrona
    r(244, 150, 58, 10, "#a8423c"); r(244, 150, 58, 3, "#c4544c");
    r(312, 144, 16, 10, "#3f7a6a"); r(312, 144, 16, 3, "#55a08c");
    for (const e of daSala) if (parado(e, "descanso", "sofa") || parado(e, "descanso", "poltrona")) { desenhaPessoa(e, true); if (e.dados?.status !== "ocioso" || Date.now() - e.dados.desde < 15 * 60000) xicara(e, 1, true); }
    r(244, 160, 58, 8, "#c4544c"); r(240, 152, 6, 18, "#8e3530"); r(300, 152, 6, 18, "#8e3530"); r(244, 167, 58, 2, "#6e2824");
    r(312, 154, 16, 7, "#55a08c"); r(309, 146, 4, 16, "#2f5f52"); r(327, 146, 4, 16, "#2f5f52");
    // em pé / andando (balcão da copa também: em pé, de xícara na mão)
    const sentadoFora = (e) => (e.lugar === "copa" || e.lugar === "descanso") && !andando(e) && e.assento && ["cadeira", "sofa", "poltrona"].includes(e.assento.tipo);
    const soltos = daSala.filter((e) => !sentadoNaMesa(e) && !sentadoFora(e)).sort((a, b) => a.y - b.y);
    for (const e of soltos) { desenhaPessoa(e, false); if ((e.lugar === "copa" || e.lugar === "descanso") && !andando(e)) xicara(e, 1, false); }
    // camada de cima: balões, nomes, marcação de foco
    for (const e of daSala) {
      plaquinha(e);
      if (foco === e.id && e.caixa) { const k = Math.floor(t / 300) % 2; r(e.caixa.x + 4, e.caixa.y - 16 - k, 4, 3, "#f2b632"); r(e.caixa.x + 5, e.caixa.y - 13 - k, 2, 2, "#f2b632"); }
    }
    const ordem = daSala.slice().sort((a, b) => (foco === a.id || mouse?.ent === a) - (foco === b.id || mouse?.ent === b) || a.y - b.y);
    for (const e of ordem) balao(e);
    ctx.restore();
  }
  requestAnimationFrame(quadro);
}
requestAnimationFrame(quadro);

// ---------- painel ----------
const NOME_MODELO = (m) => {
  const s = String(m || "");
  const x = s.match(/claude-(\w+)-(\d+)(?:-(\d+))?/);
  if (x) return x[1][0].toUpperCase() + x[1].slice(1) + " " + x[2] + (x[3] && x[3].length < 3 ? "." + x[3] : "");
  const g = s.match(/gemini-(\d+(?:\.\d+)?)-([a-z0-9]+)(?:-([a-z0-9]+))?/i);
  if (g) return "Gemini " + g[1] + " " + g[2][0].toUpperCase() + g[2].slice(1) + (g[3] ? " " + g[3] : "");
  return s;
};
const dinheiro = (v) => { v = Number(v) || 0; return "US$ " + (v < 10 ? v.toFixed(2) : v.toFixed(0)); };
const ROTULO = {
  trabalhando: "trabalhando", supervisionando: "esperando a equipe", esperando: "esperando você", travado: "sem sinal",
  ocioso: "ocioso", aguardando: "pendente", casa: "em casa", concluido: "concluído", sumiu: "sumiu",
  erro: "erro", sem_cota: "sem cota",
};
function formataDuracao(seg) {
  seg = Math.max(0, Math.round(Number(seg) || 0));
  if (seg < 60) return seg + " s";
  const m = Math.floor(seg / 60), s = seg % 60;
  if (m < 60) return m + " min" + (s ? " " + s + " s" : "");
  const h = Math.floor(m / 60), rm = m % 60;
  return h + " h" + (rm ? " " + rm + " min" : "");
}
function formataTokens(n) {
  n = Number(n) || 0;
  if (n >= 1e6) return (n / 1e6).toFixed(1) + " mi";
  if (n >= 1e3) return Math.round(n / 1e3) + " mil";
  return String(Math.round(n));
}

function painel() {
  const el = document.getElementById("ponto");
  const agora = Date.now();
  let n = { trab: 0, esp: 0, trav: 0, oc: 0, op: 0, pend: 0 }, custo = 0;
  let html = "";
  const casa = [];
  for (const s of dados.salas) {
    const presentes = s.gerentes.filter((g) => g.status !== "casa");
    for (const g of s.gerentes) {
      custo += g.custo + g.custoEquipe;
      if (g.status === "casa") { casa.push(g); continue; }
      if (g.status === "trabalhando" || g.status === "supervisionando") n.trab++;
      if (g.status === "esperando") n.esp++;
      if (g.status === "travado") n.trav++;
      if (g.status === "ocioso") n.oc++;
      if (g.status === "aguardando") n.pend++;
      for (const a of g.equipe) {
        if (a.status === "trabalhando") { n.trab++; n.op++; }
        if (a.status === "aguardando") { n.pend++; n.op++; }
        if (a.status === "travado") { n.trav++; n.op++; }
      }
    }
    if (!presentes.length) continue;
    html += `<div class="sala"><div class="cab"><b>${esc(s.nome)}</b><small title="${esc(s.caminho || "")}">${presentes.length} gerente${presentes.length > 1 ? "s" : ""}</small></div>`;
    for (const g of presentes) {
      const quando = g.status === "aguardando" ? "há " + tempo(agora - g.desde) : g.status === "ocioso" ? "há " + tempo(agora - g.desde) : g.status === "travado" ? "sem sinal há " + tempo(agora - g.ultimo) : "";
      if (g.google) {
        html += `<div class="pessoa${foco === g.id ? " foco" : ""}" data-id="${esc(g.id)}" data-google-gerente="1">
          <span class="bola st-${g.status}"></span>
          <span class="nome" title="${esc(g.nome)}"><span class="tag tag-g">G</span>${esc(g.nome)}</span>
          <span class="val">Google</span>
          <span class="meta">${ROTULO[g.status] || g.status}${quando ? " " + quando : ""}${g.acao && g.status !== "ocioso" ? " · " + esc(g.acao) : ""}</span>
        </div>`;
      } else {
        html += `<div class="pessoa${foco === g.id ? " foco" : ""}" data-id="${g.id}">
          <span class="bola st-${g.status}"></span>
          <span class="nome" title="${esc(g.nome)}">${esc(g.nome)}</span>
          <span class="val">${dinheiro(g.custo + g.custoEquipe)} <button class="acao" data-acao="abrir" data-app="${g.app || ""}" title="Abrir esta sessão no Claude">↗</button><button class="acao" data-acao="casa" data-id="${g.id}" title="Liberar pra casa. Volta sozinho se você mexer nessa sessão de novo.">🏠</button></span>
          <span class="meta">${ROTULO[g.status]}${quando ? " " + quando : ""} · ${NOME_MODELO(g.modelo)}${g.acao && g.status !== "ocioso" ? " · " + esc(g.acao) : ""}</span>
        </div>`;
      }
      const ativos = g.equipe.filter((a) => a.status === "trabalhando" || a.status === "travado" || a.status === "aguardando");
      const feitos = g.equipe
        .filter((a) => a.status === "concluido" || (a.google && (a.status === "erro" || a.status === "sem_cota")))
        .sort((a, b) => (b.fim || b.ultimo || 0) - (a.fim || a.ultimo || 0));
      for (const a of ativos) {
        if (a.google) {
          const stTxt = a.status === "aguardando" ? "na fila há " + tempo(agora - a.desde)
            : a.status === "travado" ? "sem sinal há " + tempo(agora - a.ultimo)
            : tempo(agora - a.inicio) + " trabalhando";
          html += `<div class="pessoa operario${foco === a.id ? " foco" : ""}" data-id="${esc(a.id)}" data-google="1">
            <span class="bola st-${a.status}"></span>
            <span class="nome" title="${esc(a.tipo + (a.descricao ? " · " + a.descricao : ""))}"><span class="tag tag-google" style="background:${COR_TIPO[a.tipo] || "#4285f4"}">${esc(nomeCurtoGoogle(a.tipo, a.papel))}</span>${esc(a.descricao || a.papel || "operário Google")}</span>
            <span class="val">${a.passos ? a.passos + "p " : ""}<button class="acao" data-acao="conversa" data-id="${esc(a.id)}" title="Ver conversa ao vivo">💬</button></span>
            <span class="meta">${stTxt}${a.modelo ? " · " + esc(NOME_MODELO(a.modelo)) : ""}${a.acao ? " · " + esc(a.acao) : ""}</span>
          </div>`;
        } else {
          html += `<div class="pessoa operario${foco === a.id ? " foco" : ""}" data-id="${a.id}">
            <span class="bola st-${a.status}"></span>
            <span class="nome" title="${esc(a.descricao)}"><span class="tag" style="background:${COR_TIPO[a.tipo] || "#ccc"}">${esc(a.tipo)}</span>${esc(a.descricao)}</span>
            <span class="val">${dinheiro(a.custo)}</span>
            <span class="meta">${a.status === "aguardando" ? "pendente há " + tempo(agora - a.desde) : a.status === "travado" ? "sem sinal há " + tempo(agora - a.ultimo) : tempo(agora - a.inicio) + " trabalhando"} · ${NOME_MODELO(a.modelo)} · ${esc(a.acao || "")}</span>
          </div>`;
        }
      }
      if (feitos.length) {
        const c = feitos.reduce((t, a) => t + (a.custo || 0), 0);
        const nErro = feitos.filter((a) => a.status === "erro").length;
        const nCota = feitos.filter((a) => a.status === "sem_cota").length;
        const nOk = feitos.length - nErro - nCota;
        const soGoogle = feitos.every((a) => a.google);
        let resumoFeitos;
        if (!nErro && !nCota && !soGoogle) {
          resumoFeitos = `${feitos.length} operário${feitos.length > 1 ? "s" : ""} já entregou · ${dinheiro(c)}`;
        } else {
          const partes = [];
          if (nOk) partes.push(`${nOk} concluído${nOk > 1 ? "s" : ""}`);
          if (nErro) partes.push(`${nErro} erro${nErro > 1 ? "s" : ""}`);
          if (nCota) partes.push(`${nCota} sem cota`);
          if (c > 0) partes.push(dinheiro(c));
          resumoFeitos = `${feitos.length} operário${feitos.length > 1 ? "s" : ""} (${partes.join(" · ")})`;
        }
        html += `<details class="concl"><summary>${resumoFeitos}</summary>${feitos.map((a) => {
          if (a.google) {
            const icone = a.status === "sem_cota" ? "🚫" : a.status === "erro" ? "✗" : "✓";
            const corIco = a.status === "sem_cota" ? "color:var(--sem-cota)" : a.status === "erro" ? "color:var(--erro)" : "";
            const dur = a.duracao_s != null ? formataDuracao(a.duracao_s) : tempo((a.fim || a.ultimo) - a.inicio);
            const extra = a.status === "sem_cota" ? "sem cota"
              : a.status === "erro" ? (a.statusDetalhe || "erro")
              : a.consumo5h_pp != null ? `-${a.consumo5h_pp.toFixed(2)}pp`
              : "Google";
            return `<div class="item-g" data-conversa="${esc(a.id)}" title="${esc((a.descricao || a.tipo) + " · clique para ver a conversa")}"><span style="${corIco}">${icone}</span> <span class="tag tag-google" style="background:${COR_TIPO[a.tipo] || "#4285f4"}">${esc(nomeCurtoGoogle(a.tipo, a.papel))}</span>${esc(a.descricao || a.papel || "")} · ${dur} · ${esc(extra)}</div>`;
          }
          return `<div title="${esc(a.descricao)}">✓ <span class="tag" style="background:${COR_TIPO[a.tipo] || "#ccc"}">${esc(a.tipo)}</span>${esc(a.descricao)} · ${tempo((a.fim || a.ultimo) - a.inicio)} · ${dinheiro(a.custo)}</div>`;
        }).join("")}</details>`;
      }
    }
    html += `</div>`;
  }
  if (casa.length) {
    html += `<details class="concl" style="margin:0 12px 10px"><summary>🏠 ${casa.length} em casa (ocioso há mais de 3 h)</summary>${casa
      .sort((a, b) => b.ultimo - a.ultimo)
      .map((g) => g.google
        ? `<div title="${esc(g.nome)}"><span class="tag tag-g">G</span>${esc(g.nome)} · desde ${new Date(g.desde).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</div>`
        : `<div title="${esc(g.nome)}"><button class="acao" data-acao="presente" data-id="${g.id}" title="Chamar de volta ao escritório">↩</button> ${esc(g.nome)} · ${g.liberado ? "liberado" : "desde"} ${new Date(g.desde).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${dinheiro(g.custo + g.custoEquipe)}</div>`)
      .join("")}</details>`;
  }
  const aberto = new Set([...el.querySelectorAll("details[open] summary")].map((s) => s.textContent.replace(/[\d.,$ US]+/g, "")));
  el.innerHTML = html || `<div class="legenda">Ninguém por aqui.</div>`;
  el.querySelectorAll("details summary").forEach((s) => { if (aberto.has(s.textContent.replace(/[\d.,$ US]+/g, ""))) s.parentElement.open = true; });
  document.getElementById("n-trab").textContent = n.trab;
  document.getElementById("n-esp").textContent = n.esp;
  document.getElementById("n-trav").textContent = n.trav;
  document.getElementById("n-oc").textContent = n.oc;
  document.getElementById("n-pend").textContent = n.pend;
  document.getElementById("n-op").textContent = n.op;
  document.getElementById("chip-esp").classList.toggle("alerta", n.esp > 0);
  document.getElementById("custo").textContent = dinheiro(custo);
  document.getElementById("janela").textContent = dados.janelaHoras || 12;
  document.title = (n.esp ? `(${n.esp}❗) ` : "") + "Escritório dos agentes";
}
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

document.getElementById("ponto").addEventListener("click", (ev) => {
  const bt = ev.target.closest("button.acao");
  if (bt) {
    ev.stopPropagation(); ev.preventDefault();
    if (bt.dataset.acao === "abrir") { abreNoClaude(bt.dataset.app); return; }
    if (bt.dataset.acao === "conversa") { foco = bt.dataset.id; painel(); abreConversaGoogle(bt.dataset.id); return; }
    bt.disabled = true;
    fetch("/liberar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: bt.dataset.id, modo: bt.dataset.acao }) });
    return;
  }
  const it = ev.target.closest(".item-g[data-conversa]");
  if (it) {
    foco = it.dataset.conversa;
    painel();
    abreConversaGoogle(it.dataset.conversa);
    return;
  }
  const p = ev.target.closest(".pessoa"); if (!p) return;
  foco = foco === p.dataset.id ? null : p.dataset.id;
  painel();
  if (p.dataset.google === "1") abreConversaGoogle(p.dataset.id);
  const ent = ents.get(foco); const sl = ent && salas.get(ent.sala);
  if (sl) document.getElementById("palco").scrollTo({ top: Math.max(0, (sl.oy - 20) * escala), behavior: "smooth" });
});

// ---------- economia Google ----------
function corBarraCota(frac) {
  if (frac < 0.1) return "#ea4335";
  if (frac < 0.25) return "#fbbc05";
  return "#34a853";
}
function formataReset(iso) {
  if (!iso) return "";
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "";
  return "em " + tempo(ms + 59000);
}
function barraCotaHtml(rotulo, bucket) {
  if (!bucket || typeof bucket.restante !== "number") return "";
  const frac = Math.max(0, Math.min(1, bucket.restante));
  const pct = Math.round(frac * 100);
  const reset = formataReset(bucket.reset);
  return `<div class="eco-barra-linha" title="${reset ? "renova " + esc(reset) : ""}">` +
    `<span>${esc(rotulo)}</span>` +
    `<span class="eco-barra"><i style="width:${pct}%;background:${corBarraCota(frac)}"></i></span>` +
    `<span>${pct}%${reset ? " · " + esc(reset) : ""}</span></div>`;
}
function painelEconomia() {
  const el = document.getElementById("economia");
  const chip = document.getElementById("chip-google");
  const g = dados.google;
  const ch = g?.chamadas || { total: 0, ok: 0, erro: 0, semCota: 0, ativas: 0, porPapel: {} };
  const est = g?.esteiras || { total: 0, ok: 0, emAndamento: 0, falhas: 0 };
  const temAlgo = Boolean(g && (ch.total || est.total || g.semCota || g.cota));
  if (chip) {
    chip.hidden = !Boolean(g && (ch.total || est.total || g.semCota));
    chip.classList.toggle("alerta-cota", Boolean(g?.semCota));
    if (g?.semCota) {
      chip.innerHTML = "🚫 <b>Google</b> sem cota";
    } else if (g) {
      chip.innerHTML = `<b>${ch.ativas || 0}</b> Google${ch.total ? ` · ≈ ${dinheiro(g.claudePoupadoUsd)} poupados` : ""}`;
    }
  }
  if (!el) return;
  if (!temAlgo) {
    el.innerHTML = `<div class="legenda" style="margin:0 12px 10px">Nenhum operário Google nas últimas ${dados.janelaHoras || 12} h.</div>`;
    return;
  }
  const p = ch.porPapel || {};
  const reset5h = formataReset(g.cota?.gemini?.["5h"]?.reset);
  const alertaCota = g.semCota
    ? `<div class="eco-alerta">🚫 Cota Google esgotada${reset5h ? " · renova " + esc(reset5h) : ""}</div>`
    : "";
  const barras = [
    barraCotaHtml("5h", g.cota?.gemini?.["5h"]),
    barraCotaHtml("semanal", g.cota?.gemini?.weekly),
  ].filter(Boolean).join("");
  const subCham = [
    `${ch.ok || 0} ✓`,
    `${ch.erro || 0} ✗`,
    ch.semCota ? `${ch.semCota} 🚫` : "",
    ch.ativas ? `${ch.ativas} ▶` : "",
  ].filter(Boolean).join(" · ");
  const subEst = [
    est.emAndamento ? `${est.emAndamento} rodando` : "",
    `${est.falhas || 0} falha${est.falhas === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
  const rodape = [
    g.consumo5h_pp > 0 ? `5h: -${g.consumo5h_pp.toFixed(2)} pp` : "",
    g.consumoSemanal_pp > 0 ? `sem: -${g.consumoSemanal_pp.toFixed(2)} pp` : "",
    `papéis: ${p.criador || 0} cri · ${p.revisor || 0} rev · ${p.leitor || 0} lei`,
  ].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("");
  el.innerHTML = `<div class="eco-card">${alertaCota}` +
    `<div class="eco-grade">` +
      `<div class="eco-box"><div class="lbl">Claude poupado</div><div class="num">≈ ${dinheiro(g.claudePoupadoUsd)}</div><div class="sub">${formataTokens(g.tokens)} tok · ${formataDuracao(g.tempo_s)}</div></div>` +
      `<div class="eco-box"><div class="lbl">Chamadas</div><div class="num">${ch.total || 0}</div><div class="sub">${subCham}</div></div>` +
      `<div class="eco-box"><div class="lbl">Esteiras</div><div class="num">${est.ok || 0}/${est.total || 0} ok</div><div class="sub">${subEst}</div></div>` +
      `<div class="eco-box"><div class="lbl">Google vs Claude</div><div class="num">${ch.total || 0} G · ${g.claudeOperarios || 0} C</div><div class="sub">nas últimas ${dados.janelaHoras || 12} h</div></div>` +
    `</div>` +
    (barras ? `<div class="eco-barras">${barras}</div>` : "") +
    `<div class="eco-rodape">${rodape}</div>` +
  `</div>`;
}

// ---------- conversa ao vivo (operários Google) ----------
let conversaId = null;
let conversaEventos = null;
let conversaErro = "";
let conversaAssinatura = "";
let conversaTimer = null;
let conversaStatusAnterior = "";

function encontraOperarioGoogle(id) {
  for (const s of dados.salas || [])
    for (const g of s.gerentes || [])
      for (const a of g.equipe || [])
        if (a.id === id && a.google) return a;
  return null;
}
function operarioAtivo(a) {
  return Boolean(a && (a.status === "trabalhando" || a.status === "aguardando" || a.status === "travado"));
}
function formataHoraEv(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
function paraPollingConversa() {
  if (conversaTimer) { clearInterval(conversaTimer); conversaTimer = null; }
}
function fechaConversaGoogle() {
  conversaId = null;
  conversaEventos = null;
  conversaErro = "";
  conversaAssinatura = "";
  conversaStatusAnterior = "";
  paraPollingConversa();
  const box = document.getElementById("conversa");
  if (box) { box.hidden = true; box.innerHTML = ""; }
}
function iniciaPollingConversa() {
  if (conversaTimer) return;
  conversaTimer = setInterval(() => {
    if (!conversaId) { paraPollingConversa(); return; }
    const atual = encontraOperarioGoogle(conversaId);
    carregaConversa(conversaId, false);
    if (atual && !operarioAtivo(atual)) paraPollingConversa();
  }, 2500);
}
function abreConversaGoogle(id) {
  if (!id) return;
  const mudou = conversaId !== id;
  conversaId = id;
  if (mudou) {
    conversaEventos = null;
    conversaErro = "";
    conversaAssinatura = "";
    conversaStatusAnterior = "";
  }
  const op = encontraOperarioGoogle(id);
  conversaStatusAnterior = op?.status || "";
  renderizaConversa(true);
  carregaConversa(id, true);
  paraPollingConversa();
  if (operarioAtivo(op)) iniciaPollingConversa();
  document.getElementById("conversa")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
async function carregaConversa(id, forcarScroll) {
  try {
    const r = await fetch("/google/conversa?id=" + encodeURIComponent(id), { cache: "no-store" });
    if (conversaId !== id) return;
    if (!r.ok) {
      conversaEventos = [];
      const op = encontraOperarioGoogle(id);
      conversaErro = r.status === 404
        ? (operarioAtivo(op) ? "Aguardando início da conversa…" : "Conversa não encontrada para este operário.")
        : "Não foi possível carregar a conversa (HTTP " + r.status + ").";
      renderizaConversa(forcarScroll);
      return;
    }
    const lista = await r.json();
    if (conversaId !== id) return;
    conversaErro = "";
    conversaEventos = Array.isArray(lista) ? lista : [];
    renderizaConversa(forcarScroll);
  } catch {
    if (conversaId !== id) return;
    conversaErro = "Erro ao buscar a conversa.";
    renderizaConversa(forcarScroll);
  }
}
function atualizaConversaSeAberta() {
  if (!conversaId) return;
  const op = encontraOperarioGoogle(conversaId);
  const st = op?.status || "";
  const ativo = operarioAtivo(op);
  renderizaConversa(false);
  if (ativo || (conversaStatusAnterior && conversaStatusAnterior !== st)) {
    carregaConversa(conversaId, false);
  }
  conversaStatusAnterior = st;
  if (ativo) iniciaPollingConversa();
  else paraPollingConversa();
}
function renderizaConversa(forcarScroll) {
  const box = document.getElementById("conversa");
  if (!box || !conversaId) return;
  box.hidden = false;
  const op = encontraOperarioGoogle(conversaId);
  const ativo = operarioAtivo(op);
  const tagCor = op ? (COR_TIPO[op.tipo] || "#4285f4") : "#4285f4";
  const rotulo = op ? nomeCurtoGoogle(op.tipo, op.papel) : "Google";
  const status = op?.status || "";
  const sub = [
    status ? (ROTULO[status] || status) : "",
    op?.modelo ? NOME_MODELO(op.modelo) : "",
    op?.acao || "",
  ].filter(Boolean).join(" · ");

  const corpoAnt = box.querySelector(".conv-corpo");
  const noFundo = forcarScroll || !corpoAnt || (corpoAnt.scrollHeight - corpoAnt.scrollTop - corpoAnt.clientHeight < 24);
  const promptAberto = Boolean(box.querySelector(".conv-ev.prompt[open]"));

  const assinatura = JSON.stringify([conversaId, status, sub, conversaErro, conversaEventos]);
  if (assinatura === conversaAssinatura && corpoAnt) return;
  conversaAssinatura = assinatura;

  let corpoHtml = "";
  if (conversaErro) {
    corpoHtml = `<div class="conv-vazio">${esc(conversaErro)}</div>`;
  } else if (!conversaEventos) {
    corpoHtml = `<div class="conv-vazio">Carregando conversa…</div>`;
  } else if (!conversaEventos.length) {
    corpoHtml = `<div class="conv-vazio">Sem eventos registrados ainda.</div>`;
  } else {
    const agrupados = [];
    for (const ev of conversaEventos) {
      const ant = agrupados[agrupados.length - 1];
      if (ev.t === "texto" && ant && ant.t === "texto") {
        ant._txt += String(ev.d ?? ev.texto ?? "");
      } else if (ev.t === "texto") {
        agrupados.push({ ...ev, _txt: String(ev.d ?? ev.texto ?? "") });
      } else {
        agrupados.push(ev);
      }
    }
    corpoHtml = agrupados.map((ev) => {
      const hora = formataHoraEv(ev.ts);
      const tsHtml = hora ? `<span class="conv-ts">${esc(hora)}</span>` : "";
      if (ev.t === "prompt") {
        return `<details class="conv-ev prompt"${promptAberto ? " open" : ""}><summary>${tsHtml}Prompt (${esc(ev.papel || "")}${ev.modelo ? " · " + esc(NOME_MODELO(ev.modelo)) : ""})</summary><pre>${esc(ev.texto || "")}</pre></details>`;
      }
      if (ev.t === "ferramenta") {
        return `<div class="conv-ev ferramenta">${tsHtml}⚙ <b>${esc(ev.nome || "ferramenta")}</b>${ev.alvo ? " " + esc(ev.alvo) : ""}</div>`;
      }
      if (ev.t === "texto") {
        return `<div class="conv-ev texto">${tsHtml}${esc(ev._txt)}</div>`;
      }
      if (ev.t === "fim") {
        return `<div class="conv-ev fim">${tsHtml}🏁 fim · ${esc(ev.status || "")}</div>`;
      }
      return `<div class="conv-ev">${tsHtml}${esc(JSON.stringify(ev))}</div>`;
    }).join("");
  }

  box.innerHTML =
    `<div class="conv-cab">` +
      `<span class="bola st-${esc(status || "ocioso")}"></span>` +
      `<span class="tag tag-google" style="background:${tagCor}">${esc(rotulo)}</span>` +
      `<span class="conv-tit" title="${esc(op?.descricao || conversaId)}">${esc(op?.descricao || conversaId)}</span>` +
      (ativo ? `<span class="conv-vivo">● ao vivo</span>` : "") +
      `<button class="acao" data-acao="fechar-conversa" title="Fechar conversa">✕</button>` +
    `</div>` +
    (sub ? `<div class="conv-sub" title="${esc(sub)}">${esc(sub)}</div>` : "") +
    `<div class="conv-corpo">${corpoHtml}</div>`;

  const corpo = box.querySelector(".conv-corpo");
  if (corpo && noFundo) corpo.scrollTop = corpo.scrollHeight;
}
document.getElementById("conversa")?.addEventListener("click", (ev) => {
  if (ev.target.closest('button[data-acao="fechar-conversa"]')) fechaConversaGoogle();
});

// dica ao passar o mouse
const dica = document.getElementById("dica");
tela.addEventListener("mousemove", (ev) => {
  const b = tela.getBoundingClientRect();
  const lx = (ev.clientX - b.left) / escala, ly = (ev.clientY - b.top) / escala;
  let achou = null;
  for (const e of ents.values()) {
    const sl = salas.get(e.sala); if (!sl || !e.caixa) continue;
    const x = lx - sl.ox, y = ly - sl.oy;
    if (x >= e.caixa.x - 2 && x <= e.caixa.x + 14 && y >= e.caixa.y - 2 && y <= e.caixa.y + 20) achou = e;
  }
  mouse = achou ? { ent: achou } : null;
  tela.style.cursor = achou ? "pointer" : "default";
  if (!achou) { dica.style.display = "none"; return; }
  const d = achou.dados || {};
  let linhas;
  if (achou.tipo === "gerente" && d.google) {
    const eq = d.equipe || [];
    linhas = [
      `GOOGLE · ${d.nome}`,
      `${ROTULO[d.status] || d.status}`,
      `equipe: ${eq.filter((a) => a.status === "trabalhando").length} trabalhando, ${eq.filter((a) => a.status === "concluido").length} concluídos`,
      eq.some((a) => a.status === "erro" || a.status === "sem_cota")
        ? `alertas: ${eq.filter((a) => a.status === "erro").length} erro, ${eq.filter((a) => a.status === "sem_cota").length} sem cota`
        : "",
    ];
  } else if (achou.tipo === "gerente") {
    linhas = [`GERENTE · ${d.nome}`, "🖱 clique para abrir esta sessão no Claude", `${ROTULO[d.status]} · ${NOME_MODELO(d.modelo)}`, d.acao ? `última ação: ${d.acao}` : "", `equipe: ${d.equipe.filter((a) => a.status === "trabalhando").length} trabalhando, ${d.equipe.filter((a) => a.status === "concluido").length} entregues`, `tokens: ${(d.tokens / 1e6).toFixed(1)} mi · ${dinheiro(d.custo)} (+ equipe ${dinheiro(d.custoEquipe)})`];
  } else if (achou.google) {
    const extraG = [
      d.passos ? `passos: ${d.passos}` : "",
      d.tokens ? `tokens: ${formataTokens(d.tokens)}` : "",
      d.consumo5h_pp != null ? `cota 5h: -${d.consumo5h_pp.toFixed(2)} pp` : "",
    ].filter(Boolean).join(" · ");
    linhas = [
      `OPERÁRIO GOOGLE · ${d.tipo}`,
      "🖱 clique para ver a conversa ao vivo",
      d.descricao,
      `${ROTULO[d.status] || d.status} há ${tempo(Date.now() - d.inicio)}${d.modelo ? " · " + NOME_MODELO(d.modelo) : ""}`,
      d.acao ? `agora: ${d.acao}` : "",
      extraG,
    ];
  } else {
    linhas = [`OPERÁRIO · ${d.tipo}`, "🖱 clique para abrir a sessão do gerente no Claude", d.descricao, `${ROTULO[d.status]} há ${tempo(Date.now() - d.inicio)} · ${NOME_MODELO(d.modelo)}`, d.acao ? `agora: ${d.acao}` : "", `tokens: ${(d.tokens / 1e3).toFixed(0)} mil · ${dinheiro(d.custo)}`];
  }
  dica.textContent = linhas.filter(Boolean).join("\n");
  dica.style.display = "block";
  dica.style.left = Math.min(window.innerWidth - 350, ev.clientX + 14) + "px";
  dica.style.top = ev.clientY + 14 + "px";
});
tela.addEventListener("mouseleave", () => { mouse = null; dica.style.display = "none"; });
function abreNoClaude(appId) {
  if (!appId) { mostraAviso({ tipo: "travado", id: "semapp", texto: "Essa sessão não foi achada no app do Claude (talvez tenha sido aberta no terminal)." }); return; }
  fetch("/abrir", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: appId }) });
}
function appDe(ent) {
  if (ent.tipo === "gerente") return ent.dados?.app;
  return ents.get(ent.chefe)?.dados?.app || dados.salas.flatMap((s) => s.gerentes).find((g) => g.id === ent.chefe)?.app;
}
tela.addEventListener("click", () => {
  if (!mouse) { foco = null; painel(); return; }
  foco = mouse.ent.id; painel();
  if (mouse.ent.google && mouse.ent.tipo === "operario") abreConversaGoogle(mouse.ent.id);
  else if (!mouse.ent.dados?.google) abreNoClaude(appDe(mouse.ent));
  const escId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(foco) : String(foco).replace(/"/g, '\\"');
  document.querySelector(`.pessoa[data-id="${escId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
});

// ---------- avisos e som ----------
let som = localStorage.getItem("escritorio-som") !== "0";
const btSom = document.getElementById("som");
const atualizaSom = () => (btSom.textContent = som ? "🔊 som" : "🔇 mudo");
atualizaSom();
btSom.onclick = () => { som = !som; localStorage.setItem("escritorio-som", som ? "1" : "0"); atualizaSom(); if (som) toca("concluido"); };
const btNotif = document.getElementById("notif");
btNotif.onclick = async () => {
  if (!("Notification" in window)) return alert("Este navegador não tem avisos do sistema.");
  const p = await Notification.requestPermission();
  btNotif.textContent = p === "granted" ? "🔔 avisos ligados" : "🔕 avisos negados";
};
if ("Notification" in window && Notification.permission === "granted") btNotif.textContent = "🔔 avisos ligados";

let audio;
function toca(tipo) {
  if (!som) return;
  try {
    audio = audio || new AudioContext();
    const notas = { concluido: [784, 1047], pronto: [659, 880, 1175], esperando: [880, 0, 880, 0, 880], travado: [330, 262] }[tipo] || [600];
    let q = audio.currentTime;
    for (const f of notas) {
      if (f) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = "square"; o.frequency.value = f;
        g.gain.setValueAtTime(0.06, q); g.gain.exponentialRampToValueAtTime(0.001, q + 0.12);
        o.connect(g).connect(audio.destination); o.start(q); o.stop(q + 0.13);
      }
      q += 0.11;
    }
  } catch { /* sem áudio */ }
}
const avisosVistos = new Map();
function mostraAviso(av) {
  const k = av.tipo + ":" + av.id;
  if (Date.now() - (avisosVistos.get(k) || 0) < 60000) return; // não repete o mesmo aviso
  avisosVistos.set(k, Date.now());
  const caixa = document.getElementById("avisos");
  const div = document.createElement("div");
  div.className = "aviso " + av.tipo;
  div.textContent = ({ concluido: "✓ ", pronto: "🔵 ", esperando: "❗ ", travado: "❓ ", voltou: "🚪 " }[av.tipo] || "") + av.texto;
  caixa.prepend(div);
  setTimeout(() => div.remove(), av.tipo === "esperando" ? 15000 : 7000);
  while (caixa.children.length > 5) caixa.lastChild.remove();
  toca(av.tipo);
  if (document.hidden && "Notification" in window && Notification.permission === "granted" && av.tipo !== "concluido")
    new Notification("Escritório dos agentes", { body: av.texto, tag: av.id + av.tipo });
}

// ---------- conexão ----------
function conecta() {
  const fonte = new EventSource("/eventos");
  fonte.onmessage = (m) => { try { aplicaEstado(JSON.parse(m.data)); } catch (e) { console.error(e); } };
  fonte.onerror = () => { fonte.close(); setTimeout(conecta, 2000); };
}
conecta();
setInterval(() => { if (dados.salas.length) painel(); if (dados.google) painelEconomia(); }, 30000);


// ---------- nome do usuário ----------
const btNome = document.getElementById("nome");
function atualizaNome() { btNome.textContent = "👤 " + (dados.usuario || "seu nome"); }
function abreJanelaNome() {
  if (document.getElementById("janela-nome")) return;
  const fundo = document.createElement("div");
  fundo.id = "janela-nome";
  fundo.innerHTML = '<div class="caixa" role="dialog" aria-modal="true" aria-labelledby="nome-tit"><h3 id="nome-tit">Como você quer ser chamado?</h3>' +
    '<input type="text" maxlength="30" autocomplete="off" spellcheck="false"><div class="bts"><button class="agora">Agora não</button><button class="salvar">Salvar</button></div></div>';
  document.body.appendChild(fundo);
  const campo = fundo.querySelector("input");
  campo.value = dados.usuario || "";
  const fecha = () => fundo.remove();
  const pula = () => { localStorage.setItem("escritorio-nome-pulado", "1"); fecha(); };
  const salva = async () => {
    const nome = campo.value.trim();
    try {
      const r = await fetch("/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome }) });
      if (!r.ok) { campo.style.borderColor = "#e5484d"; return; }
      dados.usuario = nome; atualizaNome();
    } catch { campo.style.borderColor = "#e5484d"; return; }
    fecha();
  };
  fundo.querySelector(".salvar").onclick = salva;
  fundo.querySelector(".agora").onclick = pula;
  fundo.addEventListener("keydown", (ev) => { if (ev.key === "Enter") salva(); else if (ev.key === "Escape") pula(); });
  campo.focus(); campo.select();
}
btNome.onclick = abreJanelaNome;
let nomeConferido = false;
const aplicaEstadoOriginal = aplicaEstado;
aplicaEstado = function (e) {
  aplicaEstadoOriginal(e);
  atualizaNome();
  if (!nomeConferido) { nomeConferido = true; if (!e.usuario && !localStorage.getItem("escritorio-nome-pulado")) abreJanelaNome(); }
};
