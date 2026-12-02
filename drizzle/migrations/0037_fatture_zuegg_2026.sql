-- Dati: fatture storiche Zuegg 2026 (189 fatture FH pagate, 538.882,11 €),
-- fornite dall'agente. Carica le fatture datate e sostituisce i progressivi
-- Zuegg che tornano al centesimo, così il fatturato va nel mese di
-- emissione invece che tutto al 02/12/2026.
--
-- Regole prudenti (nessun dato inventato, nessun ordine creato):
-- - azienda: una sola anagrafica attiva il cui nome inizia per "ZUEGG",
--   altrimenti non fa nulla;
-- - cliente: stesso nome normalizzato (senza forme societarie e
--   punteggiatura) tra i clienti attivi dell'agenzia; se il nome della
--   fattura è più lungo o troncato (es. "LA STAZIONE SNC DI FARNETANI M" →
--   "La Stazione SNC") vale solo se il candidato è unico; con più candidati
--   decide chi ha già progressivi Zuegg, se è uno solo; altrimenti le fatture
--   di quel nome NON vengono caricate e restano da importare a mano dalla
--   scheda azienda (Statistiche → Fatture), dove si sceglie l'anagrafica;
-- - progressivo sostituito solo se è uguale al centesimo alla somma delle
--   fatture del suo periodo; con differenze resta attivo (e vale solo per la
--   parte non coperta) ed è annotato nel riepilogo dell'import;
-- - chiave azienda + tipo + numero: rieseguire non duplica nulla.
-- Il riepilogo completo resta in import_fatture_esterne.riepilogo.

CREATE OR REPLACE FUNCTION public._norm_nome_cliente(t text) RETURNS text
LANGUAGE sql IMMUTABLE AS $f$
  SELECT btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(t, '')),
    '&', ' e ', 'g'), '[^a-z0-9 ]+', ' ', 'g'),
    '\m(s r l s|s r l|s n c|s a s|s p a|srls|snc|sas|spa|srl|di|del|della|dei|da|ditta|soc|societa|coop|cooperativa)\M', ' ', 'g'),
    '\s+', ' ', 'g'))
$f$;

DROP TABLE IF EXISTS _fz, _abb;
CREATE TEMP TABLE _fz (data date, numero text, cliente text, importo numeric(14,2), scadenza date, pagamento text);
CREATE TEMP TABLE _abb (cliente text, cliente_id uuid, candidati jsonb);
INSERT INTO _fz (data, numero, cliente, importo, scadenza, pagamento) VALUES
  ('2026-01-14'::date, '90772190', 'INGRO CA.RI.CO. S.R.L.', 975.76::numeric(14,2), '2026-01-14'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-01-19'::date, '90772590', 'MICHELOZZI SRL', 734.64::numeric(14,2), '2026-03-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-01-19'::date, '90772595', 'CE.D.A.S. DI SALVINI EMANUELA', 702.44::numeric(14,2), '2026-01-19'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-01-23'::date, '90773111', 'DOLCECOEN SNC', 688.70::numeric(14,2), '2026-01-23'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-01-23'::date, '90773112', 'PRINZ B. & F. S.R.L.', 15522.53::numeric(14,2), '2026-01-23'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-01-26'::date, '90773289', 'OVD DI PISCITELLO EMANUELE & C', 2780.79::numeric(14,2), '2026-01-26'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-01-28'::date, '90773568', 'NESTI&BONSIGNORI SPA', 6722.89::numeric(14,2), '2026-01-28'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-02-03'::date, '90774285', 'MILK DIFFUSION SRL', 1319.35::numeric(14,2), '2026-02-03'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-02-05'::date, '90774697', 'VANNI ADEMARO S.R.L.', 586.60::numeric(14,2), '2026-04-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-02-06'::date, '90774852', 'Maestrini snc di Lusini N. Orl', 1323.89::numeric(14,2), '2026-04-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-02-13'::date, '90775841', 'LABRODOLCI SRL', 2289.11::numeric(14,2), '2026-02-13'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-02-18'::date, '90776277', 'LA STAZIONE SNC DI FARNETANI M', 166.71::numeric(14,2), '2026-02-18'::date, 'PAGAM. ANTICIPATO CON ASSEGNO NO SCONTO.'),
  ('2026-02-18'::date, '90776289', 'MICHELOZZI SRL', 1343.14::numeric(14,2), '2026-04-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-02-18'::date, '90776296', 'MILK DIFFUSION SRL', 1006.25::numeric(14,2), '2026-02-18'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-02-19'::date, '90776390', 'INGRO CA.RI.CO. S.R.L.', 323.61::numeric(14,2), '2026-02-19'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-02-19'::date, '90776394', 'PRINZ B. & F. S.R.L.', 15288.03::numeric(14,2), '2026-02-19'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-02-23'::date, '90776679', 'M.N.G. SRL', 2741.36::numeric(14,2), '2026-04-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-02-24'::date, '90776802', 'CE.D.A.S. DI SALVINI EMANUELA', 652.54::numeric(14,2), '2026-02-24'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-06'::date, '90778046', 'Maestrini snc di Lusini N. Orl', 1185.23::numeric(14,2), '2026-05-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-03-06'::date, '90778055', 'MILK DIFFUSION SRL', 1282.23::numeric(14,2), '2026-03-06'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-06'::date, '90778070', 'VANNI ADEMARO S.R.L.', 921.21::numeric(14,2), '2026-05-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-03-09'::date, '90778176', 'DOLCECOEN SNC', 1256.31::numeric(14,2), '2026-03-09'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-12'::date, '90778597', 'PRINZ B. & F. S.R.L.', 4957.71::numeric(14,2), '2026-03-12'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-03-16'::date, '90778976', 'INGRO CA.RI.CO. S.R.L.', 1458.93::numeric(14,2), '2026-03-16'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-18'::date, '90779325', 'PAOLO ARDISSON SRL', 1916.97::numeric(14,2), '2026-03-18'::date, 'RICEVUTA BANCARIA 30 GG. D.F. SC. 1%'),
  ('2026-03-20'::date, '90779582', 'OVD DI PISCITELLO EMANUELE & C', 2522.04::numeric(14,2), '2026-03-20'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-03-20'::date, '90779588', 'MICHELOZZI SRL', 1658.45::numeric(14,2), '2026-05-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-03-20'::date, '90779589', 'MICHELOZZI SRL', 1161.41::numeric(14,2), '2026-05-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-03-23'::date, '90779741', 'LABRODOLCI SRL', 2635.33::numeric(14,2), '2026-03-23'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-24'::date, '90779872', 'VANNI ADEMARO S.R.L.', 1798.24::numeric(14,2), '2026-05-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-03-25'::date, '90779983', 'CE.D.A.S. DI SALVINI EMANUELA', 1040.17::numeric(14,2), '2026-03-25'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-27'::date, '90780268', 'PRINZ B. & F. S.R.L.', 16179.26::numeric(14,2), '2026-03-27'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-03-27'::date, '90780289', 'MILK DIFFUSION SRL', 704.86::numeric(14,2), '2026-03-27'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-03-30'::date, '90780451', 'MINERALBIRRA SRL', 9040.25::numeric(14,2), '2026-05-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-03-31'::date, '90780704', 'TABACCHERIA 2000 SAS', 1146.39::numeric(14,2), '2026-05-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-03'::date, '90781200', 'DOLCECOEN SNC', 1431.59::numeric(14,2), '2026-04-03'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-04-03'::date, '90781216', 'MICHELOZZI SRL', 622.41::numeric(14,2), '2026-06-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-09'::date, '90781669', 'MILK DIFFUSION SRL', 153.51::numeric(14,2), '2026-04-09'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-04-09'::date, '90781699', 'I.P.A.T. SNC', 3165.18::numeric(14,2), '2026-04-09'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-04-10'::date, '90781800', 'NESTI&BONSIGNORI SPA', 6441.29::numeric(14,2), '2026-04-10'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-04-10'::date, '90781832', 'MILK DIFFUSION SRL', 2192.63::numeric(14,2), '2026-04-10'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-04-14'::date, '90782162', 'Maestrini snc di Lusini N. Orl', 2715.83::numeric(14,2), '2026-06-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-15'::date, '90782304', 'PRINZ B. & F. S.R.L.', 12927.72::numeric(14,2), '2026-04-15'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-04-15'::date, '90782376', 'M.N.G. SRL', 4673.74::numeric(14,2), '2026-06-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-16'::date, '90782495', 'VANNI ADEMARO S.R.L.', 474.49::numeric(14,2), '2026-06-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-21'::date, '90782982', 'RIVA DEL SOLE S.P.A.', 1036.78::numeric(14,2), '2026-06-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-22'::date, '90783092', 'ACQUA &CO DI FIGLIUZZI MASSIM', 1292.10::numeric(14,2), '2026-04-22'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-04-23'::date, '90783214', 'MICHELOZZI SRL', 1041.74::numeric(14,2), '2026-06-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-04-24'::date, '90783371', 'INGRO CA.RI.CO. S.R.L.', 1633.00::numeric(14,2), '2026-04-24'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-04-27'::date, '90783507', 'PRINZ B. & F. S.R.L.', 7403.02::numeric(14,2), '2026-04-27'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-04-27'::date, '90783539', 'LABRODOLCI SRL', 2750.74::numeric(14,2), '2026-04-27'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-05'::date, '90784423', 'ANTONELLI SRL', 2596.61::numeric(14,2), '2026-07-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-06'::date, '90784597', 'DOLCECOEN SNC', 2405.95::numeric(14,2), '2026-05-06'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-06'::date, '90784692', 'VANNI ADEMARO S.R.L.', 1625.32::numeric(14,2), '2026-07-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-07'::date, '90784891', 'CE.D.A.S. DI SALVINI EMANUELA', 1086.01::numeric(14,2), '2026-05-07'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-08'::date, '90785078', 'LA STAZIONE SNC DI FARNETANI M', 188.41::numeric(14,2), '2026-06-30'::date, 'R.I.D. 30 GG. DATA FATTURA FINE MESE'),
  ('2026-05-08'::date, '90785086', 'OVD DI PISCITELLO EMANUELE & C', 2765.39::numeric(14,2), '2026-05-08'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-05-08'::date, '90785094', 'Maestrini snc di Lusini N. Orl', 1271.19::numeric(14,2), '2026-07-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-11'::date, '90785248', 'PRINZ B. & F. S.R.L.', 11383.47::numeric(14,2), '2026-05-11'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-05-15'::date, '90785983', 'CE.D.A.S. DI SALVINI EMANUELA', 855.10::numeric(14,2), '2026-05-15'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-18'::date, '90786149', 'PRINZ B. & F. S.R.L.', 10519.54::numeric(14,2), '2026-05-18'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-05-18'::date, '90786172', 'MICHELOZZI SRL', 1293.31::numeric(14,2), '2026-07-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-20'::date, '90786449', 'RACANIELLO & ROCCO SRL', 1559.68::numeric(14,2), '2026-07-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-20'::date, '90786488', 'MILK DIFFUSION SRL', 3504.23::numeric(14,2), '2026-05-20'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-22'::date, '90786776', 'PRINZ B. & F. S.R.L.', 8910.31::numeric(14,2), '2026-05-22'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-05-25'::date, '90786955', 'LABRODOLCI SRL', 2644.77::numeric(14,2), '2026-05-25'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-25'::date, '90786956', 'NH DISTRIBUZIONE SRL', 944.57::numeric(14,2), '2026-07-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-26'::date, '90787088', 'MICHELOZZI SRL', 1232.96::numeric(14,2), '2026-07-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-26'::date, '90787117', 'RIVA DEL SOLE S.P.A.', 425.81::numeric(14,2), '2026-07-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-28'::date, '90787461', 'CE.D.A.S. DI SALVINI EMANUELA', 1144.03::numeric(14,2), '2026-05-28'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-28'::date, '90787498', 'PAOLO ARDISSON SRL', 2562.44::numeric(14,2), '2026-05-28'::date, 'RICEVUTA BANCARIA 30 GG. D.F. SC. 1%'),
  ('2026-05-29'::date, '90787710', 'I.P.A.T. SNC', 2973.57::numeric(14,2), '2026-05-29'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-05-29'::date, '90787711', 'VANNI ADEMARO S.R.L.', 1196.56::numeric(14,2), '2026-07-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-05-29'::date, '90787716', 'CO.GE.A SRL', 706.54::numeric(14,2), '2026-07-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-03'::date, '90788009', 'INGRO CA.RI.CO. S.R.L.', 972.10::numeric(14,2), '2026-06-03'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-03'::date, '90788069', 'TABACCHERIA 2000 SAS', 1046.99::numeric(14,2), '2026-08-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-04'::date, '90788215', 'PRINZ B. & F. S.R.L.', 8729.63::numeric(14,2), '2026-06-04'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-06-04'::date, '90788245', 'MICHELOZZI SRL', 1544.49::numeric(14,2), '2026-08-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-05'::date, '90788401', 'MILK DIFFUSION SRL', 1056.18::numeric(14,2), '2026-06-05'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-09'::date, '90788719', 'NESTI&BONSIGNORI SPA', 7565.37::numeric(14,2), '2026-06-09'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-06-10'::date, '90788975', 'I.P.A.T. SNC', 124.78::numeric(14,2), '2026-06-10'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-11'::date, '90789121', 'MICHELOZZI SRL', 1500.83::numeric(14,2), '2026-08-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-11'::date, '90789160', 'M.N.G. SRL', 4571.00::numeric(14,2), '2026-08-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-12'::date, '90789274', 'DOLCECOEN SNC', 1773.69::numeric(14,2), '2026-06-12'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-15'::date, '90789501', 'PRINZ B. & F. S.R.L.', 6398.04::numeric(14,2), '2026-06-15'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-06-16'::date, '90789723', 'LABRODOLCI SRL', 2413.98::numeric(14,2), '2026-06-16'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-18'::date, '90789999', 'OVD DI PISCITELLO EMANUELE & C', 3236.63::numeric(14,2), '2026-06-18'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-06-22'::date, '90790360', 'INGRO CA.RI.CO. S.R.L.', 1269.77::numeric(14,2), '2026-06-22'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-22'::date, '90790380', 'CE.D.A.S. DI SALVINI EMANUELA', 899.61::numeric(14,2), '2026-06-22'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-22'::date, '90790418', 'VANNI ADEMARO S.R.L.', 1431.61::numeric(14,2), '2026-08-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-23'::date, '90790517', 'MINERALBIRRA SRL', 3149.02::numeric(14,2), '2026-08-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-24'::date, '90790660', 'PRINZ B. & F. S.R.L.', 13833.61::numeric(14,2), '2026-06-24'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-06-26'::date, '90790965', 'Maestrini snc di Lusini N. Orl', 1317.30::numeric(14,2), '2026-08-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-26'::date, '90790967', 'MICHELOZZI SRL', 948.78::numeric(14,2), '2026-08-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-06-29'::date, '90791181', 'MILK DIFFUSION SRL', 4999.63::numeric(14,2), '2026-06-29'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-06-29'::date, '90791207', 'I.P.A.T. SNC', 4208.99::numeric(14,2), '2026-06-29'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-06-30'::date, '90791360', 'LABRODOLCI SRL', 2519.94::numeric(14,2), '2026-06-30'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-02'::date, '90791764', 'MICHELOZZI SRL', 2130.32::numeric(14,2), '2026-09-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-03'::date, '90791913', 'LA STAZIONE SNC DI FARNETANI M', 178.31::numeric(14,2), '2026-08-31'::date, 'R.I.D. 30 GG. DATA FATTURA FINE MESE'),
  ('2026-07-03'::date, '90792016', 'M.N.G. SRL', 1044.52::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-07'::date, '90792441', 'DOLCECOEN SNC', 1547.72::numeric(14,2), '2026-07-07'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-07'::date, '90792443', 'PRINZ B. & F. S.R.L.', 20716.80::numeric(14,2), '2026-07-07'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-07-07'::date, '90792480', 'MILK DIFFUSION SRL', 1202.65::numeric(14,2), '2026-07-07'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-07-10'::date, '90793073', 'INGRO CA.RI.CO. S.R.L.', 873.33::numeric(14,2), '2026-07-10'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-10'::date, '90793105', 'CE.D.A.S. DI SALVINI EMANUELA', 922.81::numeric(14,2), '2026-07-10'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-15'::date, '90793558', 'DOLCECOEN SNC', 1631.83::numeric(14,2), '2026-07-15'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-15'::date, '90793560', 'NESTI&BONSIGNORI SPA', 5586.83::numeric(14,2), '2026-07-15'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-07-15'::date, '90793595', 'MICHELOZZI SRL', 1072.61::numeric(14,2), '2026-09-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-20'::date, '90794127', 'ANTONELLI SRL', 2746.59::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-20'::date, '90794134', 'CE.D.A.S. DI SALVINI EMANUELA', 93.38::numeric(14,2), '2026-07-20'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-20'::date, '90794169', 'VANNI ADEMARO S.R.L.', 1308.70::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-21'::date, '90794286', 'PRINZ B. & F. S.R.L.', 10404.43::numeric(14,2), '2026-07-21'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-07-21'::date, '90794372', 'RIVA DEL SOLE S.P.A.', 190.50::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-22'::date, '90794502', 'PAOLO ARDISSON SRL', 1916.99::numeric(14,2), '2026-07-22'::date, 'RICEVUTA BANCARIA 30 GG. D.F. SC. 1%'),
  ('2026-07-23'::date, '90794632', 'OVD DI PISCITELLO EMANUELE & C', 2542.13::numeric(14,2), '2026-07-23'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-07-23'::date, '90794642', 'Maestrini snc di Lusini N. Orl', 3945.25::numeric(14,2), '2026-09-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-27'::date, '90795066', 'M.N.G. SRL', 779.81::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-27'::date, '90795069', 'VANNI ADEMARO S.R.L.', 1078.10::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-28'::date, '90795191', 'LABRODOLCI SRL', 2741.28::numeric(14,2), '2026-07-28'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-30'::date, '90795478', 'DOLCECOEN SNC', 1576.72::numeric(14,2), '2026-07-30'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-30'::date, '90795480', 'NESTI&BONSIGNORI SPA', 3403.16::numeric(14,2), '2026-07-30'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-07-30'::date, '90795481', 'PRINZ B. & F. S.R.L.', 10767.10::numeric(14,2), '2026-07-30'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-07-30'::date, '90795491', 'OVD DI PISCITELLO EMANUELE & C', 347.25::numeric(14,2), '2026-07-30'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-07-30'::date, '90795504', 'MICHELOZZI SRL', 1279.51::numeric(14,2), '2026-09-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-30'::date, '90795505', 'MICHELOZZI SRL', 1982.28::numeric(14,2), '2026-09-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-07-30'::date, '90795540', 'I.P.A.T. SNC', 5559.24::numeric(14,2), '2026-07-30'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-07-31'::date, '90795838', 'RIVA DEL SOLE S.P.A.', 304.45::numeric(14,2), '2026-09-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-08-04'::date, '90796112', 'CE.D.A.S. DI SALVINI EMANUELA', 712.85::numeric(14,2), '2026-08-04'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-08-05'::date, '90796270', 'MILK DIFFUSION SRL', 1705.86::numeric(14,2), '2026-08-05'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-08-05'::date, '90796273', 'LABRODOLCI SRL', 2404.54::numeric(14,2), '2026-08-05'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-08-10'::date, '90796629', 'PRINZ B. & F. S.R.L.', 23488.14::numeric(14,2), '2026-08-10'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-08-10'::date, '90796635', 'LA STAZIONE SNC DI FARNETANI M', 165.95::numeric(14,2), '2026-09-30'::date, 'R.I.D. 30 GG. DATA FATTURA FINE MESE'),
  ('2026-08-11'::date, '90796816', 'DOLCECOEN SNC', 2263.53::numeric(14,2), '2026-08-11'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-08-11'::date, '90796846', 'MILK DIFFUSION SRL', 965.91::numeric(14,2), '2026-08-11'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-08-13'::date, '90797062', 'INGRO CA.RI.CO. S.R.L.', 1133.91::numeric(14,2), '2026-08-13'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-08-17'::date, '90797221', 'MICHELOZZI SRL', 1072.62::numeric(14,2), '2026-10-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-08-18'::date, '90797387', 'M.N.G. SRL', 3664.91::numeric(14,2), '2026-10-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-08-18'::date, '90797390', 'VANNI ADEMARO S.R.L.', 594.75::numeric(14,2), '2026-10-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-08-19'::date, '90797450', 'PRINZ B. & F. S.R.L.', 6254.38::numeric(14,2), '2026-08-19'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-08-21'::date, '90797721', 'MICHELOZZI SRL', 1861.64::numeric(14,2), '2026-10-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-08-25'::date, '90798018', 'NH DISTRIBUZIONE SRL', 816.55::numeric(14,2), '2026-10-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-08-31'::date, '90798706', 'VANNI ADEMARO S.R.L.', 832.03::numeric(14,2), '2026-10-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-09-02'::date, '90798943', 'DOLCECOEN SNC', 1654.91::numeric(14,2), '2026-09-02'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-09-02'::date, '90798965', 'CE.D.A.S. DI SALVINI EMANUELA', 786.28::numeric(14,2), '2026-09-02'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-09-03'::date, '90799140', 'MICHELOZZI SRL', 1192.30::numeric(14,2), '2026-11-30'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-09-03'::date, '90799161', 'MILK DIFFUSION SRL', 1824.81::numeric(14,2), '2026-09-03'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-09-08'::date, '90799756', 'PRINZ B. & F. S.R.L.', 2257.03::numeric(14,2), '2026-09-08'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-09-09'::date, '90799951', 'INGRO CA.RI.CO. S.R.L.', 1184.62::numeric(14,2), '2026-09-09'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-09-09'::date, '90799957', 'RACANIELLO & ROCCO SRL', 1710.49::numeric(14,2), '2026-11-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-09-10'::date, '90800148', 'PRINZ B. & F. S.R.L.', 20805.12::numeric(14,2), '2026-09-10'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-09-11'::date, '90800359', 'LABRODOLCI SRL', 1631.94::numeric(14,2), '2026-09-11'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-09-14'::date, '90800484', 'NESTI&BONSIGNORI SPA', 7150.21::numeric(14,2), '2026-09-14'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-09-21'::date, '90801339', 'PAOLO ARDISSON SRL', 2138.26::numeric(14,2), '2026-09-21'::date, 'RICEVUTA BANCARIA 30 GG. D.F. SC. 1%'),
  ('2026-09-22'::date, '90801442', 'DOLCECOEN SNC', 1199.31::numeric(14,2), '2026-09-22'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-09-22'::date, '90801506', 'VANNI ADEMARO S.R.L.', 885.95::numeric(14,2), '2026-11-30'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-09-23'::date, '90801591', 'OVD DI PISCITELLO EMANUELE & C', 2413.94::numeric(14,2), '2026-09-23'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-09-30'::date, '90802365', 'MILK DIFFUSION SRL', 1930.30::numeric(14,2), '2026-09-30'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-10-01'::date, '90802603', 'MICHELOZZI SRL', 804.53::numeric(14,2), '2026-12-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-02'::date, '90802754', 'CO.GE.A SRL', 467.05::numeric(14,2), '2026-12-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-05'::date, '90802823', 'LA STAZIONE SNC DI FARNETANI M', 64.33::numeric(14,2), '2026-11-30'::date, 'R.I.D. 30 GG. DATA FATTURA FINE MESE'),
  ('2026-10-06'::date, '90802953', 'PRINZ B. & F. S.R.L.', 9695.53::numeric(14,2), '2026-10-06'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-10-07'::date, '90803084', 'LA STAZIONE SNC DI FARNETANI M', 106.45::numeric(14,2), '2026-11-30'::date, 'R.I.D. 30 GG. DATA FATTURA FINE MESE'),
  ('2026-10-08'::date, '90803254', 'CE.D.A.S. DI SALVINI EMANUELA', 852.83::numeric(14,2), '2026-10-08'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-10-12'::date, '90803566', 'DOLCECOEN SNC', 1557.03::numeric(14,2), '2026-10-12'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-10-12'::date, '90803599', 'MILK DIFFUSION SRL', 1095.11::numeric(14,2), '2026-10-12'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-10-14'::date, '90803863', 'INGRO CA.RI.CO. S.R.L.', 1258.71::numeric(14,2), '2026-10-14'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-10-14'::date, '90803879', 'MICHELOZZI SRL', 614.55::numeric(14,2), '2026-12-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-14'::date, '90803894', 'TABACCHERIA 2000 SAS', 1028.81::numeric(14,2), '2026-12-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-15'::date, '90804050', 'M.N.G. SRL', 3423.90::numeric(14,2), '2026-12-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-16'::date, '90804173', 'I.P.A.T. SNC', 1768.09::numeric(14,2), '2026-10-16'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-10-20'::date, '90804404', 'INGRO CA.RI.CO. S.R.L.', 249.53::numeric(14,2), '2026-10-20'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-10-20'::date, '90804405', 'PRINZ B. & F. S.R.L.', 6129.67::numeric(14,2), '2026-10-20'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-10-22'::date, '90804637', 'MICHELOZZI SRL', 330.73::numeric(14,2), '2026-12-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-23'::date, '90804736', 'PRINZ B. & F. S.R.L.', 1773.38::numeric(14,2), '2026-10-23'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-10-23'::date, '90804759', 'ACQUA &CO DI FIGLIUZZI MASSIM', 1067.42::numeric(14,2), '2026-10-23'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-10-23'::date, '90804782', 'VANNI ADEMARO S.R.L.', 875.66::numeric(14,2), '2026-12-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-26'::date, '90804908', 'MICHELOZZI SRL', 728.29::numeric(14,2), '2026-12-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-10-27'::date, '90805033', 'LABRODOLCI SRL', 2328.61::numeric(14,2), '2026-10-27'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-11-03'::date, '90805886', 'DOLCECOEN SNC', 232.28::numeric(14,2), '2026-11-03'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-11-09'::date, '90806432', 'NESTI&BONSIGNORI SPA', 441.07::numeric(14,2), '2026-11-09'::date, 'CONTRASSEGNO SC. 3% ASS.C/C no Assegno BANCOPOSTA'),
  ('2026-11-12'::date, '90807007', 'DOLCECOEN SNC', 1180.37::numeric(14,2), '2026-11-12'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-11-12'::date, '90807021', 'ANTONELLI SRL', 1756.28::numeric(14,2), '2027-01-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-11-13'::date, '90807146', 'PRINZ B. & F. S.R.L.', 11026.92::numeric(14,2), '2026-11-13'::date, 'PAGAMENTO ANTICIPATO 3%'),
  ('2026-11-13'::date, '90807170', 'MILK DIFFUSION SRL', 2671.08::numeric(14,2), '2026-11-13'::date, 'RIMESSA DIRETTA 60 GG. D.F.'),
  ('2026-11-17'::date, '90807438', 'CE.D.A.S. DI SALVINI EMANUELA', 574.31::numeric(14,2), '2026-11-17'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-11-20'::date, '90807854', 'INGRO CA.RI.CO. S.R.L.', 873.34::numeric(14,2), '2026-11-20'::date, 'PAGAMENTO ANTICIPATO'),
  ('2026-11-20'::date, '90807872', 'MAGGI FRUTTA DI M.E D. & C SNC', 1170.03::numeric(14,2), '2027-01-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-11-25'::date, '90808271', 'Servizi Innovativi S.r.l', 266.99::numeric(14,2), '2027-01-31'::date, 'RIC.BANC. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21'),
  ('2026-11-27'::date, '90808531', 'VANNI ADEMARO S.R.L.', 594.75::numeric(14,2), '2027-01-31'::date, 'RIM.DIR. 60GG. FINE PERIODO CONSEGNA D.Lgs.198/21');

DO $$
DECLARE
  v_azienda uuid;
  v_owner uuid;
  v_import uuid;
  v_n integer;
  v_nomi jsonb := '[]'::jsonb;
  v_ric jsonb := '[]'::jsonb;
  v_ordini jsonb;
  r record;
  g record;
  v_fatt numeric;
BEGIN
  SELECT count(*) INTO v_n FROM public.aziende WHERE nome ILIKE 'zuegg%' AND deleted_at IS NULL;
  IF v_n <> 1 THEN
    RAISE NOTICE 'Fatture Zuegg: trovate % aziende "ZUEGG": nessun dato caricato.', v_n;
    RETURN;
  END IF;
  SELECT id, user_id INTO v_azienda, v_owner FROM public.aziende WHERE nome ILIKE 'zuegg%' AND deleted_at IS NULL;

  -- Abbinamento nome fattura → anagrafica
  INSERT INTO _abb (cliente, cliente_id, candidati)
  WITH nomi AS (SELECT DISTINCT cliente, public._norm_nome_cliente(cliente) AS n FROM _fz),
  cli AS (
    SELECT c.id, c.nome, public._norm_nome_cliente(c.nome) AS n,
           EXISTS (SELECT 1 FROM public.statistiche_esterne s WHERE s.cliente_id = c.id AND s.azienda_id = v_azienda) AS ha_prog
    FROM public.clienti c WHERE c.user_id = v_owner AND c.deleted_at IS NULL
  ),
  cand AS (
    SELECT nomi.cliente, cli.id, cli.nome, cli.ha_prog, (cli.n = nomi.n) AS esatto
    FROM nomi JOIN cli ON cli.n <> '' AND (cli.n = nomi.n OR nomi.n LIKE cli.n || ' %' OR cli.n LIKE nomi.n || '%')
  ),
  scelta AS (
    SELECT cliente,
      CASE
        WHEN count(*) FILTER (WHERE esatto) = 1 THEN (array_agg(id) FILTER (WHERE esatto))[1]
        WHEN count(*) FILTER (WHERE esatto) > 1 AND count(*) FILTER (WHERE esatto AND ha_prog) = 1 THEN (array_agg(id) FILTER (WHERE esatto AND ha_prog))[1]
        WHEN count(*) FILTER (WHERE esatto) = 0 AND count(*) = 1 THEN (array_agg(id))[1]
        WHEN count(*) FILTER (WHERE esatto) = 0 AND count(*) FILTER (WHERE ha_prog) = 1 THEN (array_agg(id) FILTER (WHERE ha_prog))[1]
      END AS cliente_id,
      jsonb_agg(jsonb_build_object('id', id, 'nome', nome)) AS candidati
    FROM cand GROUP BY cliente
  )
  SELECT nomi.cliente, s.cliente_id, coalesce(s.candidati, '[]'::jsonb) AS candidati
  FROM nomi LEFT JOIN scelta s USING (cliente);

  SELECT coalesce(jsonb_agg(jsonb_build_object('nome_fattura', a.cliente, 'cliente_id', a.cliente_id, 'candidati', a.candidati,
           'esito', CASE WHEN a.cliente_id IS NULL THEN 'non caricato: scegliere a mano' ELSE 'abbinato' END)), '[]'::jsonb)
    INTO v_nomi FROM _abb a;

  INSERT INTO public.import_fatture_esterne (user_id, created_by, azienda_id, periodo_dal, periodo_al, sostituisce_ordini, fonte, nome_file, fatture_count, riepilogo)
  VALUES (v_owner, v_owner, v_azienda, '2026-01-01', '2026-11-27', true, 'migrazione', 'fatture_zuegg_2026 (189 fatture FH, 538.882,11 €)',
          (SELECT count(*) FROM _fz f JOIN _abb a USING (cliente) WHERE a.cliente_id IS NOT NULL), '{}'::jsonb)
  ON CONFLICT (azienda_id, periodo_dal, periodo_al) DO UPDATE SET fonte = EXCLUDED.fonte, nome_file = EXCLUDED.nome_file,
    fatture_count = EXCLUDED.fatture_count, sostituisce_ordini = EXCLUDED.sostituisce_ordini, updated_at = now()
  RETURNING id INTO v_import;

  INSERT INTO public.fatture_esterne (user_id, created_by, azienda_id, cliente_id, import_id, tipo_documento, codice_documento, numero,
    data_documento, importo, scadenza, pagamento, stato, nome_cliente_documento)
  SELECT v_owner, v_owner, v_azienda, a.cliente_id, v_import, 'fattura', 'FH', f.numero, f.data, f.importo, f.scadenza, f.pagamento, 'Pagata', f.cliente
  FROM _fz f JOIN _abb a USING (cliente)
  WHERE a.cliente_id IS NOT NULL
  ON CONFLICT (azienda_id, tipo_documento, numero) DO UPDATE SET cliente_id = EXCLUDED.cliente_id, import_id = EXCLUDED.import_id,
    data_documento = EXCLUDED.data_documento, importo = EXCLUDED.importo, scadenza = EXCLUDED.scadenza, pagamento = EXCLUDED.pagamento,
    stato = EXCLUDED.stato, codice_documento = EXCLUDED.codice_documento, nome_cliente_documento = EXCLUDED.nome_cliente_documento, updated_at = now();

  UPDATE public.import_fatture_esterne SET totale = (SELECT coalesce(sum(importo), 0) FROM public.fatture_esterne WHERE import_id = v_import)
  WHERE id = v_import;

  -- Riconciliazione: ultimo progressivo per cliente (periodo 2026), attivo o già
  -- sostituito da questo stesso import (così rieseguire conserva il riepilogo)
  FOR g IN
    SELECT DISTINCT ON (s.cliente_id) s.cliente_id, s.periodo_dal, s.periodo_al, s.fatturato
    FROM public.statistiche_esterne s
    WHERE s.azienda_id = v_azienda AND (s.stato = 'attiva' OR s.sostituita_da_import = v_import) AND s.periodo_dal <= '2026-11-27' AND s.periodo_al >= '2026-01-01'
    ORDER BY s.cliente_id, s.periodo_al DESC, s.periodo_dal
  LOOP
    SELECT coalesce(sum(importo), 0) INTO v_fatt FROM public.fatture_esterne
      WHERE azienda_id = v_azienda AND cliente_id = g.cliente_id AND data_documento BETWEEN g.periodo_dal AND g.periodo_al;
    IF v_fatt = g.fatturato THEN
      UPDATE public.statistiche_esterne SET stato = 'sostituita', sostituita_da_import = v_import, sostituita_il = now(),
        nota_sostituzione = 'Sostituito dalle fatture Zuegg FH 01/01/2026 → 27/11/2026'
      WHERE azienda_id = v_azienda AND cliente_id = g.cliente_id AND periodo_dal = g.periodo_dal AND stato = 'attiva';
    ELSE
      RAISE NOTICE 'Fatture Zuegg: progressivo diverso per cliente % (progressivo %, fatture %): lasciato attivo.', g.cliente_id, g.fatturato, v_fatt;
    END IF;
    v_ric := v_ric || jsonb_build_object('cliente_id', g.cliente_id, 'periodo_dal', g.periodo_dal, 'periodo_al', g.periodo_al,
      'progressivo', g.fatturato, 'fatture', v_fatt, 'differenza', v_fatt - g.fatturato, 'sostituito', v_fatt = g.fatturato);
  END LOOP;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'codice', o.codice, 'cliente_id', o.cliente_id, 'data', o.data_ordine, 'totale', o.totale)), '[]'::jsonb)
    INTO v_ordini
  FROM public.ordini o
  WHERE o.azienda_id = v_azienda AND o.deleted_at IS NULL AND o.status NOT IN ('annullato', 'stand_by')
    AND o.data_ordine BETWEEN '2026-01-01' AND '2026-11-27'
    AND o.cliente_id IN (SELECT cliente_id FROM public.fatture_esterne WHERE import_id = v_import);

  UPDATE public.import_fatture_esterne SET riepilogo = jsonb_build_object(
    'fatture_nell_elenco', 189, 'totale_elenco', 538882.11,
    'fatture_caricate', (SELECT count(*) FROM public.fatture_esterne WHERE import_id = v_import),
    'totale_caricato', (SELECT coalesce(sum(importo), 0) FROM public.fatture_esterne WHERE import_id = v_import),
    'abbinamenti', v_nomi, 'riconciliazione', v_ric, 'ordini_sovrapposti', v_ordini)
  WHERE id = v_import;

  RAISE NOTICE 'Fatture Zuegg: caricate % fatture su 189.', (SELECT count(*) FROM public.fatture_esterne WHERE import_id = v_import);
END $$;

DROP TABLE IF EXISTS _fz, _abb;
DROP FUNCTION IF EXISTS public._norm_nome_cliente(text);
