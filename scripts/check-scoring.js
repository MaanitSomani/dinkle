#!/usr/bin/env node
/* Checks every shot option in every decision, in both modes, against scoring.js.
   Usage: node scripts/check-scoring.js            summary + failures (exit 1 if anything fails)
          node scripts/check-scoring.js --table    also one row per decision
          node scripts/check-scoring.js --ideals   the ideal-spot review table (markdown; generated spots are marked)
   Fails if, for any decision:
     A  best shot at its ideal isn't 100 (Standard) / 95..100 (Pro)
     B  Standard best shot at its ring edge isn't 85..95
     W  a wrong shot at its own ideal isn't 35..60, or totals over 60 anywhere on the court (either mode, touch or not)
     X  a wrong shot, anywhere on the court, beats the best shot at its ring edge (either mode)
     P  Standard gives 100 outside the inner 35% of the best shot's ring
     I  a shot has no ideal (let it go never has one; Erne/ATP only when authored), or the best shot's ideal isn't d.best
     O  out/net over the caps;  C  missing intent;  E  daily order broken */
'use strict';
const path=require('path');
global.THREE={Vector3:class{constructor(x,y,z){this.x=x;this.y=y;this.z=z}}};global.window=global;
const DK=require(path.join(__dirname,'..','scoring.js'));require(path.join(__dirname,'..','puzzles.js'));
const P=global.PP_PUZZLES,C=DK.C,arg=process.argv.slice(2);
if(arg.includes('--ideals')){
  console.log('| # | Shot | x | z | Why |\n|---|---|---|---|---|');
  P.forEach((p,i)=>p.d.forEach((d,j)=>d.s.forEach(k=>{const it=DK.idealFor(d,k);
    console.log(`| ${i+1}.${j+1} | ${k}${k===d.best[0]?' **best**':''} | ${it?it.x:'-'} | ${it?it.z:'-'} | ${it?it.why+(it.generated?' (generated)':''):k==='letgo'?'no landing spot':'NONE: Erne/ATP spots are only authored'} |`)})));
  return;
}
const fails=[],exempt=[],rows=[],mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const sum={standard:{best:[],edge:[],wrong:[],bad:[],ok:[]},pro:{best:[],edge:[],wrong:[],bad:[],ok:[]}};
let shots=0,gen=0,none=0;
const S=(d,k,p,m,t)=>DK.scoreDecision(d,k,p,m,{touch:!!t}).s,inC=p=>Math.abs(p.x)<=10&&p.z>=-22&&p.z<=-C.NET_ZONE_FT;
P.forEach((pz,i)=>pz.d.forEach((d,j)=>{
  const id=`#${i+1}.${j+1}`,bs=d.best[0],it=DK.idealTarget(d),bad=m=>fails.push(`${id} ${m}`),row=[id,bs];
  d.s.forEach((k,n)=>{if(!DK.INTENTS.includes((d.it||[])[n]))bad('C no intent for '+k);
    const a=DK.idealFor(d,k);if(k!=='letgo'){shots++;if(!a)none++;else if(a.generated)gen++}
    if(!a){if(k==='letgo'||((k==='erne'||k==='atp')&&k!==bs))exempt.push(`${id} ${k}`);else bad('I no ideal for '+k)}
    else if(!inC(a)||a.r<=0||!a.why)bad(`I bad ideal for ${k}`)});
  if(it&&(it.x!==d.best[1]||it.z!==d.best[2]))bad('I best ideal differs from d.best');
  for(const m of DK.MODES){
    const A=S(d,bs,it,m);sum[m].best.push(A);if(m==='standard'?A!==100:A<95||A>100)bad(`A ${m} best ${bs} ${A}`);
    const edge=[];if(it)for(let a=0;a<16;a++){const p={x:it.x+Math.cos(a*Math.PI/8)*it.r,z:it.z+Math.sin(a*Math.PI/8)*it.r};if(inC(p))edge.push(S(d,bs,p,m))}
    const E=edge.length?Math.min(...edge):A;if(edge.length)sum[m].edge.push(mean(edge));
    if(m==='standard'&&edge.some(e=>e<85||e>95))bad(`B edge ${Math.min(...edge)}..${Math.max(...edge)}`);
    row.push(`${m}: best ${A} edge ${E}`);
    for(const k of d.s){
      if(k!=='letgo'){
        if(S(d,k,{x:0,z:-23},m)>C.OUT_CAP||S(d,k,{x:11,z:-9},m)>C.OUT_CAP||S(d,k,{x:0,z:1},m)>C.NET_CAP)bad(`O ${m} ${k}`);
        let top=0;for(let x=-10;x<=10;x+=.5)for(let z=-22;z<=-.5;z+=.5){const v=S(d,k,{x,z},m),t=S(d,k,{x,z},m,true);if(v>top)top=v;if(t>top)top=t;
          if(m==='standard'&&v===100&&Math.hypot(x-it.x,z-it.z)>it.r*C.PERFECT_RADIUS_FRAC+1e-9)bad(`P ${k} at ${x},${z}`)}
        if(k!==bs){if(top>C.WRONG_SHOT_CAP)bad(`W ${m} ${k} up to ${top}`);if(top>E)bad(`X ${m} ${k} ${top} beats ${bs} at its ring edge ${E}`)}
      }
      if(k===bs)continue;
      const a=DK.idealFor(d,k);if(!a)continue;
      const v=S(d,k,a,m);sum[m].wrong.push(v);sum[m][DK.shotScore(d,k).cls].push(v);row.push(`${k} ${v}`);
      if(v<35||v>60)bad(`W ${m} ${k} at its ideal ${v}`);
      if(v>E)bad(`X ${m} ${k} ${v} beats ${bs} at its ring edge ${E}`);
    }
  }
  rows.push(row.join(' | '));
}));
if(arg.includes('--table'))rows.forEach(r=>console.log(r));
console.log(`${P.length*3} decisions, ${shots} aimed shot options: ${shots-gen-none} authored ideals, ${gen} generated, ${none} without one.`);
console.log('No ideal by design: '+exempt.join(', '));
console.log('\naverage     best@ideal  best@ring edge  wrong@own ideal  (acceptable)  (bad)');
for(const m of DK.MODES){const f=k=>mean(sum[m][k]).toFixed(1);console.log(`${m.padEnd(12)}${f('best').padEnd(12)}${f('edge').padEnd(16)}${f('wrong').padEnd(17)}${f('ok').padEnd(14)}${f('bad')}`)}
for(const m of DK.MODES)console.log(`${m}: best@ideal ${Math.min(...sum[m].best)}..${Math.max(...sum[m].best)}, wrong@own ideal ${Math.min(...sum[m].wrong)}..${Math.max(...sum[m].wrong)}`);
const O=global.PP_DAILY_ORDER||[],g=c=>c==='Hand battles'?'Speed-ups':c;
if(O.length!==P.length||new Set(O).size!==P.length||O.some(n=>!(n>=1&&n<=P.length)))fails.push('E daily order');
else for(let d=3;d<O.length;d++)if(g(P[O[d]-1].cat)===g(P[O[d-1]-1].cat))fails.push(`E days ${d},${d+1} same category`);
if(fails.length){const u=[...new Set(fails)];console.log(`\n${u.length} FAILED:`);u.slice(0,40).forEach(f=>console.log('  '+f));process.exitCode=1}
else console.log('\nAll checks passed.');
