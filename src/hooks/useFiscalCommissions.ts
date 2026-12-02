import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {Commission,FiscalData,Receipt} from '@/lib/fiscal/engine';
import { getDataOwnerId } from "@/lib/dataOwner";
import { caricaVociStatistiche } from "@/lib/statisticheLoader";
export function useFiscalCommissions(){const {user}=useAuth();return useQuery({queryKey:['fiscal-commissions',user?.id],enabled:!!user,refetchOnMount:'always',refetchOnWindowFocus:true,queryFn:async()=>{
 if(!user)return [];
 const owner=await getDataOwnerId(user.id);
 async function load(table:'ordini'|'scadenziario_fatture'|'movimenti_provvigione'|'aziende'|'commission_receipts'){
 const result:any[]=[];for(let from=0;;from+=1000){let q=supabase.from(table).select('*').eq('user_id',owner).order('id').range(from,from+999);if(table==='ordini'||table==='aziende')q=q.is('deleted_at',null);const {data,error}=await q;if(error)throw error;result.push(...data);if(data.length<1000)break;}return result;
 }
 const [orders,invoices,movements,companies,receipts]=await Promise.all([load('ordini'),load('scadenziario_fatture'),load('movimenti_provvigione'),load('aziende'),load('commission_receipts')]);
 const companyMap=new Map(companies.map(c=>[c.id,c]));
 const out:Commission[]=[];
 for(const [source,records] of [['ordine',orders],['fattura',invoices],['movimento',movements]] as const){for(const r of records){
 if(source==='ordine'&&['annullato','stand_by'].includes(r.status))continue;
 const fiscal=(r.fiscal_data??{}) as FiscalData,company=companyMap.get(r.azienda_id),related=(receipts as Receipt[]).filter(p=>p.source===source&&p.source_id===r.id);
 const competence=fiscal.competence_from??(source==='ordine'?r.data_ordine:source==='fattura'?(r.anno_competenza&&r.trimestre_competenza?`${r.anno_competenza}-${String((r.trimestre_competenza-1)*3+1).padStart(2,'0')}-01`:r.data_fattura):r.anno&&r.trimestre?`${r.anno}-${String((r.trimestre-1)*3+1).padStart(2,'0')}-01`:null);
 const recognized=source==='ordine'?r.provvigione_riconosciuta:null;
 const estimated=source==='ordine'&&fiscal.gross==null&&recognized==null;
 const gross=fiscal.gross??recognized??(source==='ordine'?(r.condizione_applicata_id&&r.provvigione_prevista!=null?r.provvigione_prevista:(company?.provvigione_percentuale!=null?Number(r.totale)*Number(company.provvigione_percentuale)/100:null)):source==='fattura'?r.provvigione_calcolata:r.importo);
 const status=source==='movimento'?r.stato:r.stato_provvigione??((r.provvigione_pagata||r.provvigione_incassata)?'pagata':'da_pagare');
 const paidSnapshot=source==='movimento'?(status==='pagata'?r.importo:null):r.importo_provvigione_pagata;
 const paidDate=source==='movimento'?r.data_pagamento:r.data_incasso_provvigione;
 const issues:string[]=[];if(!r.fiscal_subject_id)issues.push('Intestatario da assegnare');if(!r.fiscal_mandate_id)issues.push('Mandato da collegare');if(!competence)issues.push('Competenza mancante');if(gross==null)issues.push('Importo lordo mancante');if(['pagata','parziale'].includes(status)&&!related.length&&!fiscal.receipts_managed&&(!paidDate||!(Number(paidSnapshot)>0)))issues.push('Stato incassato senza data o importo: escluso dagli incassi');if(estimated)issues.push('Provvigione prevista, non ancora documentata');
 if(!fiscal.receipts_managed&&related.length===0&&Number(paidSnapshot)>0&&paidDate)issues.push('Incasso cumulativo precedente da riconciliare');
 out.push({id:(source==='ordine'?'ord-':source==='fattura'?'sc-':'mv-')+r.id,source,sourceId:r.id,number:r.codice??r.numero_fattura??r.descrizione??r.tipo,companyId:r.azienda_id,company:company?.nome??r.azienda_nome??'Da collegare',customerId:r.cliente_id??null,customer:r.cliente_nome??'',competence,competenceUntil:fiscal.competence_until??null,subjectId:r.fiscal_subject_id,mandateId:r.fiscal_mandate_id,gross:gross==null?null:Number(gross),estimated,paidSnapshot:paidSnapshot==null?null:Number(paidSnapshot),paidDate,status,fiscal,receipts:related,issues,revenue:source==='movimento'?0:Number(r.totale??r.importo??0),notes:r.note_provvigione??r.note??null});
 }}
 // Statistiche delle aziende: provvigione prevista sulla quota di fatturato
 // che non è già negli ordini dell'app (gli ordini hanno la loro riga sopra).
 const voci=(await caricaVociStatistiche()).filter(v=>v.totale!==0);
 if(voci.length){
  const nomi=new Map<string,string>();
  const ids=[...new Set(voci.map(v=>v.cliente_id))];
  for(let i=0;i<ids.length;i+=200){const {data}=await supabase.from('clienti').select('id,nome').in('id',ids.slice(i,i+200));(data??[]).forEach(c=>nomi.set(c.id,c.nome));}
  for(const v of voci){
   const company=companyMap.get(v.azienda_id);
   const pct=company?.provvigione_percentuale!=null?Number(company.provvigione_percentuale):null;
   const gross=pct!=null?Math.round(v.totale*pct)/100:null;
   const issues=['Provvigione prevista da statistiche azienda: l’incasso si registra dall’estratto conto'];
   if(gross==null)issues.push('Percentuale provvigione dell’azienda mancante');
   const gg=(d:string)=>d.split('-').reverse().join('/');
   const number=v.tipo==='fattura'?`Fattura storica ${v.documento?.codice??''} ${v.documento?.numero??''} del ${gg(v.al)}`.replace(/\s+/g,' '):v.tipo==='rettifica_ordine'?`Rettifica: ordine coperto da fatture (${gg(v.al)})`:`Statistiche ${gg(v.dal)} → ${gg(v.al)}`;
   if(v.tipo==='rettifica_ordine')issues.splice(0,issues.length,'Ordine già incluso nelle fatture storiche: provvigione compensata per non contarla due volte');
   if(v.tipo==='fattura')issues.splice(0,1,'Provvigione prevista da fattura storica dell’azienda: l’incasso si registra dall’estratto conto');
   out.push({id:'st-'+v.id,source:'statistica',sourceId:v.statistica_id,number,companyId:v.azienda_id,company:company?.nome??'Da collegare',customerId:v.cliente_id,customer:nomi.get(v.cliente_id)??'',competence:v.al,competenceUntil:null,subjectId:null,mandateId:null,gross,estimated:true,paidSnapshot:null,paidDate:null,status:'da_pagare',fiscal:{} as FiscalData,receipts:[],issues,revenue:v.totale,notes:v.tipo==='progressivo'&&(v.ordini_app||v.fatture_app)?`Statistica ${v.incremento.toFixed(2)} € meno ordini già nell’app ${v.ordini_app.toFixed(2)} € e fatture storiche ${(v.fatture_app??0).toFixed(2)} €`:v.tipo==='fattura'?[v.documento?.pagamento,v.documento?.scadenza?`scadenza ${gg(v.documento.scadenza)}`:null].filter(Boolean).join(' · ')||null:null});
  }
 }
 return out;
 }});}
