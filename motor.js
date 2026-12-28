// O motor (stockfish-18-lite-single.wasm) está dividido em partes por causa do limite de envio do GitHub.
// Este worker junta as partes quando o Stockfish pede o arquivo .wasm.
const PARTES = ['motor/stockfish.wasm.parte1', 'motor/stockfish.wasm.parte2', 'motor/stockfish.wasm.parte3'];
const buscar = self.fetch.bind(self);
self.fetch = async (url, opcoes) => {
  if (!String(url?.url ?? url).endsWith('.wasm')) return buscar(url, opcoes);
  const partes = await Promise.all(PARTES.map(async p => { const r = await buscar(p); if (!r.ok) throw new Error(p + ': ' + r.status); return r.arrayBuffer(); }));
  return new Response(new Blob(partes), { headers: { 'Content-Type': 'application/wasm' } });
};
importScripts('stockfish-18-lite-single.js');
