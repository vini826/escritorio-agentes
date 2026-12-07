// Gera o ícone do programa (operário de capacete) em pixel art: .ico com 16, 32, 48 e 256 px e um PNG de prévia.
// Uso: node ferramentas/icone.mjs  -> programa/escritorio.ico e programa/escritorio.png
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESENHO = [
  "................",
  ".....hHHHHH.....",
  "....hHHHHHHH....",
  "...hHHHHHHHHH...",
  "..bbbbbbbbbbbb..",
  ".....SSSSSS.....",
  ".....SeSSeS.....",
  ".....SSSSSS.....",
  "......SmmS......",
  "....VVCCCCVV....",
  "...SVVCCCCVVS...",
  "...SVYYYYYYVS...",
  "...SVVCCCCVVS...",
  "....VVCCCCVV....",
  "....PPPPPPPP....",
  "................",
];
const COR = {
  h: [255, 214, 110], H: [242, 182, 50], b: [201, 140, 24], S: [242, 201, 160], e: [26, 26, 26], m: [196, 120, 96],
  V: [240, 138, 60], C: [59, 74, 90], Y: [246, 240, 168], P: [45, 58, 107],
};
const FUNDO = [38, 48, 64];

function pixels() {
  const px = [];
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const canto = (x === 0 || x === 15) && (y === 0 || y === 15);
      const c = DESENHO[y][x];
      if (canto) px.push([0, 0, 0, 0]);
      else if (COR[c]) px.push([...COR[c], 255]);
      else px.push([...FUNDO, 255]);
    }
  return px;
}
function amplia(px, n) {
  const t = 16 * n, out = new Array(t * t);
  for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) out[y * t + x] = px[Math.floor(y / n) * 16 + Math.floor(x / n)];
  return { t, out };
}
function png({ t, out }) {
  const linhas = Buffer.alloc(t * (t * 4 + 1));
  for (let y = 0; y < t; y++) {
    linhas[y * (t * 4 + 1)] = 0;
    for (let x = 0; x < t; x++) Buffer.from(out[y * t + x]).copy(linhas, y * (t * 4 + 1) + 1 + x * 4);
  }
  const bloco = (tipo, dados) => {
    const b = Buffer.alloc(12 + dados.length);
    b.writeUInt32BE(dados.length, 0); b.write(tipo, 4, "ascii"); dados.copy(b, 8);
    b.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(tipo, "ascii"), dados])), 8 + dados.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(t, 0); ihdr.writeUInt32BE(t, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", zlib.deflateSync(linhas)), bloco("IEND", Buffer.alloc(0))]);
}
function dib({ t, out }) {
  const cab = Buffer.alloc(40);
  cab.writeUInt32LE(40, 0); cab.writeInt32LE(t, 4); cab.writeInt32LE(t * 2, 8); cab.writeUInt16LE(1, 12); cab.writeUInt16LE(32, 14);
  const cor = Buffer.alloc(t * t * 4);
  for (let y = 0; y < t; y++)
    for (let x = 0; x < t; x++) {
      const [r, g, b, a] = out[(t - 1 - y) * t + x];
      cor.set([b, g, r, a], (y * t + x) * 4);
    }
  const mascara = Buffer.alloc(Math.ceil(t / 32) * 4 * t); // tudo 0: a transparência vem do alfa
  return Buffer.concat([cab, cor, mascara]);
}

const base = pixels();
const imagens = [16, 32, 48, 256].map((t) => ({ t, dados: t === 256 ? png(amplia(base, 16)) : dib(amplia(base, t / 16)) }));
const cab = Buffer.alloc(6 + 16 * imagens.length);
cab.writeUInt16LE(0, 0); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(imagens.length, 4);
let pos = cab.length;
imagens.forEach((im, i) => {
  const o = 6 + i * 16;
  cab[o] = im.t === 256 ? 0 : im.t; cab[o + 1] = im.t === 256 ? 0 : im.t;
  cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6);
  cab.writeUInt32LE(im.dados.length, o + 8); cab.writeUInt32LE(pos, o + 12);
  pos += im.dados.length;
});
fs.mkdirSync(path.join(raiz, "programa"), { recursive: true });
fs.writeFileSync(path.join(raiz, "programa", "escritorio.ico"), Buffer.concat([cab, ...imagens.map((i) => i.dados)]));
fs.writeFileSync(path.join(raiz, "programa", "escritorio.png"), png(amplia(base, 16)));
console.log("ícone gerado em programa/escritorio.ico");
