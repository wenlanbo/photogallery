// Shared helpers for round-2 sketches: honest captions from real metadata only.
(function(){
  const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const cam=s=>({'SONY ILCE-7M4':'Sony A7 IV','FUJIFILM X-T30':'Fuji X-T30','RICOH RICOH GR III':'Ricoh GR III','iPhone 15 Pro':'Instax print'})[s]||s;
  const W={
    src:(p,s='l')=>`photos/${s}/${p.id}.jpg`,
    film:p=>!!p.roll,
    title:p=>p.roll?(p.roll==='KODAK 400'?`Kodak 400 · frame ${p.frame}`:`Roll ${p.roll} · frame ${p.frame}`):cam(p.source),
    cam,
    how:p=>p.roll?p.source:(p.lens&&!/iPhone/.test(p.lens)?p.lens:(/iPhone/.test(p.source)?'phone snapshot of the print':'digital')),
    when:p=>{if(!p.date)return p.roll?'35mm':'';const[y,m,d]=p.date.split('-');return `${+d} ${M[m-1]} ${y}`},
    group:{people:'People',dogs:'Dogs',city:'City',night:'After dark'},
    load:src=>new Promise(r=>{const i=new Image();i.decoding='async';i.onload=()=>r(i);i.onerror=()=>r(null);i.src=src}),
    reduced:matchMedia('(prefers-reduced-motion: reduce)').matches
  };
  window.W=W;
})();
