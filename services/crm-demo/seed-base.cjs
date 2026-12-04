// Dati DIMOSTRATIVI del CRM di prova (mai usati sul database reale): mandanti,
// clienti e ordini fittizi con domini .invalid, generati in modo deterministico.
function seedBase() {
let s = 20261203; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const L = (v) => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const U = (p, n) => `${p}${String(n).padStart(12, '0')}`; // uuid helper: p = 8-4-4-4- prefix
const UID = '11111111-1111-4111-8111-111111111111';
const UID2 = '22222222-2222-4222-8222-222222222222';
const out = [];
out.push(`insert into auth.users (id, email, raw_user_meta_data) values ('${UID}', 'demo@amg.invalid', '{"full_name":"Tommaso Salti (demo)"}'), ('${UID2}', 'collega@amg.invalid', '{"full_name":"Collega Demo"}') on conflict do nothing;`);
out.push(`select set_config('request.jwt.claims', '{"sub":"${UID}","role":"authenticated"}', false), set_config('request.jwt.claim.sub', '${UID}', false);`);
out.push(`insert into public.profiles (id, full_name, email) values ('${UID}', 'Tommaso Salti (demo)', 'demo@amg.invalid'), ('${UID2}', 'Collega Demo', 'collega@amg.invalid') on conflict (id) do nothing;`);
out.push(`insert into public.agency_members (user_id, username, full_name, is_owner, active) values ('${UID}', 'tommaso', 'Tommaso Salti (demo)', true, true), ('${UID2}', 'collega', 'Collega Demo', false, true) on conflict do nothing;`);

const aziende = [
  { id: U('a0000000-0000-4000-8000-', 1), nome: 'Demo Succhi Frutta Srl', citta: 'Bolzano', perc: 8, colore: '#2563eb' },
  { id: U('a0000000-0000-4000-8000-', 2), nome: 'Birrificio Dimostrativo Artigianale delle Colline Toscane', citta: 'Siena', perc: 10, colore: '#d97706' },
  { id: U('a0000000-0000-4000-8000-', 3), nome: 'Acque Minerali Demo SpA', citta: 'Lucca', perc: 6, colore: '#059669' },
];
for (const a of aziende) out.push(`insert into public.aziende (id, user_id, nome, settore, citta, email, telefono, provvigione_percentuale, colore, status) values (${L(a.id)}, '${UID}', ${L(a.nome)}, 'Beverage', ${L(a.citta)}, 'ordini@demo-azienda.invalid', '0471 000000', ${a.perc}, ${L(a.colore)}, 'attivo');`);
const catalog = {
  0: { brand: ['Frutta Viva', 'Linea Bar'], items: [['Succo pesca 200ml vetro', '200ml', 24, 0.62], ['Succo pera 200ml vetro', '200ml', 24, 0.62], ['Succo albicocca 200ml vetro', '200ml', 24, 0.62], ['Succo ACE 200ml vetro', '200ml', 24, 0.65], ['Spremuta arancia rossa 200ml', '200ml', 24, 0.78], ['Succo mirtillo 200ml vetro', '200ml', 24, 0.74], ['Nettare mela verde 1L', '1000ml', 6, 1.85], ['Nettare ananas 1L', '1000ml', 6, 1.9], ['Tè freddo pesca 330ml lattina', '330ml', 24, 0.58], ['Tè freddo limone 330ml lattina', '330ml', 24, 0.58], ['Succo pomodoro 200ml vetro', '200ml', 24, 0.7], ['Smoothie frutti rossi 250ml', '250ml', 12, 1.35]] },
  1: { brand: ['Collina', 'Riserva'], items: [['Birra bionda 33cl vetro', '330ml', 24, 1.15], ['Birra ambrata 33cl vetro', '330ml', 24, 1.25], ['Birra rossa doppio malto 33cl', '330ml', 24, 1.4], ['Birra weiss 50cl vetro', '500ml', 12, 1.95], ['Birra IPA 33cl vetro', '330ml', 24, 1.45], ['Birra bionda fusto 20L', '20L', 1, 68], ['Birra analcolica 33cl', '330ml', 24, 0.98], ['Birra di Natale 75cl', '750ml', 6, 5.4]] },
  2: { brand: ['Fonte Demo'], items: [['Acqua naturale 50cl PET', '500ml', 24, 0.24], ['Acqua frizzante 50cl PET', '500ml', 24, 0.24], ['Acqua naturale 1L vetro a rendere', '1000ml', 12, 0.42], ['Acqua frizzante 1L vetro a rendere', '1000ml', 12, 0.42], ['Acqua naturale 75cl vetro ristorazione', '750ml', 12, 0.55], ['Acqua frizzante 75cl vetro ristorazione', '750ml', 12, 0.55], ['Acqua naturale 1,5L PET', '1500ml', 6, 0.31]] },
};
const prodotti = []; const brands = [];
Object.entries(catalog).forEach(([ai, c]) => {
  const az = aziende[ai];
  c.brand.forEach((b, bi) => { const id = U('b0000000-0000-4000-8000-', Number(ai) * 10 + bi + 1); brands.push({ id, az: az.id }); out.push(`insert into public.brands (id, user_id, name, azienda_id) values (${L(id)}, '${UID}', ${L(b)}, ${L(az.id)});`); });
  c.items.forEach(([nome, formato, ppc, prezzo], i) => {
    const id = U('c0000000-0000-4000-8000-', Number(ai) * 100 + i + 1);
    const codice = ['SF', 'BR', 'AQ'][ai] + String(1000 + i * 7);
    const brand = brands.filter(b => b.az === az.id)[i % c.brand.length].id;
    prodotti.push({ id, az: az.id, ppc, prezzo, nome });
    out.push(`insert into public.prodotti (id, azienda_id, user_id, nome, prezzo_listino, pezzi_per_cartone, codice, formato, brand_id, iva) values (${L(id)}, ${L(az.id)}, '${UID}', ${L(nome)}, ${prezzo}, ${ppc}, ${L(codice)}, ${L(formato)}, ${L(brand)}, 22);`);
  });
});
const nomi = ['Bar Centrale', 'Ristorante Pizzeria Il Grande Giardino dei Sapori di Montecatini Terme', 'Enoteca Al Duomo', 'Caffè della Stazione', 'Hotel Bellavista & Spa Resort Collina del Chianti', 'Pub The Old Anchor', 'Trattoria Da Gino', 'Gelateria Artigianale Primavera', 'Bar Tabacchi Lo Sport', 'Pasticceria Fiorentina', 'Ristorante La Lanterna', 'Agriturismo Poggio Alto', 'Bistrot Santo Spirito', 'Bar Pasticceria Le Delizie di Piazza Grande', 'Circolo ARCI Rifredi', 'Pizzeria Vesuvio', 'Caffetteria Universitaria', 'Osteria del Ponte Vecchio', 'Lido Bagno Paradiso', 'Bar Gelateria Il Chiosco'];
const citta = [['Firenze', 'FI', 43.7696, 11.2558], ['Prato', 'PO', 43.8777, 11.1022], ['Pistoia', 'PT', 43.9333, 10.9167], ['Montecatini Terme', 'PT', 43.8826, 10.7731], ['Empoli', 'FI', 43.7179, 10.9459], ['Siena', 'SI', 43.3188, 11.3308], ['Lucca', 'LU', 43.8429, 10.5027], ['Viareggio', 'LU', 43.8657, 10.2513]];
const clienti = [];
nomi.forEach((n, i) => {
  const id = U('d0000000-0000-4000-8000-', i + 1);
  const c = citta[i % citta.length];
  const cons = i % 5 === 0 ? 'ADAT' : i % 7 === 0 ? 'CBF' : null;
  clienti.push({ id, nome: n });
  out.push(`insert into public.clienti (id, user_id, nome, azienda, email, telefono, partita_iva, indirizzo, cap, citta, provincia, consorzio, tipologia_cliente, status, latitudine, longitudine, livello_relazione) values (${L(id)}, '${UID}', ${L(n)}, ${L(n + ' Srl')}, ${L('cliente' + (i + 1) + '@example.invalid')}, ${L('333 12' + String(10000 + i * 371).slice(-5))}, ${L('0' + String(1234567890 + i * 1111).slice(0, 10))}, ${L('Via di Prova ' + (i + 3))}, '50100', ${L(c[0])}, ${L(c[1])}, ${L(cons)}, ${L(pick(['Bar', 'Ristorante', 'Hotel', 'Pub']))}, ${L(i % 6 === 0 ? 'premium' : i % 4 === 0 ? 'nuovo' : 'standard')}, ${(c[2] + (rnd() - 0.5) * 0.03).toFixed(5)}, ${(c[3] + (rnd() - 0.5) * 0.03).toFixed(5)}, ${1 + (i % 5)});`);
});
// Ordini: gen 2025 -> 2 dic 2026
let oi = 0;
const ordini = [];
for (let ci = 0; ci < clienti.length; ci++) {
  const azSet = ci % 3 === 0 ? [0, 1, 2] : ci % 3 === 1 ? [0, 2] : [1];
  for (const ai of azSet) {
    const every = 25 + Math.floor(rnd() * 40); // giorni tra riordini
    let d = new Date(Date.UTC(2025, 0, 3 + Math.floor(rnd() * 30)));
    const stopEarly = ci === 4 && ai === 0; // cliente in ritardo sul riordino
    while (d < new Date(Date.UTC(2026, 11, 2))) {
      if (stopEarly && d > new Date(Date.UTC(2026, 6, 1))) break;
      oi++;
      const id = U('e0000000-0000-4000-8000-', oi);
      const ds = d.toISOString().slice(0, 10);
      const recent = d > new Date(Date.UTC(2026, 10, 15));
      const status = recent ? pick(['in_attesa', 'in_attesa', 'spedito']) : rnd() < 0.04 ? 'annullato' : rnd() < 0.03 ? 'stand_by' : 'completato';
      const pool = prodotti.filter(p => p.az === aziende[ai].id);
      const nr = 1 + Math.floor(rnd() * Math.min(6, pool.length));
      const used = new Set(); const righe = [];
      for (let r = 0; r < nr; r++) { const p = pick(pool); if (used.has(p.id)) continue; used.add(p.id); righe.push({ p, cartoni: 1 + Math.floor(rnd() * (ci === 4 ? 12 : 6)), sc1: pick([0, 0, 5, 10]) }); }
      ordini.push({ id, cliente: clienti[ci].id, az: aziende[ai].id, ds, status, righe });
      d = new Date(d.getTime() + (every + Math.floor((rnd() - 0.5) * 12)) * 86400000);
    }
  }
}
for (const o of ordini) {
  const tot = o.righe.reduce((a, r) => a + r.cartoni * r.p.ppc * r.p.prezzo * (1 - r.sc1 / 100), 0);
  out.push(`insert into public.ordini (id, user_id, cliente_id, azienda_id, totale, status, data_ordine, created_at, tipo_pagamento, prodotti${o.status === 'stand_by' ? ', stand_by_motivo' : ''}) values (${L(o.id)}, '${UID}', ${L(o.cliente)}, ${L(o.az)}, ${tot.toFixed(2)}, ${L(o.status)}, ${L(o.ds)}, ${L(o.ds + 'T09:30:00Z')}, ${L(pick(['Bonifico 30gg', 'RiBa 60gg', 'Rimessa diretta']))}, ${o.righe.length}${o.status === 'stand_by' ? ", 'Prodotto non disponibile'" : ''});`);
  for (const r of o.righe) out.push(`insert into public.ordini_righe (ordine_id, prodotto_id, user_id, quantita_cartoni, quantita_pezzi, prezzo_unitario, sc1, pezzi_per_cartone) values (${L(o.id)}, ${L(r.p.id)}, '${UID}', ${r.cartoni}, ${r.cartoni * r.p.ppc}, ${r.p.prezzo}, ${r.sc1}, ${r.p.ppc});`);
}
// Visite e promemoria
for (let i = 0; i < 14; i++) {
  const c = clienti[i % clienti.length];
  const d = new Date(Date.UTC(2026, 10, 2 + i * 2)).toISOString().slice(0, 10);
  out.push(`insert into public.client_visits (user_id, client_id, data_visita, titolo, esito, note_visita) values ('${UID}', ${L(c.id)}, ${L(d)}, ${L(pick(['Visita di cortesia', 'Presentazione listino 2027', 'Raccolta ordine', 'Verifica esposizione']))}, ${L(pick(['positivo', 'da_ricontattare', 'neutro']))}, 'Nota di prova');`);
}
const prom = [['Richiamare per listino natalizio', 0, 'alta', 1], ['Portare campioni birra di Natale', 1, 'media', 2], ['Verificare consegna in ritardo', 4, 'alta', -1], ['Proporre linea smoothie', 2, 'bassa', 5]];
for (const [t, ci, pr, dd] of prom) out.push(`insert into public.ai_promemoria (user_id, cliente_id, titolo, data_promemoria, priorita, stato) values ('${UID}', ${L(clienti[ci].id)}, ${L(t)}, ${L(new Date(Date.UTC(2026, 11, 3 + dd, 9)).toISOString())}, ${L(pr)}, 'attivo');`);
return out.join('\n') + '\n';
}
module.exports = { seedBase };
