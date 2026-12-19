// Katalog niestandardowych przypadków F2L dla slotu docelowego (FR, FL)
const P=require('../js/pairsolver.js'), Cube=require('../js/cube.js');
P.init();
const SLOTS=P.SLOTS;
const POSNAME_C={0:'góra',1:'góra',2:'góra',3:'góra',4:'FR',5:'FL',6:'BL',7:'BR'};
const POSNAME_E={0:'góra',1:'góra',2:'góra',3:'góra',8:'FR',9:'FL',10:'BL',11:'BR'};
function parity(a){let p=0;const v=a.slice();for(let i=0;i<v.length;i++)while(v[i]!==i){const j=v[i];[v[i],v[j]]=[v[j],v[i]];p^=1;}return p;}
function build(slot,pc,oc,pe,oe){
  const [c0,e0]=SLOTS[slot]; const st=P.ID();
  // narożnik
  const ci=st.cp.indexOf(c0); [st.cp[ci],st.cp[pc]]=[st.cp[pc],st.cp[ci]];
  const ei=st.ep.indexOf(e0); [st.ep[ei],st.ep[pe]]=[st.ep[pe],st.ep[ei]];
  st.co[pc]=oc; st.eo[pe]=oe;
  const freeC=[0,1,2,3].filter(x=>x!==pc), freeE=[0,1,2,3].filter(x=>x!==pe);
  const cs=st.co.reduce((a,b)=>a+b,0)%3; if(cs) st.co[freeC[0]]=(st.co[freeC[0]]+3-cs)%3;
  const es=st.eo.reduce((a,b)=>a+b,0)%2; if(es) st.eo[freeE[0]]^=1;
  if(parity(st.cp)!==parity(st.ep)){ const [a,b]=freeE; [st.ep[a],st.ep[b]]=[st.ep[b],st.ep[a]]; }
  return st;
}
const Umove=P.fromAlg('U');
const mul=(a,b)=>({cp:b.cp.map(i=>a.cp[i]),co:b.cp.map((i,k)=>(a.co[i]+b.co[k])%3),ep:b.ep.map(i=>a.ep[i]),eo:b.ep.map((i,k)=>(a.eo[i]+b.eo[k])%2)});
function key(st,slot){const L=P.locate(st);const [c0,e0]=SLOTS[slot];return L.c[c0]*24+L.e[e0];}
function catalog(slot){
  const [c0,e0]=SLOTS[slot]; const seen=new Set(), out=[];
  for(const pc of [0,1,2,3,4,5,6,7]) for(let oc=0;oc<3;oc++) for(const pe of [0,1,2,3,8,9,10,11]) for(let oe=0;oe<2;oe++){
    const basic=(pc<4||pc===c0)&&(pe<4||pe===e0); if(basic) continue;
    let st=build(slot,pc,oc,pe,oe);
    // klasa AUF: U przed (stan po U^k)
    let ks=[],s=st; for(let k=0;k<4;k++){ks.push(key(s,slot)); s=mul(s,Umove);}
    const kmin=Math.min(...ks); if(seen.has(kmin)) continue; seen.add(kmin);
    const r=P.solveAll(st,slot);
    out.push({slot,pc,pe,oc,oe,cLoc:POSNAME_C[pc],eLoc:POSNAME_E[pe],...r});
  }
  return out;
}
const res={};
for(const slot of ['FR','FL']){ const t=Date.now(); res[slot]=catalog(slot); console.error(slot,res[slot].length,(Date.now()-t)+'ms'); }
require('fs').writeFileSync('catalog_raw.json',JSON.stringify(res));
