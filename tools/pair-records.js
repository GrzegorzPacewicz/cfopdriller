const Cube=require('../js/cube.js'), P=require('../js/pairsolver.js');
const raw=JSON.parse(require('fs').readFileSync('catalog_raw.json'));
const L=s=>s?s.split(' ').length:0;
const ORDER=['góra','FR','FL','BR','BL'];
const groupName=(c,e)=>`Róg ${c==='góra'?'na górze':'w '+c}, krawędź ${e==='góra'?'na górze':'w '+e}`;
const out={}; let bad=0;
for(const slot of ['FR','FL']){
  const set=`f2l_${slot}_niestandardowe`;
  const rows=raw[slot].map(r=>({...r,main:r.eo||r.opt}));
  rows.sort((a,b)=>ORDER.indexOf(a.cLoc)-ORDER.indexOf(b.cLoc)||ORDER.indexOf(a.eLoc)-ORDER.indexOf(b.eLoc)||L(a.main)-L(b.main)||a.main.localeCompare(b.main));
  const cnt={}; out[set]=rows.map((r,i)=>{
    const g=groupName(r.cLoc,r.eLoc); cnt[g]=(cnt[g]||0)+1;
    const alts=[...new Set([r.opt,r.ru].filter(a=>a&&a!==r.main))];
    const notes=`Optymalne: ${L(r.opt)} · bez psucia EO: ${r.eo?L(r.eo):'—'} · RU: ${r.ru?L(r.ru):'—'}`;
    const name=`${r.cLoc} + ${r.eLoc} ${cnt[g]}`;
    // weryfikacja w modelu naklejek
    const st=Cube.caseState(r.main);
    for(const a of [r.main,...alts]) if(!Cube.solves(st,a,'f2l',slot)){bad++; console.error('ZŁE',set,name,a);}
    return {name,group:g,alg:r.main,alts,notes};
  });
}
console.error('błędne',bad, Object.fromEntries(Object.entries(out).map(([k,v])=>[k,v.length])));
require('fs').writeFileSync('../data/f2l-niestandardowe.json',JSON.stringify(out));
// statystyki
for(const [k,v] of Object.entries(out)){ const eo=v.filter(x=>!x.notes.includes('EO: —')).length, ru=v.filter(x=>!x.notes.endsWith('RU: —')).length; console.error(k,'z EO',eo,'z RU',ru,'max',Math.max(...v.map(x=>L(x.alg)))); }
console.log(JSON.stringify(out['f2l_FR_niestandardowe'].slice(0,8),null,1));
