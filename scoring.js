/* Dinkle scoring: one place for shot data and both scoring modes.
   Loaded by index.html (window.DK) and by scripts/check-scoring.js (require).
   Entry point: scoreDecision(decision, shot, aim, mode, opts)   mode = 'standard' | 'pro', opts.touch = touch aiming
   In both modes placement is measured against the CHOSEN shot's own ideal spot (decision.ideal in puzzles.js),
   and a wrong shot type never totals more than WRONG_SHOT_CAP.

   STANDARD  shot score (best 75 / acceptable 50-60 / bad 10-25) + placement 0..25: full inside the ideal ring, smooth
     falloff to 0 at FALLOFF_FT past it. 100 only for the best shot inside the inner PERFECT_RADIUS_FRAC of its ring;
     anything else caps at NON_PERFECT_CAP. Out caps at OUT_CAP, net at NET_CAP.
   PRO  the original curve, s - (s - base) * (d / r)^PRO_EXPONENT, against the chosen shot's ideal; outside it, base.
     Best shot: s = its authored score (at least PRO_BEST_MIN), base = the zone default where it landed, at least PRO_BEST_FLOOR
     (so a wrong shot can't beat it). Wrong shot: s = shot score + 25, capped; base = the zone default scaled to s, at most
     PRO_WRONG_BASE_FRAC of it. No touch boost, sideline penalty, out and net = 0.
   Court units are feet (20 x 44). */
(function(root){
'use strict';

/* ---------- tuning: STANDARD ---------- */
const SHOT_FLOOR_BEST=75;          // best shot type, any placement that stays in
const SHOT_FLOOR_OK=[50,60];       // acceptable shot types (data max >= ACCEPT_MIN), scaled by how close to the best they are
const SHOT_FLOOR_BAD=[10,25];      // bad shot types, scaled by the data max
const ACCEPT_MIN=70;               // a shot whose best possible data score is >= this counts as acceptable
const PLACEMENT_MAX=25;            // placement points for best/acceptable shots
const WRONG_SHOT_CAP=60;           // any shot type other than the best one: total never above this
const FALLOFF_FT=3.0;              // placement slides from full to 0 over this many feet past the target radius
const MOBILE_RADIUS_BOOST=1.25;    // touch aiming: target radii x1.25 (Standard only; was 1.4)
const PERFECT_RADIUS_FRAC=0.35;    // 100 needs the best shot inside this fraction of the ideal ring's radius...
const NON_PERFECT_CAP=95;          // ...everything else caps here
const SIDELINE_RISK_FT=9.2;        // landing within ~1 ft of a sideline...
const SIDELINE_RISK_PENALTY=5;     // ...costs this many placement points (not ATP)
const OUT_CAP=20;                  // past the baseline or sideline
const NET_CAP=10;                  // into the net
const NET_ZONE_FT=0.5;             // landing this close to the net (or on your side) means it hit the net

/* ---------- tuning: PRO (exponent, sideline and out are from the original game) ---------- */
const PRO_EXPONENT=1.5;            // value = s - (s - base) * (d / r)^1.5 inside a target
const PRO_SIDELINE_FT=9.2;         // |x| past this...
const PRO_SIDELINE_PENALTY=8;      // ...costs 8 points (not ATP)
const PRO_OUT_SCORE=0;             // out balls
const PRO_NET_SCORE=0;             // net balls (the original game could not aim into the net; scored like an out ball)
const PRO_BEST_MIN=95;             // the best shot on its ideal scores at least this (12 were authored at 92-94)
const PRO_BEST_FLOOR=60;           // the best shot, in the court, never scores below this (= WRONG_SHOT_CAP)
const PRO_WRONG_BASE_FRAC=0.7;     // wrong shots: what a miss in the best zone keeps, so placement still matters
const PRO_LETGO_DEFAULT=10;        // letting a ball go when the puzzle gives no score for it

const MODES=['standard','pro'];
const normMode=m=>m==='pro'?'pro':'standard';

/* ---------- shots: display name, description, net clearance (ft), speed (ft/s) ---------- */
const SHOT={
  ret:{n:'Deep return',d:'High, deep and slow',c:5.5,v:34},
  drop:{n:'Drop',d:'Soft arc into the kitchen',c:3.9,v:28},
  hybrid:{n:'Off-speed drive',d:'Low, 60–70% pace, topspin',c:3.5,v:46},
  drive:{n:'Drive',d:'Flat and hard',c:3.35,v:64},
  lob:{n:'Lob',d:'Over their heads',c:13,v:30},
  dink:{n:'Dink',d:'Soft, lands in the kitchen',c:3.5,v:20},
  reset:{n:'Block / reset',d:'Absorb pace, land it soft',c:3.4,v:24},
  roll:{n:'Topspin roll',d:'Rolled, dips at their feet',c:3.7,v:42},
  speedup:{n:'Speed-up',d:'Fast and flat at the hip',c:3.2,v:60},
  attack:{n:'Put-away',d:'Hard and down at the feet',c:3.15,v:66},
  punch:{n:'Punch volley',d:'Firm volley, deep',c:3.5,v:50},
  smash:{n:'Overhead',d:'Full swing smash',c:3.3,v:72},
  erne:{n:'Erne',d:'Jump around the kitchen, volley',c:3.2,v:55},
  atp:{n:'Around the post',d:'Low, outside the net post',c:.8,v:40},
  letgo:{n:'Let it go',d:'Don’t touch it',c:0,v:0}
};
const INTENTS=['reset','neutralize','attack','move them','defend'];
/* zone texts and default zone scores (k = kitchen, t = transition, d = deep) */
const TXT={
  ret:{k:['Short return','Way too short.'],t:['Short return','A short return lets the server step in and attack.'],d:['Deep return','Deep and safe.']},
  drop:{k:['Drop into the kitchen','Low and in the kitchen. It does the job, but a better spot would hurt them more.'],t:['Drop landed short of the kitchen','It sat up in their transition zone, so they can step in and attack it.'],d:['Drop floated deep','Too long for a drop. It reaches them at a comfortable height.']},
  hybrid:{k:['Off-speed drive that sat up','A topspin ball with pace that lands in the kitchen bounces up into an attack.'],t:['Off-speed drive at their feet','Medium pace at their feet. Where it lands decides whether it works.'],d:['Deep off-speed drive','It keeps them back, but a set player blocks it easily.']},
  drive:{k:['Drive into the kitchen','A hard ball landing short pops up for them.'],t:['Drive at their feet','Pace at the feet. It only works if the ball and your read allow it.'],d:['Deep drive','A deep drive gives a set player an easy block.']},
  lob:{k:['Short lob','A short lob is a free overhead.'],t:['Short lob','A short lob is a free overhead.'],d:['Deep lob','It got over, but a lob from here is low-percentage.']},
  dink:{k:['Dink into the kitchen','Safe and hard to attack. A better spot would have done more.'],t:['Long dink','It lands past the kitchen line and gives them something to hit.'],d:['Dink sailed deep','That’s no longer a dink. It’s a floater.']},
  reset:{k:['Reset into the kitchen','Soft and low. You took the pace off it.'],t:['Reset landed long','It lands in transition. They can play it, but it gives them a look.'],d:['Deep block','It keeps them back but hands their pace back to them.']},
  roll:{k:['Roll into the kitchen','Topspin landing in the kitchen kicks up, which is easy for them.'],t:['Roll at their feet','Topspin dipping at their feet. Good, if the ball was high enough to roll.'],d:['Deep roll','It pushes them back. Fine, not decisive.']},
  speedup:{k:['Speed-up that landed short','A fast ball that dies in their kitchen is easy to block.'],t:['Speed-up at a body','Fast and at a player. Height and target decide it.'],d:['Speed-up that sailed deep','Flat and long. It may go out, and it gives them time.']},
  attack:{k:['Put-away into the kitchen','A hard ball short in the kitchen is easy to block, or it bounces up.'],t:['Put-away at their feet','Hard and down at the feet. It depends on whether the ball was high enough.'],d:['Deep put-away','Hard and deep. They have time to block it.']},
  punch:{k:['Short punch','A punch that lands short sits up.'],t:['Punch at their feet','A firm volley at their feet.'],d:['Deep punch','Firm and deep. It buys you time.']},
  smash:{k:['Overhead into the kitchen','A smash that bounces short lets them block it.'],t:['Overhead mid-court','Hard, but it bounces where they can reach it.'],d:['Deep overhead','Deep and hard. Tough to return.']},
  erne:{k:['Soft Erne','You took it early, but a soft finish lets them recover.'],t:['Erne volley','You took time away. Placement decides it.'],d:['Deep Erne','Hard and deep. They have time to react.']},
  atp:{k:['Around the post, short','Around the post and short.'],t:['Around the post into the court','It went around the post but sits in the middle of their court.'],d:['Around the post, deep','Around the post, deep. They can run it down.']}
};
const DEF={ret:{k:15,t:35,d:75},drop:{k:72,t:38,d:20},hybrid:{k:30,t:42,d:34},drive:{k:15,t:28,d:28},lob:{k:3,t:5,d:16},dink:{k:70,t:42,d:22},reset:{k:68,t:50,d:40},roll:{k:30,t:52,d:48},speedup:{k:18,t:40,d:34},attack:{k:22,t:42,d:38},punch:{k:24,t:48,d:55},smash:{k:30,t:55,d:62},erne:{k:40,t:55,d:50},atp:{k:60,t:45,d:35}};
/* opponent-side court zones as rectangles [x0,x1,z0,z1] */
const ZONES={k:[-10,10,-7,-NET_ZONE_FT],t:[-10,10,-15,-7],d:[-10,10,-22,-15]};

/* ---------- helpers ---------- */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,u)=>a+(b-a)*clamp(u,0,1);
const smooth=u=>{u=clamp(u,0,1);return u*u*(3-2*u)};
const zoneOf=p=>p.z>-7?'k':p.z>-15?'t':'d';
function zoneVal(R,k,z){const zo=R[z]!=null?R[z]:DEF[k][z];return Array.isArray(zo)?zo:[zo,TXT[k][z][0],TXT[k][z][1]]}
const lc=s=>s.charAt(0).toLowerCase()+s.slice(1);
const falloff=e=>e<=0?1:1-smooth(e/FALLOFF_FT);

/* best possible data score for a shot type in this decision (the puzzle author's numbers) */
function dataMax(d,k){const R=d.r[k]||{};if(k==='letgo')return R.s!=null?R.s:10;let m=0;for(const z of['k','t','d'])m=Math.max(m,zoneVal(R,k,z)[0]);for(const t of (R.T||[]))m=Math.max(m,t[3]);return m}

/* shot class and shot score (the floor) */
function shotScore(d,k){
  if(k===d.best[0])return{cls:'best',pts:SHOT_FLOOR_BEST};
  const m=dataMax(d,k),top=Math.max(dataMax(d,d.best[0]),ACCEPT_MIN+1);
  if(m>=ACCEPT_MIN)return{cls:'ok',pts:lerp(SHOT_FLOOR_OK[0],SHOT_FLOOR_OK[1],(m-ACCEPT_MIN)/(top-ACCEPT_MIN))};
  return{cls:'bad',pts:lerp(SHOT_FLOOR_BAD[0],SHOT_FLOOR_BAD[1],m/ACCEPT_MIN)};
}

/* ideal spot for a shot in this decision, or null (let it go, or an Erne/ATP nobody authored a spot for) */
function idealFor(d,k){
  const a=d.ideal&&d.ideal[k];if(!a)return null;
  const t=((d.r[k]||{}).T||[]).find(t=>t[0]===a[0]&&t[1]===a[1]);
  return{shot:k,x:a[0],z:a[1],r:a[2],why:a[3],generated:!!a[4],s:t?t[3]:null,v:t?t[4]:null};
}
/* ideal spot of the decision's best shot */
const idealTarget=d=>d.best[0]==='letgo'?null:idealFor(d,d.best[0]);

/* ---------- the scoring function ---------- */
/* d: decision, k: shot key, p: landing point {x,z} (ignored for letgo), mode: 'standard' | 'pro', opts.touch: touch aiming.
   (An object in place of mode is read as opts, with opts.mode.) */
function scoreDecision(d,k,p,mode,opts){
  if(mode&&typeof mode==='object'){opts=mode;mode=opts.mode}
  opts=opts||{};mode=normMode(mode);
  return mode==='pro'?scorePro(d,k,p):scoreStandard(d,k,p,!!opts.touch);
}

/* a ring's radius as the player sees it */
const ringRadius=(it,mode,touch)=>it?it.r*(normMode(mode)==='standard'&&touch?MOBILE_RADIUS_BOOST:1):0;
const capWrong=(cls,s)=>cls==='best'?s:Math.min(s,WRONG_SHOT_CAP);
const isNet=p=>p.z>-NET_ZONE_FT,isOut=p=>Math.abs(p.x)>10||p.z<-22;
const sideRisk=(p,k)=>Math.abs(p.x)>SIDELINE_RISK_FT&&k!=='atp';

function scoreStandard(d,k,p,touch){
  const R=d.r[k]||{},sh=shotScore(d,k),best=sh.cls==='best',shotPts=Math.round(sh.pts),it=idealFor(d,k);
  const res={mode:'standard',k,cls:sh.cls,shotPts,placePts:0,out:false,net:false,perfect:false};
  const done=(s,o)=>Object.assign(res,{s,shotPts:Math.min(s,shotPts),placePts:Math.max(0,s-shotPts)},o);
  if(k==='letgo')return done(best?100:capWrong(sh.cls,shotPts),{perfect:best,v:R.v||(best?'Let it go':'You let it go')});
  if(isNet(p))return done(Math.min(NET_CAP,shotPts),{net:true,v:'Into the net'});
  if(isOut(p))return done(Math.min(OUT_CAP,shotPts),{out:true,v:'Out'});
  const dist=it?Math.hypot(p.x-it.x,p.z-it.z):Infinity,rr=ringRadius(it,'standard',touch);
  let place=it?PLACEMENT_MAX*falloff(dist-rr):0;
  const perfect=best&&!!it&&dist<=rr*PERFECT_RADIUS_FRAC;
  if(sideRisk(p,k)&&!perfect)place=Math.max(0,place-SIDELINE_RISK_PENALTY);
  let s=clamp(Math.round(shotPts+place),0,100);if(!perfect)s=Math.min(s,NON_PERFECT_CAP);
  return done(capWrong(sh.cls,s),{perfect,v:verdict(d,k,p,it,dist,rr)});
}

function scorePro(d,k,p){
  const R=d.r[k]||{},sh=shotScore(d,k),best=sh.cls==='best',it=idealFor(d,k);
  const res={mode:'pro',k,cls:sh.cls,shotPts:0,placePts:0,out:false,net:false,perfect:false};
  if(k==='letgo'){const s=best?Math.max(PRO_BEST_MIN,R.s!=null?R.s:100):capWrong(sh.cls,R.s!=null?R.s:PRO_LETGO_DEFAULT);
    return Object.assign(res,{s,shotPts:s,perfect:best,v:R.v||'You let it go'})}
  if(isNet(p))return Object.assign(res,{s:PRO_NET_SCORE,net:true,v:'Into the net'});
  if(isOut(p))return Object.assign(res,{s:PRO_OUT_SCORE,out:true,v:'Out'});
  const zone=zoneVal(R,k,zoneOf(p))[0],dist=it?Math.hypot(p.x-it.x,p.z-it.z):Infinity;
  const peak=best?Math.max(PRO_BEST_MIN,it&&it.s||0):Math.min(WRONG_SHOT_CAP,Math.round(sh.pts)+PLACEMENT_MAX);
  const base=best?Math.min(Math.max(zone,PRO_BEST_FLOOR),peak):peak*Math.min(PRO_WRONG_BASE_FRAC,zone/Math.max(1,dataMax(d,k)));
  let s=it&&dist<it.r?peak-(peak-base)*Math.pow(dist/it.r,PRO_EXPONENT):base;
  if(Math.abs(p.x)>PRO_SIDELINE_FT&&k!=='atp')s-=PRO_SIDELINE_PENALTY;
  s=capWrong(sh.cls,clamp(Math.round(s),0,100));if(best)s=Math.max(s,PRO_BEST_FLOOR);
  const shotPts=Math.min(s,Math.round(base));
  return Object.assign(res,{s,shotPts,placePts:s-shotPts,perfect:best&&!!it&&dist<=it.r*PERFECT_RADIUS_FRAC,v:verdict(d,k,p,it,dist,it?it.r:0)});
}

/* headline: the authored target's name when you hit it, else where the ball went */
function verdict(d,k,p,it,dist,rr){
  if(it&&it.v&&dist<=rr)return it.v;
  if(it&&it.v&&dist<=rr+FALLOFF_FT)return'Close: '+lc(it.v);
  return zoneVal(d.r[k]||{},k,zoneOf(p))[1];
}

/* the most a shot could score here, aimed at its own ideal (no touch boost) */
function maxScore(d,k,mode){const it=idealFor(d,k);
  return scoreDecision(d,k,it?{x:it.x,z:it.z}:{x:0,z:-10},mode).s}

/* two-part explanation shown on the reveal and saved with the replay */
const CALLS={attack:'this ball was attackable',neutralize:'this ball called for something low they can’t attack',reset:'this ball needed a soft reset','move them':'this was a chance to move them',defend:'this was a ball to defend'};
const GENERIC={ret:'return',drop:'drop',hybrid:'off-speed drive',drive:'drive',lob:'lob',dink:'dink',reset:'reset',roll:'roll',speedup:'speed-up',attack:'put-away',punch:'punch',smash:'overhead',erne:'Erne',atp:'around-the-post',letgo:'let it go'};
function explainShot(d,k){
  const bs=d.best[0],it=idealTarget(d),cls=shotScore(d,k).cls;
  const name=bs==='letgo'?'let it go':it&&it.v?(it.v.toLowerCase().includes(GENERIC[bs].split(/[ -]/)[0].toLowerCase())?lc(it.v):GENERIC[bs]+', '+lc(it.v)):GENERIC[bs];
  if(k===bs)return bs==='letgo'?'Right call: that ball was going out.':'Right shot: '+name+'.';
  const call=bs==='letgo'?'this ball was going out':CALLS[(d.it||[])[d.s.indexOf(bs)]]||'there was a better shot';
  return(cls==='ok'?'Playable, but not the best shot: ':'Wrong shot: ')+call+'. Best shot: '+name+'.';
}
function explainPlacement(d,k,p,mode,touch){
  if(k==='letgo'||!p)return'';
  const n=GENERIC[k],it=idealFor(d,k);
  if(isNet(p))return'Placement: it went into the net.';
  if(isOut(p))return'Placement: it landed '+(p.z<-22?Math.abs(p.x)>10?'long and wide':'past the baseline':'wide of the sideline')+'.';
  if(!it)return'Placement: there was no good spot for '+(n==='Erne'?'an ':'a ')+n+' here.';
  const dist=Math.hypot(p.x-it.x,p.z-it.z),rr=ringRadius(it,mode,touch),e=dist-rr;
  const q=dist<=rr*PERFECT_RADIUS_FRAC?'Perfect':e<=0?'Good':e<=FALLOFF_FT?'Close':'Off-target';
  const ft=dist<.5?'right on':'~'+Math.max(1,Math.round(dist))+' ft from';
  const risk=sideRisk(p,k)?' It also landed within a foot of the sideline, a lot of risk for little gain.':'';
  return q+' '+n+' placement: you were '+ft+' the ideal '+n+' spot. '+it.why+risk;
}

const api={SHOT,TXT,DEF,INTENTS,ZONES,MODES,normMode,zoneOf,zoneVal,dataMax,shotScore,idealFor,idealTarget,ringRadius,scoreDecision,maxScore,explainShot,explainPlacement,
  C:{SHOT_FLOOR_BEST,SHOT_FLOOR_OK,SHOT_FLOOR_BAD,ACCEPT_MIN,PLACEMENT_MAX,WRONG_SHOT_CAP,FALLOFF_FT,MOBILE_RADIUS_BOOST,PERFECT_RADIUS_FRAC,NON_PERFECT_CAP,SIDELINE_RISK_FT,SIDELINE_RISK_PENALTY,OUT_CAP,NET_CAP,NET_ZONE_FT,
     PRO_BEST_MIN,PRO_BEST_FLOOR,PRO_WRONG_BASE_FRAC,PRO_EXPONENT,PRO_SIDELINE_FT,PRO_SIDELINE_PENALTY,PRO_OUT_SCORE,PRO_NET_SCORE,PRO_LETGO_DEFAULT}};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DK=api;
})(typeof window!=='undefined'?window:globalThis);
