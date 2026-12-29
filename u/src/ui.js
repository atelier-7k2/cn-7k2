/* ============================================================
   KEYSTONE UNIVERSEL — interface
   Un seul fichier, hors-ligne, données dans le navigateur (localStorage).
============================================================ */
(function(){
"use strict";
const K=KS, pm=K.pm, fm=K.fm, F=K.FOODS;
const KEY='keystone_u_v1', VERSION='2.24';
/* ---------- réglages de mise sur le marché (vides = app ouverte à tous) ----------
   payUrl      : lien de paiement (ex. lien Stripe). Vide = aucun accès payant.
   price       : libellé du prix affiché, ex. « 9 € par mois ».
   trialDays   : jours d'essai gratuit avant l'écran de paiement.
   codes       : empreintes SHA-256 des codes d'accès valides (jamais les codes en clair).
   feedbackUrl : lien du formulaire d'avis (Tally, Google Forms…). Vide = bouton masqué. */
const CFG={payUrl:'',price:'',trialDays:7,codes:[],feedbackUrl:'',coachUrl:'https://keystone-coach.keystone-app.workers.dev'};
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=x=>Math.round(x).toLocaleString('fr-FR').replace('-','−');
const FR_MON=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];

/* ---------- temps : la journée court de 05:00 à 05:00 ---------- */
const DAY_CUT=300;
const dayMin=m=>m<DAY_CUT?m+1440:m;
const logicalDate=()=>{ const d=new Date(); if(d.getHours()*60+d.getMinutes()<DAY_CUT) d.setDate(d.getDate()-1); return d; };
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>iso(logicalDate());
const dow=()=>logicalDate().getDay();
function nowMin(){ if(S.sim) return dayMin(pm(S.sim)); const d=new Date(); return dayMin(d.getHours()*60+d.getMinutes()); }
function gap(m){ m=Math.max(0,Math.round(m)); const h=Math.floor(m/60), mn=m%60; return h?(h+' h'+(mn?' '+String(mn).padStart(2,'0'):'')):(mn+' min'); }

/* ---------- état ---------- */
const newDay=p=>({date:today(),ctx:{wake:p?p.wake:'07:30',bed:p?p.bed:'23:30',faim:'n',sport:null,soiree:false,off:null},T:{},E:{},swap:{}});
const DEF=()=>({v:1,first:null,unlocked:false,start:{},gear:{},profile:null,ob:{step:0,d:obDefaults(),stop:false},day:newDay(null),batch:{days:5,start:1,sessions:0,checked:{}},log:{},sim:null,tab:'now',interest:{},mealDay:null});
function obDefaults(){ return {name:'',sex:'h',age:'',height:'',weight:'',goal:'',ref:'',pace:'cible',activity:'assis',
  sport:{type:'',dur:60,int:'mod',n:0},wake:'07:30',bed:'23:30',lunch:'',dinner:'',fixedMeals:false,recalOn:false,recalWake:'',recalEvery:1,wind:60,freezer:'full',caffeine:true,
  coverage:'both',breakfast:'ks',system:'focus',diet:'omni',allergies:[],dislikes:[],budget:'std',starchL:'quinoa',starchD:'sweetpotato',pdFat:'avocat',batchDays:5,batchDay:0,batchSame:0}; }
let S=load();
function load(){
  let s;
  try{ s=Object.assign(DEF(),JSON.parse(localStorage.getItem(KEY)||'{}')); }catch(e){ s=DEF(); }
  s.ob=Object.assign({step:0,d:obDefaults(),stop:false},s.ob||{}); s.ob.d=Object.assign(obDefaults(),s.ob.d||{});
  /* migration : le féculent du soir ne peut plus être celui du midi (ni le quinoa) */
  [s.profile,s.ob.d].forEach((q,i)=>{ if(q&&q.starchD&&(K.STARCH_D.indexOf(q.starchD)<0||q.starchD===(q.starchL||'quinoa'))){ q.starchD='sweetpotato'; if(i===0) s.notice='Ton féculent du soir est passé à la patate douce : l\'app ne propose plus deux fois le même féculent dans la journée. Tu peux en choisir un autre dans Profil, Aliments.'; } });
  rollover(s); return s;
}
/* ---------- recalage du rythme : des paliers de 15 min vers les heures choisies, calés sur les heures réelles ----------
   Le matin, l'utilisateur confirme son coucher et son lever réels ; le palier suivant part de là :
   tenu → on avance ; en retard → on repart de l'heure réelle ; en avance → un palier de plus au maximum ;
   gros écart isolé (plus de 1 h 30) → on garde le palier un jour, on ne suit que s'il se répète ; rien de confirmé → on n'avance pas.
   Tant que la nuit prévue est plus courte que la durée cible (8 h, 7 h 30 dès 65 ans), le coucher avance plus vite que le lever, de 45 min au plus par soir. */
const RECAL_HOLD=3;   // « pas encore prêt » : on reste 3 jours au palier
function recalEvery(r){ return +r.every===3?3:1; }   // function et non const : appelée dès load()
function sdiff(to,from){ return ((pm(to)-pm(from)+720)%1440+1440)%1440-720; }   // écart signé en minutes, au plus court
function recalMove(from,goal,m){ const d=sdiff(goal,from); return fm(pm(from)+Math.sign(d)*Math.min(m,Math.abs(d))); }
function recalLeft(p){ const r=p&&p.recal; if(!r) return 0; return Math.ceil(Math.max(Math.abs(sdiff(r.wake,r.nw||p.wake)),Math.abs(sdiff(r.bed,p.bed)))/(+r.step||15)); }
function recalDue(p){ const r=p.recal; return Math.max(0,recalEvery(r)-Math.round((new Date(today())-new Date(r.since))/86400000)); }
function recalNext(p){ const r=p.recal, st=recalDue(p)<=1?(+r.step||15):0; return {wake:r.nw||recalMove(p.wake,r.wake,st),bed:recalMove(p.bed,r.bed,st)}; }
function recalMeals(p){ if(!p.fixedMeals){ p.lunch=K.lunchAuto(p.wake,p.bed,p.breakfast==='none'); p.dinner=K.dinnerAuto(p.bed); } }
/* recalcule le palier du jour depuis les heures réelles ; repart toujours de r.plan, donc rejouable à chaque correction */
function recalFit(s){
  const p=s.profile, r=p&&p.recal; if(!r||!s.day||s.day.date!==today()) return;
  if(s.day.ctx.wakeTom&&!s.day.ctx.tomR) delete s.day.ctx.wakeTom;   // lever choisi avant le recalage : le palier le remplace ; choisi pendant (tomR), il prime
  const CATCH=45;   // avance maximale du coucher en un soir, pour retrouver la durée cible
  const TOL=10, ODD=90;   // tolérance et écart exceptionnel, en minutes ; ici et non au-dessus : la fonction tourne dès load(), avant les constantes du fichier
  if(!r.plan||r.plan.on!==s.day.date) r.plan={on:s.day.date,wake:p.wake,bed:p.bed,prev:p.bed,since:r.since};
  if(!r.dw){ r.dw=Math.sign(sdiff(r.wake,p.wake))||-1; r.db=Math.sign(sdiff(r.bed,p.bed))||-1; }
  const q=r.plan, c=s.day.ctx, st=+r.step||15; let bed=q.bed;
  r.since=q.since; delete r.nw; delete r.fit; delete r.catch; let from=q.prev;
  if(s.day.rhOk){
    const realB=c.bedPrev||q.prev, due=recalDue(p)<=1, back=q.since>q.on||recalEvery(r)===3?0:st;
    const lag=(real,plan,goal,dir)=>(sdiff(goal,real)-sdiff(goal,plan))*dir;   // plus grand que 0 : en retard sur le palier
    const lw=lag(c.wake,q.wake,r.wake,r.dw), lb=lag(realB,q.prev,r.bed,r.db), ls=lag(realB,q.pb||q.prev,r.bed,r.db);   // ls : face au palier ordinaire de 15 min, pour ne pas compter comme un échec un rattrapage à moitié tenu
    const night=((pm(c.wake)-pm(realB))%1440+1440)%1440;
    const kind=(l,again)=>l>ODD&&!again?'odd':(l>TOL?'late':(l<-TOL&&night>=420?'early':'ok'));
    const w=kind(lw,q.ow), b=lb<-TOL?kind(lb,q.ob):(ls>TOL?kind(ls,q.ob):'ok'), miss=k=>k==='late'||k==='odd', r5=t=>fm(Math.round(pm(t)/5)*5);
    r.nw=w==='late'?r5(recalMove(c.wake,r.wake,back)):(w==='odd'||miss(b)?q.wake:recalMove(q.wake,r.wake,(due?st:0)+(w==='early'?Math.min(st,-lw):0)));
    bed=b==='late'?r5(recalMove(realB,r.bed,back)):(b==='odd'||miss(w)?q.prev:recalMove(q.bed,r.bed,b==='early'?Math.min(st,-lb):0));
    if((w==='late'||b==='late')&&q.since<q.on) r.since=q.on;
    r.fit={w,b,rw:c.wake,rb:realB}; if(b!=='odd') from=realB;
  }
  const mod=m=>(m%1440+1440)%1440, need=mod(pm(r.wake)-pm(r.bed)), nw=recalNext(p).wake, floor=fm(Math.round(mod(pm(from)-CATCH)/5)*5);
  let want=fm(mod(pm(nw)-need)); if(sdiff(floor,want)>0) want=floor;
  if(mod(pm(nw)-pm(bed))<need&&sdiff(bed,want)>0){ r.catch=1; bed=want; }
  r.fast=sdiff(from,bed)>15?1:0; r.base=r.fast?fm(mod(Math.round((pm(from)-15)/5)*5)):bed;   // base : le palier ordinaire, celui qui juge la nuit suivante
  if(p.bed!==bed){ if(c.bed===p.bed) c.bed=bed; p.bed=bed; recalMeals(p); }
}
/* au changement de jour : on applique le palier décidé la veille, seulement si les heures de la veille ont été confirmées */
function recalAdvance(s){
  const p=s.profile, r=p&&p.recal; if(!r) return;
  const y=logicalDate(); y.setDate(y.getDate()-1);
  const ok=!!(s.day&&s.day.rhOk&&s.day.date===iso(y)), f=ok&&r.fit, q=r.plan, held=k=>k==='ok'||k==='early';
  if(f&&held(f.w)&&held(f.b)&&q.wake===r.wake&&q.prev===r.bed&&p.bed===r.bed){ p.wake=r.wake; p.recal=null; recalMeals(p); s.notice='Recalage terminé : tu tiens tes heures cibles, réveil '+p.wake+' et coucher '+p.bed+'. Garde-les aussi le week-end, c\'est la régularité qui paie.'; return; }
  const adv=ok&&recalDue(p)<=0, st=+r.step||15, prev=p.bed, pb=r.base||p.bed;
  if(ok) p.wake=r.nw||recalMove(p.wake,r.wake,adv?st:0);
  if(adv){ if(!r.catch) p.bed=recalMove(p.bed,r.bed,st); r.since=today(); }
  r.plan={on:today(),wake:p.wake,bed:p.bed,prev,pb,since:r.since,ow:!!f&&f.w==='odd',ob:!!f&&f.b==='odd',miss:!ok};
  delete r.nw; delete r.fit; delete r.base; delete r.catch; delete r.fast; recalMeals(p);
}
function rollover(s){
  if(s.profile&&s.since===today()&&s.sinceT==null){ const t=new Date(); s.sinceT=dayMin(t.getHours()*60+t.getMinutes()); }   // inscrit aujourd'hui avant la v2.06 : heure d'inscription inconnue, on prend celle-ci
  if(s.profile&&!s.profile.fixedMeals&&s.profile.wake&&s.profile.bed) s.profile.lunch=K.lunchAuto(s.profile.wake,s.profile.bed,s.profile.breakfast==='none'), s.profile.dinner=K.dinnerAuto(s.profile.bed);   // profils déjà enregistrés : déjeuner et dîner recalés sur la règle en vigueur
  /* nouvelle rotation (v2.04) : un batch déjà lancé ne bouge pas, elle entre en vigueur au premier jour du batch suivant ; tout de suite si l'inscription date d'aujourd'hui et que rien n'est cuisiné */
  if(s.profile&&s.profile.lrot!==2){
    if(!s.lrotFrom){ const x=logicalDate(), st=s.batch&&s.batch.start!=null?s.batch.start:1; let n=0; do{ x.setDate(x.getDate()+1); n++; }while(x.getDay()!==st&&n<8); s.lrotFrom=iso(x); }
    if(today()>=s.lrotFrom||(s.since===today()&&!(s.start&&(s.start.cook||s.start.shop)))){ s.profile.lrot=2; delete s.lrotFrom; }
  }
  if(s.batch&&s.batch.mv&&!s.batch.mv.list){ const m=s.batch.mv; s.batch.mv={list:[{start:m.cur.start,days:m.cur.days,wk:m.cur.wk,same:0,fix:1},{start:m.start,wk:m.wk,same:0}],then:m.then,once:m.once,moved:m.start,undo:{start:m.was}}; }   // format de la v2.16
  if(s.batch&&s.batch.mv&&today()>=s.batch.mv.then) delete s.batch.mv;   // batch déplacé terminé : retour au rythme habituel
  if(!s.day||s.day.date!==today()){
    recalAdvance(s);
    if(s.day&&s.profile){ const n=['pd','dej','din'].filter(k=>s.day.T&&s.day.T[k]!=null).length; if(n||s.log[s.day.date]) s.log[s.day.date]=Object.assign({},s.log[s.day.date],{meals:s.since===s.day.date&&n<3?null:n,off:s.day.ctx&&s.day.ctx.off?1:0,offSur:s.day.ctx&&s.day.ctx.off&&s.day.offSur!=null?s.day.offSur:null,slept:s.day.rhOk&&s.day.slept?s.day.slept:null,dur:(()=>{ const o={}; ['pd','dej','din'].forEach(k=>{ const t=s.day.T&&s.day.T[k], e=s.day.E&&s.day.E[k]; if(t!=null&&e!=null&&e-t>=5&&e-t<=150) o[k]=e-t; }); return Object.keys(o).length?o:null; })(),sw:Object.keys(s.day.swap||{}).filter(k=>s.day.swap[k]).length}); }
    if(s.next&&s.nextFrom&&s.profile&&today()>=s.nextFrom){ Object.assign(s.profile,s.next); s.next=null; s.nextFrom=null; s.batch.checked={}; }   // nouveau batch : les choix du configurateur entrent en vigueur
    const prevDay=s.day&&s.day.date, prevBed=s.day&&s.day.ctx&&s.day.ctx.bed, prevTom=s.day&&s.day.ctx&&s.day.ctx.wakeTom; s.day=newDay(s.profile); if(prevBed&&s.profile) s.day.ctx.bedPrev=prevBed;   // le coucher prévu hier soir devient le « couché hier » proposé ce matin
    s.sim=null; s.mealDay=null;
    const y=logicalDate(); y.setDate(y.getDate()-1); const follows=iso(y)===prevDay;   // les heures de la veille ne valent que si l'app a servi hier
    if(s.nextWake&&s.profile&&follows&&s.nextWake.on===prevDay) s.day.ctx.wake=s.nextWake.wake;   // le lever conseillé la veille devient l'heure proposée ce matin
    if(prevTom&&s.profile&&follows) s.day.ctx.wake=prevTom;   // un lever choisi la veille passe avant
    delete s.nextWake;
  }
  recalFit(s);
}
function save(){ recalFit(S); try{ localStorage.setItem(KEY,JSON.stringify(S)); }catch(e){} }

/* ---------- affichage d'un aliment ---------- */
function qty(it){
  const f=F[it.food], g=it.g;
  if(it.food==='egg') return (g/55)+' œuf'+(g>55?'s':'');
  if(it.food==='avocado') return g===70?'½ avocat':g+' g';
  if(it.food==='banana') return g===60?'½ banane':(g===120?'1 banane':g+' g');
  if(it.food==='apple') return g===75?'½ pomme':(g===150?'1 pomme':g+' g');
  if(it.food==='almonds'&&g<=12) return Math.round(g/1.2)+' amandes <small>'+g+' g</small>';
  if(it.food==='oil') return ({5:'1 c.c.',10:'1 c.s.',15:'1 c.s. + 1 c.c.',20:'2 c.s.',25:'2 c.s. + 1 c.c.',30:'3 c.s.'}[g]||g+' g')+' <small>'+g+' g</small>';
  if(it.food==='olives') return '6 olives';
  if(it.food==='flax'||it.food==='tahini') return '1 c.s. <small>'+g+' g</small>';
  if(f.ml) return g+' ml';
  if(f.b==='sec') return g+' g sec <small>≈ '+Math.round(g*f.y/5)*5+' g cuit</small>';
  if(f.b==='cru'&&(it.role==='starch'||it.role==='veg')) return f.y===1?g+' g <small>pesés crus</small>':Math.round(g*f.y/10)*10+' g cuit <small>'+g+' g cru</small>';
  if(f.b==='cru') return g+' g <small>poids cru</small>';
  return g+' g';
}
/* un repas = plusieurs préparations : on les sépare (ce qui sort de la boîte, ce qui se fait à la minute, le smoothie) */
const SMOOTHIE=['pmilk','whey','pea','banana','berries','flax'];
function mealGroups(key,m){
  const it=m.items, by=f=>it.filter(f);
  if(key==='pd'){
    if(m.kind==='oeufs') return [['Dans l\'assiette',by(i=>SMOOTHIE.indexOf(i.food)<0)],['Smoothie',by(i=>SMOOTHIE.indexOf(i.food)>=0)]];
    if(m.kind==='muffins') return [['Muffins du batch, réchauffés 1 min',by(i=>i.food==='egg'||i.food==='mveg')],['À côté',by(i=>i.food!=='egg'&&i.food!=='mveg')]];
    if(m.kind==='bol') return [['Le bocal, préparé la veille',by(i=>['skyr','oats','berries','flax'].indexOf(i.food)>=0)],['Le matin, par-dessus',by(i=>['skyr','oats','berries','flax'].indexOf(i.food)<0)]];
    if(m.kind==='nordique') return [['Tartines et assiette',by(i=>SMOOTHIE.indexOf(i.food)<0)],['Petit smoothie',by(i=>SMOOTHIE.indexOf(i.food)>=0)]];
    return [['Dans le bol',by(i=>i.food!=='avocado')],['À côté',by(i=>i.food==='avocado')]];
  }
  if(key==='dej') return [['Boîte du batch',by(i=>i.role==='legume'||i.role==='starch')],['À la minute',by(i=>i.role==='prot')],['Crudités et vinaigrette',by(i=>i.role==='veg'||i.role==='fix'||i.role==='fat')]];
  if(key==='din') return [['Boîte du batch',by(i=>i.role==='starch'||i.role==='veg')],['À la minute',by(i=>i.role==='prot')],['Sauce et assaisonnement',by(i=>i.role==='sauce'||i.role==='fat'||i.role==='fix')]];
  return [['',it]];
}
/* taste : la sauce et l'huile sont détaillées dans « Le goût » (tasteHTML), on ne les répète pas ici */
function groupedHTML(key,m,taste){
  const G=mealGroups(key,m).map(g=>taste?[g[0].replace('Crudités et vinaigrette','Crudités'),g[1].filter(i=>i.role!=='sauce'&&i.food!=='oil')]:g).filter(g=>g[1].length);
  if(G.length<2) return itemsHTML(m.items,m.boost);
  return G.map(g=>'<div class="over" style="margin:14px 0 2px">'+g[0]+'</div>'+itemsHTML(g[1],m.boost)).join('');
}
const fname=id=>(id==='oats'&&S.profile&&K.has(S.profile,'gluten'))?'Flocons d\'avoine certifiés sans gluten':F[id].n;
function itemsHTML(items,boost){
  return '<div class="items">'+items.map(it=>'<div class="it'+(boost&&it.role==='starch'&&boost.g?' bst':'')+'"><span>'+(K.PROT[it.food]&&it.role==='prot'?K.PROT[it.food].em+' ':'')+esc(fname(it.food))+(it.role==='sauce'?' (sauce)':'')+'</span><b>'+qty(it)+'</b></div>').join('')+'</div>';
}
function macroHTML(m,t){
  return '<div class="macro"><span><b>'+nf(m.kcal)+'</b> kcal'+(t?' / '+nf(t.kcal):'')+'</span><span>P <b>'+nf(m.p)+'</b> g</span><span>G <b>'+nf(m.g)+'</b> g</span><span>L <b>'+nf(m.l)+'</b> g</span><span>Fibres <b>'+nf(m.f)+'</b> g</span></div>';
}

/* ---------- calcul de la journée ---------- */
/* durée habituelle de chaque repas, apprise des pointages début / fin (médiane des 14 derniers jours, dès 2 repas mesurés) */
function mealDur(k){ const v=[]; lastDays(14).forEach(d=>{ const l=S.log[d]; if(l&&l.dur&&l.dur[k]) v.push(l.dur[k]); });
  const t=S.day.T&&S.day.T[k], e=S.day.E&&S.day.E[k]; if(t!=null&&e!=null&&e-t>=5&&e-t<=150) v.push(e-t);
  if(v.length<2) return null; v.sort((a,b)=>a-b); const m=v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2; return Math.max(15,Math.min(90,Math.round(m/5)*5)); }
function ctxOf(){ const c=S.day.ctx, dur={}; ['pd','dej','din'].forEach(k=>{ const m=mealDur(k); if(m) dur[k]=m; }); return Object.assign({},c,{dur}); }
function compute(){
  const p=S.profile, d=dow(), now=nowMin(), ctx=ctxOf();
  const ov={}; if(S.day.swap.dej) ov.lunchProt=S.day.swap.dej; if(S.day.swap.din) ov.dinProt=S.day.swap.din;
  const base=K.basePlan(p,d,Object.keys(ov).length?ov:null);
  const sc=K.schedule(p,ctx,S.day.T,S.day.E,now);
  const b=ctx.sport?K.booster(p,base.T,ctx.sport,fm(sc.dej),S.day.T.dej!=null&&!S.day.lb):null;
  let off=null;
  if(ctx.off){ const planned=(ctx.off.meal==='dej'?base.dej:base.din).target.kcal; off=K.offPlan(planned,ctx.off.size,ctx.off.kcal); off.meal=ctx.off.meal; }
  S.day.offSur=off?off.sur:null; S.day.offSize=off?ctx.off.size:null;      // gardé pour le bilan de la semaine
  const boosted=!!(b&&b.extra>0);
  /* dîner déjà commencé : on garde la version décidée à l'heure où il a commencé, les quantités ne changent pas en cours de repas */
  const tdin=S.day.T.din, dec=K.dinnerDecision(sc,ctx,tdin!=null?tdin:now,off&&off.meal==='dej'?off:null,boosted);
  const dm=tdin!=null&&dec.mode==='skip'?'minimal':dec.mode, mode=tdin!=null?'done':dec.mode;
  let dej=base.dej, din=base.din;
  if(boosted){ dej=K.applyBoost(dej,b.add.dej,b.prot==='dej',K.mainStarch(p,'dej')); din=K.applyBoost(din,b.add.din,b.prot==='din',K.mainStarch(p,'din')); }
  /* ce qui se mange autour de la séance : compté dans le total du jour */
  const around=[];
  if(boosted){ if(b.pre) around.push({food:'banana',g:b.pre,role:'fix'}); if(b.snack) K.SNACK_SPORT(p).forEach(i=>around.push(i)); if(b.recov) around.push({food:K.has(p,'milk')?'soyyog':'skyr',g:150,role:'prot'}); }
  if(ctx.faim==='forte'&&dej.type==='ks'&&!(dej.boost&&dej.boost.protG)) dej=K.applyBoost(dej,0,true);
  let dinShown=din;
  if(dm==='light') dinShown=K.lighten(base.din,'light'); else if(dm==='minimal') dinShown=K.lighten(base.din,'minimal');
  const kcal=base.T.kcal+(boosted?b.extra:0);
  return {p,d,now,ctx,base,sc,b,boosted,off,mode,dm,dmWhy:dec.why,dej,din,dinShown,kcal,around,col:base.col};
}

/* ============================================================
   ACCUEIL (questionnaire)
============================================================ */
const OB_STEPS=['intro','adult','safety','body','goal','activity','rhythm','formula','system','food','batch','result'];
function recalTarget(d){ const need=(+d.age>=65?450:480), w=d.recalWake||(pm(d.wake)>450?'07:30':d.wake); return {wake:w,bed:fm(pm(w)-need),need}; }
/* pourquoi un recalage est conseillé à cette personne ; vide si son rythme est déjà bien calé */
function recalWhy(d){ let sl=pm(d.wake)+1440-K.bedAbs(d.bed); while(sl>1440) sl-=1440; const r=K.sleepRange(+d.age||30); return sl<r[0]*60?'Tu dors moins de '+r[0]+' h : c\'est le premier frein à la concentration.':(K.bedAbs(d.bed)>1470?'Ton coucher est après minuit et demi : te recaler te rend des matinées, souvent le créneau le plus calme pour le travail profond.':(sl>r[1]*60?'Tu passes plus de '+r[1]+' h au lit : un rythme resserré donne souvent un sommeil plus continu.':''));
}
/* écarts réels du déjeuner conseillé, calculés sur les heures affichées juste au-dessus */
function shortDay(d){ return d.breakfast!=='none'&&K.bedAbs(d.bed)-pm(d.wake)<K.LATE; }
function lunchWhy(d,l,pd,din){
  const a=((pm(l)-pm(pd))%1440+1440)%1440, b=((pm(din)-pm(l))%1440+1440)%1440;
  return (shortDay(d)?'Ton premier repas, ':d.breakfast==='none'?'':gap(a)+' après le petit-déjeuner, ')+gap(b)+' avant le dîner'+(b>=390?' : si une vraie faim arrive entre les deux, prends un snack.':'.');
}
function draftProfile(){
  const d=S.ob.d, p=JSON.parse(JSON.stringify(d));
  p.age=+d.age; p.height=+d.height; p.weight=+d.weight; p.name=(d.name||'').trim().slice(0,24);
  p.ref=p.goal==='maintien'?p.weight:(+d.ref||K.suggestRef(p));
  delete p.recalOn; delete p.recalTouched; delete p.recalWake; delete p.recalStep; delete p.recalEvery;
  if(d.recalOn){ const t=recalTarget(d), old=S.profile&&S.profile.recal; const ev=+d.recalEvery===3?3:1; p.recal={wake:t.wake,bed:t.bed,step:15,every:ev,since:old&&old.wake===t.wake&&old.bed===t.bed&&recalEvery(old)===ev?old.since:iso(new Date(logicalDate().getTime()-(ev-1)*86400000))}; if(old&&old.wake===t.wake&&old.bed===t.bed&&recalEvery(old)===ev&&p.wake===S.profile.wake&&p.bed===S.profile.bed) p.recal=JSON.parse(JSON.stringify(old)); else if(!recalLeft(p)) p.recal=null; } else p.recal=null;
  if(!p.fixedMeals){ p.lunch=K.lunchAuto(p.wake,p.bed,p.breakfast==='none'); p.dinner=K.dinnerAuto(p.bed); }
  if(!p.lunch) p.lunch=K.lunchAuto(p.wake,p.bed,p.breakfast==='none');
  if(!p.dinner) p.dinner=K.dinnerAuto(p.bed);
  if(!p.sport||!p.sport.type) p.sport=null;
  p.kcalAdj=(S.profile&&S.profile.kcalAdj)||0;
  if(!S.profile) p.lrot=2; else if(S.profile.lrot) p.lrot=S.profile.lrot; else delete p.lrot;   // rotation des midis et des sauces : voir rollover
  return p;
}
function goalOK(d){
  if(d.goal==='maintien') return true;
  const p=draftProfile(), ref=p.ref;
  if(K.bmi(ref,p.height)<18.5) return false;
  if(d.goal==='perte'&&ref>=p.weight) return false;
  if(d.goal==='prise'&&ref<=p.weight) return false;
  return true;
}
function bodyHint(d){
  if(bodyOK(d)) return '';
  if(d.age!==''&&+d.age>0&&+d.age<18) return 'Keystone est réservé aux adultes : 18 ans minimum.';
  const out=(v,a,b)=>v!=null&&v!==''&&!(+v>=a&&+v<=b);
  if(out(d.height,140,215)) return 'Taille : en centimètres, entre 140 et 215. Exemple : 1 m 76 s\'écrit 176.';
  if(out(d.weight,40,220)) return 'Poids : en kilos, entre 40 et 220.';
  if(out(d.age,18,85)) return 'Âge : en années, entre 18 et 85.';
  return 'Âge en années, taille en centimètres (1 m 76 s\'écrit 176), poids en kilos.';
}
/* saisie du corps : virgule ou point acceptés, unité tapée ignorée, taille en mètres (1,76 · 1.76 · 1m76) convertie en cm */
const NUMK={age:1,height:1,weight:1,ref:1};
function numIn(k,v){
  let t=String(v==null?'':v).trim().toLowerCase().replace(',','.');
  if(k==='height'){ const m=t.match(/^([12])\s*(?:m|\.|\s)\s*(\d{1,2})\s*(?:m|cm)?$/); if(m) return String(+m[1]*100+(+m[2].padEnd(2,'0'))); }
  t=t.replace(/[^0-9.]/g,''); const x=parseFloat(t);
  return isNaN(x)?'':String(k==='age'?Math.floor(x):k==='height'?Math.round(x):x);
}
function unit(html,u){ return '<span class="unit">'+html+'<i aria-hidden="true">'+u+'</i></span>'; }
function numInp(key,val,u,name){ return unit(inp(key,'text',String(val==null?'':val).replace('.',','),'inputmode="'+(key==='age'?'numeric':'decimal')+'" autocomplete="off" maxlength="8" aria-label="'+name+'"'),u); }
function bodyOK(d){ return +d.age>=18&&+d.age<=85&&+d.height>=140&&+d.height<=215&&+d.weight>=40&&+d.weight<=220; }
function seg(key,opts,val,act){ return '<div class="seg">'+opts.map(o=>'<button data-a="'+(act||'ob')+'|'+key+'|'+o[0]+'" class="'+(String(val)===String(o[0])?'on':'')+'">'+o[1]+'</button>').join('')+'</div>'; }
function opt(key,v,title,desc,val,tag){ return '<button class="opt'+(val===v?' on':'')+'" data-a="ob|'+key+'|'+v+'">'+(tag?'<span class="tag">'+tag+'</span>':'')+'<b>'+title+'</b><span>'+desc+'</span></button>'; }
function inp(key,type,val,extra){ return '<input type="'+type+'" data-d="'+key+'" value="'+esc(val)+'" '+(extra||'')+'>'; }

/* les jours du batch choisi à l'inscription, dans l'ordre */
const obStart=d=>((+d.batchDay||0)+(+d.batchSame?0:1))%7;
const obDays=()=>{ const d=S.ob.d, n=Math.max(2,Math.min(7,+d.batchDays||5)), st=obStart(d); return Array.from({length:n},(_,i)=>(st+i)%7); };
/* même protéine midi et soir : n'arrive que sur les profils très contraints, on le dit et on propose une sortie */
function protDup(p,days){
  if(p.coverage!=='both') return '';
  let W; try{ W=K.week(p); }catch(e){ return ''; }
  const N=days.length, dbl=w=>days.map(d=>w[d]).filter(s=>!s.free&&s.lunchProt&&s.lunchProt===s.dinProt), dup=dbl(W); if(!dup.length) return '';
  const nm=id=>K.FOODS[id].n.split(' (')[0].toLowerCase(), names=[...new Set(dup.map(s=>nm(s.lunchProt)))].join(', ');
  const cnt=q=>{ try{ return dbl(K.week(q)).length; }catch(e){ return 99; } };
  const better=ch=>cnt(Object.assign({},p,ch))<dup.length;   // on ne propose que ce qui réduit vraiment les doublons
  const outs=[]; if((p.dislikes||[]).length&&better({dislikes:[]})) outs.push('réactive une protéine que tu as retirée');
  if(p.budget==='eco'&&better({budget:'std'})) outs.push('passe en budget Standard, qui ouvre plus de protéines');
  if(p.system==='focus'&&better({system:'equi'})) outs.push('choisis le système Équilibre, qui élargit la rotation');
  else if(p.system!=='vari'&&better({system:'vari'})) outs.push('choisis le système Variété, qui élargit la rotation');
  return '<div class="banner warn"><span></span><div><b>La même protéine revient midi et soir '+dup.length+' jour'+(dup.length>1?'s':'')+' sur '+N+' de ton batch</b> ('+names+'). Tes choix laissent trop peu de protéines pour l\'éviter. '+(outs.length?'Pour varier : '+outs.join(', ou ')+'.':'C\'est la limite de ton régime et de tes allergies : le plan reste complet, varie les sauces et les légumes pour ne pas te lasser.')+'</div></div>';
}
function protRank(p){
  const nm=id=>K.FOODS[id].n.split(' (')[0], L=p.coverage!=='soir'?K.allowed(p,'lunch'):[], D=p.coverage!=='midi'?K.allowed(p,'dinner'):[];
  const W=K.week(p), rot=[]; [0,1,2,3,4,5,6].forEach(d=>{ const x=W[d]&&W[d].dinProt; if(x&&rot.indexOf(x)<0&&D.indexOf(x)>=0) rot.push(x); });
  const li=(list,recs)=>list.map((id,i)=>'<p style="margin:0 0 6px'+(recs.indexOf(id)>=0?'':';color:var(--muted)')+'"><b>'+(i+1)+'. '+nm(id)+(recs.indexOf(id)>=0?' · conseillé':'')+'</b> · '+K.PROT_NOTE[id]+'</p>').join('');
  const Lrec=W.map(s=>s&&s.lunchProt).filter((x,i,a)=>x&&a.indexOf(x)===i);
  return '<div class="sm" style="margin-top:12px">'+
    (L.length?'<p style="margin:0 0 4px"><b>Conseillé le midi</b> : '+Lrec.map(nm).join(', ').toLowerCase()+'.</p>':'')+
    (D.length?'<p style="margin:0 0 4px"><b>Conseillé le soir</b> : une rotation, '+rot.map(nm).join(', ').toLowerCase()+'.</p>':'')+
    '<details style="margin-top:6px"><summary style="cursor:pointer">Voir le classement complet et les raisons</summary><div style="margin-top:10px">'+
    (L.length?'<div class="over" style="margin-bottom:8px">Midi</div>'+li(L,Lrec):'')+(D.length?'<div class="over" style="margin:12px 0 8px">Soir</div>'+li(D,rot):'')+
    '<p class="muted" style="margin:8px 0 0">Classés du plus au moins adapté à une énergie stable, selon ton régime, tes allergies et ton système. Retire celles que tu ne veux pas : l\'app prend la suivante.</p></div></details></div>';
}
const STARCH_NOTE_L={quinoa:'Le choix de référence. Protéines complètes, fibres, magnésium, sans gluten, énergie régulière.',
  bulgur:'Plus de fibres que le quinoa, énergie régulière. Moins de magnésium. Contient du gluten.',
  wwpasta:'Autant de protéines, énergie régulière si elles restent al dente. Contient du gluten.',
  brownrice:'Sans gluten, facile à trouver. Environ moitié moins de protéines et de fibres. Cuit, il ne se garde qu\'un jour au frigo : le reste du batch va au congélateur.',
  basmati:'Le plus digeste, sans gluten. Peu de fibres et de protéines : énergie moins durable. Cuit, il ne se garde qu\'un jour au frigo. En dépannage.'};
const STARCH_NOTE_D={sweetpotato:'Le choix de référence. Fibres, potassium, bêta-carotène, digeste le soir.',
  potato:'Potassium, rassasiante, économique. Pas de bêta-carotène, énergie un peu moins régulière.',
  basmati:'Très digeste. Peu de fibres et de micronutriments. Cuit, il ne se garde qu\'un jour au frigo. En dépannage.'};
function starchNotes(list,notes,sel){
  return '<div class="sm" style="margin-top:10px">'+list.map((s,i)=>'<p style="margin:0 0 6px'+(s===sel?'':';color:var(--muted)')+'"><b>'+(i+1)+'. '+K.FOODS[s].n+(i===0?' · conseillé':'')+'</b> · '+notes[s]+'</p>').join('')+
    '<p class="muted" style="margin:8px 0 0">Classés du plus au moins adapté à une énergie stable. Les quantités sont recalculées pour apporter la même énergie.</p></div>';
}
function renderOB(){
  const st=OB_STEPS[S.ob.step], d=S.ob.d, edit=!!S.profile;
  let h='', next='Continuer', canNext=true, showNav=true;
  if(S.ob.stop==='minor'){
    h='<h2>Keystone est réservé aux adultes</h2><p class="lead">Les portions sont calculées avec des repères d\'adulte. Un corps en croissance a d\'autres besoins : lui appliquer un plan pensé pour un adulte, peser ses repas ou viser un poids peut faire plus de mal que de bien.</p>'+
      '<div class="banner stop"><span></span><div><b>Avant 18 ans, pas de plan calculé par une application.</b><br>Si l\'alimentation ou le poids te préoccupent, parles-en à tes parents et à ton médecin ou à un diététicien : ce sont eux qui peuvent t\'accompagner.</div></div>'+
      '<button class="btn block" data-a="obstop|0">Revenir en arrière</button>';
    showNav=false;
  } else if(S.ob.stop){
    h='<h2>Keystone n\'est pas fait pour cette situation</h2><p class="lead">Ce n\'est pas un refus de principe : dans ces situations, un plan alimentaire doit être construit et suivi par un professionnel de santé. Une application qui calcule des portions à partir de ton poids ne peut pas le remplacer.</p>'+
      '<div class="banner stop"><span></span><div><b>Parles-en à ton médecin ou à un diététicien.</b><br>Tu peux lui montrer le principe de Keystone : repas préparés à l\'avance, portions fixes, horaires réguliers. Il l\'adaptera à ta situation.</div></div>'+
      '<button class="btn block" data-a="obstop|0">Revenir en arrière</button>';
    showNav=false;
  } else if(st==='intro'){
    h='<div class="intro"><span class="logo">'+ARCH(150,1.1)+'</span><span class="wordmark">Keystone</span><span class="tagline">A nutrition and sleep-timing system<br>for deep work</span></div>'+
      '<div class="princ"><div><i>I</i><p style="margin:0"><b>Zéro décision</b><span>Une seule session de cuisine par semaine, ou tous les 3 à 6 jours selon ton rythme. Le reste du temps, Keystone te dit quoi manger, combien, et à quelle heure. Ton attention reste sur ton travail.</span></p></div>'+
      '<div><i>II</i><p style="margin:0"><b>Calculé pour toi, au gramme</b><span>Les portions sont recalculées selon ton corps, ton objectif et ta séance du jour. Pas un repas moyen pour un utilisateur moyen.</span></p></div>'+
      '<div><i>III</i><p style="margin:0"><b>Énergie stable, nuits protégées</b><span>Glycémie lissée, repas espacés, dîner et caféine calés sur ton coucher. Moins de coups de barre, un sommeil qui récupère.</span></p></div></div>'+
      introData()+'<p class="sm muted center">Trois minutes. Tes données restent sur cet appareil.</p>';
    next='Construire mon système';
  } else if(st==='adult'){
    h='<h2>Ton âge</h2><p class="lead">Keystone est réservé aux adultes : les portions, les protéines et les repères de sommeil sont calculés pour un corps qui a fini sa croissance.</p>'+
      '<button class="btn pri block" data-a="obnext" style="margin-top:6px">J\'ai 18 ans ou plus</button><button class="btn block" data-a="obstop|2" style="margin-top:10px">J\'ai moins de 18 ans</button>';
    showNav=false;
  } else if(st==='safety'){
    h='<h2>Avant de commencer</h2><p class="lead">Keystone calcule des portions pour des adultes en bonne santé. Est-ce qu\'une de ces situations te concerne ?</p><div class="card tight" style="box-shadow:none">'+
      ['Grossesse ou allaitement','Diabète traité (insuline ou médicaments)','Maladie des reins ou du foie','Trouble du comportement alimentaire, actuel ou passé','Autre maladie chronique avec un traitement qui dépend de l\'alimentation'].map(x=>'<div class="it" style="border:none;padding:6px 0"><span>• '+x+'</span></div>').join('')+'</div>'+
      '<button class="btn pri block" data-a="obnext" style="margin-top:6px">Aucune de ces situations</button><button class="btn block" data-a="obstop|1" style="margin-top:10px">Au moins une me concerne</button>';
    showNav=false;
  } else if(st==='body'){
    h='<h2>Toi</h2><p class="lead">Ces quatre chiffres servent à calculer ta dépense d\'énergie. Sans eux, le calcul est faux.</p>'+
      '<div class="field"><label>Prénom <span class="muted" style="font-weight:400">facultatif</span></label>'+inp('name','text',d.name,'maxlength="24" autocomplete="given-name"')+'</div>'+
      '<div class="field"><label>Sexe</label>'+seg('sex',[['h','Homme'],['f','Femme']],d.sex)+'</div>'+
      '<div class="grid3 plain"><div class="field"><label>Âge</label>'+numInp('age',d.age,'ans','Âge, en années')+'</div><div class="field"><label>Taille</label>'+numInp('height',d.height,'cm','Taille, en centimètres')+'</div><div class="field"><label>Poids actuel</label>'+numInp('weight',d.weight,'kg','Poids actuel, en kilos')+'</div></div>'+
      '<span class="hint" id="bodyHint" role="status">'+bodyHint(d)+'</span><span class="hint">Poids actuel : ton poids réel, mesuré le matin. Pas celui que tu vises, on te le demande juste après.</span>';
    canNext=bodyOK(d);
  } else if(st==='goal'){
    const p=draftProfile(), b=K.bmi(p.weight,p.height), tooLean=b<20;
    const rec=b>=25?'perte':'maintien', hm0=p.height/100, zone=Math.round(18.5*hm0*hm0)+' à '+Math.round(25*hm0*hm0)+' kg', tg=k=>rec===k?'Conseillé pour toi':'';
    if(!d.goal) d.goal=rec;
    if(tooLean&&d.goal==='perte') d.goal='maintien';
    const recWhy=rec==='perte'?'Ton poids actuel ('+p.weight+' kg) est au-dessus de la zone de poids santé pour ta taille ('+zone+') : l\'objectif conseillé est <b>Perdre du gras</b>.':(tooLean?'Ton poids actuel est dans le bas de la zone de poids santé pour ta taille ('+zone+') : l\'objectif conseillé est <b>Maintenir</b>.':'Ton poids actuel ('+p.weight+' kg) est dans la zone de poids santé pour ta taille ('+zone+') : l\'objectif conseillé est <b>Maintenir</b>.');
    const sug=K.suggestRef(Object.assign({},p,{goal:d.goal})), ref=d.goal==='maintien'?p.weight:(+d.ref||sug);
    const refB=K.bmi(ref,p.height), hm=p.height/100;
    h='<h2>Ton objectif</h2><p class="lead">Un seul objectif à la fois. Tu pourras en changer.</p><p class="sm" style="margin:-4px 0 14px">'+recWhy+' Le choix reste le tien.</p>'+
      (tooLean?'':opt('goal','perte','Perdre du gras','Tu perds du gras en gardant le muscle. Tu choisis ton rythme juste en dessous.',d.goal,tg('perte')))+
      opt('goal','maintien','Maintenir','Énergie stable, poids stable. Le mode « performance ».',d.goal,tg('maintien'))+
      opt('goal','prise','Prendre du muscle','Léger surplus (+8 %), à coupler avec de la musculation.',d.goal)+
      (tooLean?'<div class="banner"><span></span><div>Ton IMC est de '+b.toFixed(1)+' : la perte de poids n\'est pas proposée.</div></div>':'')+
      (d.goal!=='maintien'?'<div class="field"><label>Ton poids visé <span class="muted" style="font-weight:400">proposé : '+sug+' kg</span></label>'+numInp('ref',d.ref||sug,'kg','Poids visé, en kilos')+
        '<span class="hint">Ce n\'est pas ton poids d\'aujourd\'hui ('+p.weight+' kg, déjà saisi). C\'est ta prochaine étape, et tout le calcul part de lui : tu manges comme la personne que tu vises. '+
        (d.goal==='perte'?'La proposition : le haut de la zone de poids santé pour ta taille ('+Math.round(25*hm*hm)+' kg), ou 12 % sous ton poids actuel si c\'est encore loin. ':'La proposition : 5 % au-dessus de ton poids actuel. ')+
        'Zone de poids santé pour '+(hm.toFixed(2).replace('.',','))+' m : '+Math.round(18.5*hm*hm)+' à '+Math.round(25*hm*hm)+' kg. Tu peux ajuster si tu as un objectif précis.</span></div>':'')+
      (d.goal==='perte'?'<div class="field"><label>Rythme</label>'+['cible','mod','sout'].map(k=>opt('pace',k,K.PACE[k].n,K.PACE[k].d,d.pace,k==='cible'?'Conseillé':'')).join('')+'</div>':'');
    if(d.goal!=='maintien'){
      if(refB<18.5){ canNext=false; h+='<div class="banner stop"><span></span><div>Ce poids visé correspond à un IMC de '+refB.toFixed(1)+', sous le seuil de 18,5. Choisis un poids plus élevé.</div></div>'; }
      else if(d.goal==='perte'&&ref>=p.weight){ canNext=false; h+='<div class="banner warn"><span></span><div>Pour perdre du gras, le poids visé doit être inférieur à ton poids actuel ('+p.weight+' kg).</div></div>'; }
      else if(d.goal==='prise'&&ref<=p.weight){ canNext=false; h+='<div class="banner warn"><span></span><div>Pour une prise de muscle, le poids visé doit être supérieur à ton poids actuel.</div></div>'; }
      else if(d.goal==='perte'&&ref<p.weight*0.8){ h+='<div class="banner warn"><span></span><div>C\'est plus de 20 % sous ton poids actuel. Vise plutôt une étape intermédiaire : tu la déplaceras une fois atteinte.</div></div>'; }
    }
  } else if(st==='activity'){
    const sp=d.sport;
    h='<h2>Ton activité</h2><p class="lead">Le quotidien fixe ta base. Le sport s\'ajoute jour par jour, seulement les jours où tu en fais.</p>'+
      '<div class="field"><label>Tes journées, hors sport</label>'+opt('activity','assis','Assis','Bureau, études, télétravail.',d.activity)+opt('activity','actif','Debout ou en mouvement','Enseignement, vente, soins, beaucoup de marche.',d.activity)+opt('activity','physique','Travail physique','Chantier, manutention, restauration.',d.activity)+'</div>'+
      '<div class="field"><label>Ton sport principal</label><select data-d="sport.type" data-r="1"><option value="">Aucun sport régulier</option>'+Object.keys(K.SPORT_FR).map(k=>'<option value="'+k+'"'+(sp.type===k?' selected':'')+'>'+K.SPORT_FR[k]+'</option>').join('')+'</select></div>'+
      (sp.type?'<div class="field"><label>Séance type : durée</label>'+seg('sport.dur',[[30,'30 min'],[60,'1 h'],[90,'1 h 30'],[120,'2 h']],sp.dur)+'</div>'+
        '<div class="field"><label>Intensité</label>'+seg('sport.int',[['low','Faible'],['mod','Modérée'],['high','Forte']],sp.int)+'<span class="hint">Tu parles en continu : faible. Phrases courtes : modérée. Essoufflé : forte.</span></div>'+
        '<div class="field"><label>Séances par semaine</label>'+seg('sport.n',[[1,'1'],[2,'2'],[3,'3'],[4,'4'],[5,'5+']],sp.n)+'</div>':'');
  } else if(st==='rhythm'){
    const autoDin=K.dinnerAuto(d.bed);
    let sl=pm(d.wake)+1440-K.bedAbs(d.bed); while(sl>1440) sl-=1440;
    const r=K.sleepRange(+d.age||30);
    const autoPd=fm(pm(d.wake)+25), autoLunch=K.lunchAuto(d.wake,d.bed,d.breakfast==='none');
    const rcWhy=recalWhy(d);
    if(!d.recalTouched&&!edit) d.recalOn=!!rcWhy;
    h='<h2>Ton rythme</h2><p class="lead">Deux heures suffisent : ton réveil et ton coucher habituels. Keystone en déduit tes heures de repas.</p>'+
      '<div class="grid2"><div class="field"><label>Réveil</label>'+inp('wake','time',d.wake,'data-r="1"')+'</div><div class="field"><label>Coucher (endormi)</label>'+inp('bed','time',d.bed,'data-r="1"')+'</div></div>'+
      '<div class="banner'+(sl<r[0]*60?' warn':'')+'"><span></span><div>Ça fait <b>'+gap(sl)+'</b> de sommeil. Repère pour ton âge : '+r[0]+' à '+r[1]+' h.'+(sl<r[0]*60?' Tu es en dessous : c\'est le premier levier d\'énergie et de concentration, avant l\'alimentation.':'')+'</div></div>'+
      '<div class="toggle"><div><span style="display:block;margin:0 0 6px;font-size:9.5px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--'+(rcWhy?'primary':'muted')+')">'+(rcWhy?'Conseillé pour toi':'En option')+'</span><b style="font-size:14px">Recaler progressivement mon rythme</b><div class="muted sm">'+(rcWhy?rcWhy+' ':'Ton rythme est déjà bien calé. ')+'Tu choisis un réveil cible, l\'app t\'y amène par paliers de 15 min, repas compris.</div></div><label class="switch"><input type="checkbox" data-d="recalOn" '+(d.recalOn?'checked':'')+'><i></i></label></div>'+
      (d.recalOn?(()=>{ const t=recalTarget(d), st=15, ev=+d.recalEvery===3?3:1, n=Math.ceil(Math.max(Math.abs(sdiff(t.wake,d.wake)),Math.abs(sdiff(t.bed,d.bed)))/st);
        return '<div class="card tight" style="box-shadow:none"><div class="field"><label>Réveil cible</label>'+inp('recalWake','time',t.wake,'data-r="1"')+'</div>'+
        '<div class="field"><label>Cadence, par paliers de 15 min</label>'+seg('recalEvery',[[1,'Chaque jour · conseillé'],[3,'Tous les 3 jours']],ev)+'</div>'+
        '<div class="banner"><span></span><div>'+(n?'Cible : <b>réveil '+t.wake+', coucher '+t.bed+'</b>, soit '+gap(t.need)+' de sommeil. '+n+' palier'+(n>1?'s':'')+' de 15 min, '+(ev===1?'un par jour':'un tous les 3 jours')+' : tu y es au mieux dans <b>'+(n*ev)+' jour'+(n*ev>1?'s':'')+'</b>. Tes heures de repas suivent à chaque palier.':'Tu es déjà à ces heures : rien à recaler.')+'</div></div>'+
        '<p class="sm muted" style="margin:8px 0 0">Il n\'existe pas d\'heure idéale universelle : elle dépend de ton rythme naturel et de tes contraintes. 07:30 est une proposition, choisis la tienne. Ce qui est solidement établi : des heures régulières, 7 à 9 h de sommeil, et un décalage par petits paliers plutôt que d\'un coup. 15 min par jour passent presque inaperçues ; si un palier ne tient pas, l\'app repart de tes heures réelles, confirmées chaque matin.</p></div>'; })():'')+
      '<div class="card tight" style="box-shadow:none"><h3 style="margin:0 0 6px">Tes heures de repas conseillées</h3><table>'+
      '<tr><td>Petit-déjeuner</td><td class="n"><b>'+(shortDay(d)?'sauté':autoPd)+'</b></td></tr><tr><td colspan="2" class="sm muted" style="border:none;padding-top:0">'+(shortDay(d)?'Moins de 12 h 40 entre ton lever et ton coucher : trois repas seraient trop serrés.':'Peu après le réveil : il lance la journée.')+'</td></tr>'+
      '<tr><td>Déjeuner</td><td class="n"><b>'+(d.fixedMeals&&d.lunch?d.lunch:autoLunch)+'</b></td></tr><tr><td colspan="2" class="sm muted" style="border:none;padding-top:0">'+(d.fixedMeals?(d.lunch&&pm(d.lunch)<pm(d.wake)+175?'Trop près du petit-déjeuner : l\'app le placera à '+fm(pm(d.wake)+175)+' au plus tôt. Conseillé : '+autoLunch+'.':'Heure que tu imposes. Conseillé : '+autoLunch+'.'):lunchWhy(d,autoLunch,autoPd,autoDin))+'</td></tr>'+
      '<tr><td>Dîner</td><td class="n"><b>'+(d.fixedMeals&&d.dinner?d.dinner:autoDin)+'</b></td></tr><tr><td colspan="2" class="sm muted" style="border:none;padding-top:0">'+(d.fixedMeals?'Heure que tu imposes. Conseillé : '+autoDin+'.':'Assez tôt avant le coucher : la digestion est bien avancée quand tu t\'endors.')+'</td></tr></table>'+
      '<p class="sm muted" style="margin:8px 0 0">Si ton réveil ou ton coucher bouge un jour, tu le dis à l\'app et les heures se recalent.</p></div>'+
      '<div class="field" style="margin-top:14px"><label>Retour au calme avant le coucher</label>'+seg('wind',[[60,'60 min · conseillé'],[30,'30 min'],[15,'15 min']],windOf(d))+'<span class="hint">À <b>'+fm(K.bedAbs(d.bed)-windOf(d))+'</b>, ta routine du soir s\'affiche, étape par étape : écrans coupés, lumière tamisée. '+(windOf(d)===60?'Une heure laisse le temps de redescendre vraiment.':(windOf(d)===30?'Correct si tes soirées sont chargées. 60 min restent le mieux.':'Le strict minimum. À réserver aux soirs où tu n\'as pas le choix.'))+' Le matin, l\'app te rappelle de prendre la lumière du jour.</span></div>'+
      '<div class="toggle"><div><b style="font-size:14px">J\'ai une heure de repas imposée</b><div class="muted sm">Pause déjeuner fixe, dîner en famille. Sinon, laisse décoché.</div></div><label class="switch"><input type="checkbox" data-d="fixedMeals" '+(d.fixedMeals?'checked':'')+'><i></i></label></div>'+
      (d.fixedMeals?'<div class="grid2"><div class="field"><label>Déjeuner</label>'+inp('lunch','time',d.lunch||autoLunch,'data-r="1"')+'</div><div class="field"><label>Dîner</label>'+inp('dinner','time',d.dinner||autoDin,'data-r="1"')+'</div></div>'+
      '<span class="hint sm muted">L\'app ne placera jamais le dîner trop près du coucher : c\'est ce qui protège le sommeil.</span>':'')+
      '<div class="toggle"><div><b style="font-size:14px">Je consomme de la caféine</b><div class="muted sm">Café, thé, cola, boissons énergisantes. L\'app affichera une heure limite.</div></div><label class="switch"><input type="checkbox" data-d="caffeine" '+(d.caffeine?'checked':'')+'><i></i></label></div>';
  } else if(st==='formula'){
    h='<h2>Ta formule</h2><p class="lead">Quels repas veux-tu confier à Keystone ?</p>'+
      opt('coverage','both','Midi + soir','Le système complet : les deux repas sortent du batch. Aucune décision à prendre de la journée.',d.coverage,'Conseillé · les deux repas')+
      opt('coverage','soir','Soir seulement','Tu déjeunes à la cantine, au restaurant ou avec tes collègues. L\'app te donne un repère pour le midi et gère ton dîner.',d.coverage,'Déjeuner à l\'extérieur')+
      opt('coverage','midi','Midi seulement','Tes dîners sont en famille ou à l\'extérieur. L\'app gère ton déjeuner.',d.coverage,'Dîner à l\'extérieur')+
      '<div class="field"><label>Petit-déjeuner</label>'+
      opt('breakfast','ks','Petit-déj Keystone','Protéines + bons lipides + fibres : pas de pic de sucre, pas de fringale à 11 h.',d.breakfast,'Conseillé')+
      opt('breakfast','own','Le mien','Tu gardes ton petit-déj. L\'app t\'indique un budget à respecter.',d.breakfast)+
      opt('breakfast','none','Je n\'en prends pas','Deux repas plus copieux et un snack.',d.breakfast)+'</div>';
  } else if(st==='system'){
    h='<h2>Ton système</h2><p class="lead">Plus c\'est simple, moins tu décides et moins tu cuisines. Plus c\'est varié, moins tu te lasses. Choisis ton curseur, tu pourras le déplacer.</p>'+
      Object.keys(K.SYSTEMS).map(k=>{ const s=K.SYSTEMS[k]; return opt('system',k,s.em+' '+s.n,s.d,d.system,s.tag); }).join('')+
      '<p class="sm muted" style="margin-top:12px"><b>Focus</b> est conseillé parce qu\'il demande le moins de décisions et de cuisine. Son seul point faible : la répétition.<span class="ln"><b>Équilibre</b> est à prendre dès maintenant si tu sais que tu te lasses vite de manger la même chose : un système un peu moins simple que tu suis vaut mieux qu\'un système parfait que tu lâches.</span><span class="ln">Si tu décroches en cours de route, l\'app te le proposera.</span></p>';
  } else if(st==='food'){
    const p=draftProfile();
    const AL=[['egg','Œufs'],['milk','Lait'],['nuts','Fruits à coque'],['gluten','Gluten'],['fish','Poisson'],['shell','Crustacés'],['soy','Soja'],['sesame','Sésame']];
    const pd=Object.assign({},p,{dislikes:[]});
    const list=K.PROT_ORDER.filter(id=>K.dietOK(id,pd)&&((p.coverage!=='soir'&&K.PROT[id].lunch)||(p.coverage!=='midi'&&K.PROT[id].dinner)));
    if(K.STARCH_D.indexOf(d.starchD)<0||(p.coverage==='both'&&d.starchD===d.starchL)) d.starchD=K.STARCH_D.find(s=>s!==d.starchL);
    h='<h2>Ce que tu manges</h2><p class="lead">Le moteur ne pioche que dans ce que tu acceptes, et recalcule les grammes à chaque substitution.</p>'+
      '<div class="field"><label>Régime</label>'+seg('diet',[['omni','Tout'],['noporc','Sans porc'],['pesc','Sans viande'],['vege','Végétarien']],d.diet)+(d.diet==='noporc'?'<span class="hint">Halal : choisis des viandes certifiées, le reste du plan ne change pas.</span>':'')+'</div>'+
      '<div class="field"><label>Allergies ou intolérances</label><div class="tags">'+AL.map(a=>'<button data-a="obtog|allergies|'+a[0]+'" class="'+(d.allergies.indexOf(a[0])>=0?'on':'')+'">'+a[1]+'</button>').join('')+'</div></div>'+
      '<div class="field"><label>Budget</label>'+seg('budget',[['eco','Serré'],['std','Standard']],d.budget)+'<span class="hint">Serré : pas de saumon frais ni de crevettes. Les poissons gras viennent en boîte (maquereau, sardines).</span></div>'+
      '<div class="field"><label>Protéines <span class="muted" style="font-weight:400">touche pour retirer</span></label><div class="tags">'+list.map(id=>'<button data-a="obtog|dislikes|'+id+'" class="'+(d.dislikes.indexOf(id)>=0?'off':'on')+'">'+K.PROT[id].em+' '+esc(F[id].n.split(' (')[0].replace('Filet de ','').replace('Pavé de ','').replace('Steak haché ','')).replace(/^./,c=>c.toUpperCase())+'</button>').join('')+'</div>'+protRank(p)+protDup(p,obDays())+'</div>'+
      (p.coverage!=='soir'?'<div class="field"><label>Féculent du midi</label><select data-d="starchL" data-r="1">'+K.STARCH_L.filter(s=>K.starchOK(s,p)).map(s=>{ const taken=p.coverage!=='midi'&&s===d.starchD; return '<option value="'+s+'"'+(d.starchL===s?' selected':'')+(taken?' disabled':'')+'>'+F[s].n+(s==='quinoa'?' · conseillé':'')+(taken?' · déjà ton féculent du soir':'')+'</option>'; }).join('')+'</select>'+starchNotes(K.STARCH_L.filter(s=>K.starchOK(s,p)),STARCH_NOTE_L,d.starchL)+'</div>':'')+
      (p.coverage!=='midi'?'<div class="field"><label>Féculent du soir</label><select data-d="starchD" data-r="1">'+K.STARCH_D.map(s=>{ const taken=p.coverage!=='soir'&&s===d.starchL; return '<option value="'+s+'"'+(d.starchD===s?' selected':'')+(taken?' disabled':'')+'>'+F[s].n+(s==='sweetpotato'?' · conseillé':'')+(taken?' · déjà ton féculent du midi':'')+'</option>'; }).join('')+'</select>'+starchNotes(K.STARCH_D.filter(s=>!(p.coverage!=='soir'&&s===d.starchL)),STARCH_NOTE_D,d.starchD)+'</div>':'')+
      (p.coverage==='both'?'<p class="sm muted" style="margin-top:-4px"><b>Jamais le même féculent midi et soir.</b> Celui que tu choisis pour un repas est grisé pour l\'autre : deux sources différentes dans la journée, c\'est plus de fibres et de minéraux variés, et moins de lassitude.</p>':'');
    const w=K.warnings(p); canNext=!w.some(x=>x.indexOf('Aucune protéine')===0);
    h+=w.map(x=>'<div class="banner warn"><span></span><div>'+x+'</div></div>').join('');
  } else if(st==='batch'){
    h='<h2>Ton batch</h2><p class="lead">Une session de cuisine, plusieurs jours tranquilles.<span class="ln"><b>À l\'avance</b> : les bases cuites (légumineuses, féculents, légumes vapeur).</span><span class="ln"><b>À la minute</b>, le jour même : la protéine, en 5 à 10 min'+(d.coverage!=='soir'?', les crudités du midi (carotte, concombre, salade)':'')+' et la sauce. C\'est meilleur, et c\'est ce qui évite l\'effet « plat réchauffé ».</span></p>'+
      (()=>{ const f=frzOf(d), bo={days:+d.batchDays||5,start:obStart(d),same:+d.batchSame||0,sessions:0,checked:{}}; let B=null, dp=null; try{ dp=draftProfile(); B=K.batch(dp,bo); }catch(e){} const M=(f==='small'&&dp)?frzMax(dp,bo):{box:5,bag:5}, mx=f==='none'?3:(f==='full'?7:M.box), xp=d.exp==='yes', nm=f==='small'?'compartiment':'congélateur';
        return '<div class="field"><label>Ton congélateur</label>'+Object.keys(FRZ).map(k=>opt('freezer',k,FRZ[k].n,FRZ[k].d,f,'')).join('')+'<span class="hint">C\'est lui qui fixe la durée de ton batch : au-delà de 3 jours, les boîtes passent au congélateur.</span></div>'+
          '<div class="field"><label>Ton expérience du batch cooking</label>'+seg('exp',[['new','Je débute'],['yes','J\'ai l\'habitude']],d.exp||'new')+'<span class="hint">Si tu as déjà l\'habitude, l\'app te cale d\'emblée sur la durée maximale.</span></div>'+
          '<div class="field"><label>Jours couverts par batch</label>'+seg('batchDays',[[3,'3'],[4,'4'],[5,'5'],[6,'6'],[7,'7']],d.batchDays)+'<span class="hint"><b>Conseillé pour toi : '+(f==='none'?'3 jours, deux sessions par semaine.</b>':(xp||mx<=5||+d.batchDays===mx?mx+' jours</b>, le maximum de ton '+nm+(M.bag>mx?' en boîtes ('+M.bag+' avec des sachets à plat)':'')+'.':'5 jours pour ton premier batch.</b> Ton '+nm+' tient '+mx+' jours'+(M.bag>mx?' ('+M.bag+' avec des sachets à plat)':'')+' : l\'app te le proposera dès le premier batch terminé.'+(+d.batchDays!==mx?' <a href="#" data-a="ob|batchDays|'+mx+'">Passer à '+mx+' jours tout de suite</a>.':'')))+' '+(B?storeTxt(B):'')+' Compte environ '+gap(Math.round((40+16*d.batchDays)/5)*5)+' de cuisine pour '+d.batchDays+' jours.</span>'+(B?freezerMsg(dp,B,bo):'')+'</div>'+
          (()=>{ const v=+d.batchSame||0, g=dp?sameGain(dp,bo):null; return '<div class="field"><label>Premier jour mangé</label>'+seg('batchSame',SAME_SEG,v?1:0)+(v&&d.coverage==='both'?'<div class="lab" style="margin-top:14px">Cuisine finie</div>'+seg('batchSame',NOON_SEG,v):'')+'<span class="hint">'+(g?'<b>Conseillé pour ton petit compartiment : le jour de la cuisine.</b> Tu couvres '+g.s+' jours au lieu de '+g.e+', sans place en plus. ':(f==='full'?'<b>Conseillé : le lendemain</b>, tu as la place. ':''))+sameHint(v,+d.batchDays,d.coverage)+'</span></div>'; })(); })()+
      '<div class="field"><label>Jour de cuisine</label><select data-d="batchDay">'+K.DOW_FR.map((n,i)=>'<option value="'+i+'"'+(+d.batchDay===i?' selected':'')+'>'+n[0].toUpperCase()+n.slice(1)+'</option>').join('')+'</select><span class="hint"><b>Conseillé : le dimanche</b>, pour couvrir toute la semaine de travail.</span></div>';
  } else if(st==='result'){
    const p=draftProfile(), T=K.targets(p), W=K.week(p), pl=K.basePlan(p,1), t=K.total(pl), AV=(()=>{ const d=[0,1,2,3,4,5,6].map(i=>K.total(K.basePlan(p,i))), a=f=>Math.round(d.reduce((s,x)=>s+x[f],0)/7); return {k:Math.round(a('kcal')/10)*10,p:a('p')}; })();
    h='<h2>'+(p.name?esc(p.name)+', voici ton Keystone':'Voici ton Keystone')+'</h2><p class="lead">Calculé pour toi. Rien à retenir : l\'app s\'en charge.</p>'+
      '<div class="card hero" style="margin-top:6px"><div class="sub">Ta cible quotidienne, hors sport</div><div class="big" style="margin:10px 0 0">'+nf(T.kcal)+' <span style="font-size:17px;font-style:italic">kcal</span></div><div class="meta m3"><span class="chip"><i>Protéines min.</i>'+T.p+' g</span><span class="chip"><i>Système</i>'+K.SYSTEMS[p.system].n+'</span><span class="chip"><i>Coucher</i>'+p.bed+'</span></div></div>'+
      '<div class="grid3"><div class="kpi"><b>'+nf(T.tdeeNow)+'</b><span>kcal dépensées par jour, estimation</span></div><div class="kpi"><b>'+(Math.abs(T.delta)<15?'Équilibre':nf(Math.abs(T.delta))+' kcal')+'</b><span>'+(Math.abs(T.delta)<15?'tu manges ta dépense estimée':(T.delta<0?'de moins que ta dépense estimée, chaque jour':'de plus que ta dépense estimée, chaque jour'))+'</span></div><div class="kpi"><b>'+AV.p+' g</b><span>protéines servies par jour</span></div></div>'+
      (T.floored?'<div class="banner warn"><span></span><div>Ta cible a été relevée au plancher de sécurité. Keystone ne descend pas plus bas.</div></div>':'')+
      '<div class="card tight"><h3 style="margin-bottom:6px">Un lundi type</h3>'+dayPreview(pl)+macroHTML(t)+'<p class="sm muted" style="margin:10px 0 0">Sur la semaine, tes assiettes servent en moyenne <b>'+nf(AV.k)+' kcal</b> et <b>'+AV.p+' g de protéines</b> par jour. '+(AV.p>=T.p?'Les protéines dépassent ton minimum, c\'est voulu. ':'')+'Les calories suivent ta cible de près ; l\'écart d\'un jour à l\'autre vient de la protéine du jour.</p></div>'+
      (days=>{ _spP=p; const x='<div class="card tight"><h3 style="margin-bottom:6px">Ton batch de '+days.length+' jours</h3>'+weekTable(p,W,days)+spiceNote(p,W,days)+offBlock(p,W,days)+WEEK_REP+'</div>'; _spP=null; return x; })(obDays())+
      K.warnings(p).map(x=>'<div class="banner warn"><span></span><div>'+x+'</div></div>').join('')+
      '<p class="sm muted">Booster : ce que l\'app ajoute à tes repas un jour de sport, surtout du féculent autour de la séance. Il n\'est jamais inclus par défaut : tu indiques ta séance le jour même et l\'app ajoute ce qu\'il faut.</p>';
    next=edit?'Enregistrer':'C\'est parti';
  }
  const n=OB_STEPS.length;
  $('#app').innerHTML='<div class="ob"><div class="prog"'+(S.ob.single?' style="visibility:hidden"':'')+'>'+OB_STEPS.map((x,i)=>'<i class="'+(i<=S.ob.step?'on':'')+'"></i>').join('')+'</div>'+h+
    (showNav?'<div class="obnav">'+(S.ob.step>0||edit?'<button class="btn" data-a="obprev">'+(S.ob.step===0||S.ob.single?'Annuler':'Retour')+'</button>':'')+'<button class="btn pri" id="obNext" data-a="obnext" '+(canNext?'':'disabled')+'>'+(S.ob.single?'Enregistrer':next)+'</button></div>':
      (S.ob.step>0&&!S.ob.stop?'<div class="obnav"><button class="btn ghost" data-a="obprev">Retour</button></div>':''))+
    '<p class="foot">Keystone est réservé aux adultes (18 ans et plus) et ne remplace pas un avis médical.</p></div>';
  $('#tabbar').style.display='none'; $('#top').style.display='none';
}
function pdNote(p){ if(!p||p.breakfast==='none'||p.breakfast==='own') return ''; const days=batchDays(p,'now'), fs=[...new Set(days.map(d=>K.pdForm(p,d)))], cur=K.pdForm(p,new Date().getDay());
  return '<p class="sm muted" style="margin:6px 0 0">Ce matin : <b style="color:var(--ink)">'+esc(K.PD_FORMS[cur].n)+'</b>. '+(fs.length>1?'Ce batch compte '+fs.length+' formules ('+fs.map(f=>K.PD_FORMS[f].n).join(', ')+'), fixées une fois pour toutes : rien à décider le matin.':'La même tous les matins de ce batch : seul le goût varie (fruits, pain, cuisson des œufs).')+' Pour en changer au prochain batch : onglet Batch, ligne Matin.</p>'; }
const PD_KIND={muffins:'Muffins d\'œufs aux légumes, pain, skyr, pomme',bol:'Bol skyr, avoine et fruits rouges',nordique:'Salé nordique : seigle, cottage, œufs'};
function mealLine(m,label){
  if(!m) return '';
  if(m.type!=='ks') return '<div class="it"><span>'+label+'</span><b>'+(m.type==='free'?'repas libre':'hors système')+' <small>≈ '+nf(m.target.kcal)+' kcal</small></b></div>';
  const pr=PD_KIND[m.kind]?PD_KIND[m.kind]:m.kind==='col'?'Bol de '+(m.items[0].food==='skyr'?'skyr':'yaourt de soja')+', banane, avoine':m.items.filter(i=>i.role==='prot').map(i=>F[i.food].n.split(' (')[0]).join(' + ');
  return '<div class="it"><span>'+label+'</span><b>'+esc(pr)+' <small>'+nf(m.mac.kcal)+' kcal · '+nf(m.mac.p)+' g de protéines</small></b></div>';
}
function dayPreview(pl){ return '<div class="items">'+mealLine(pl.pd,'Petit-déj')+mealLine(pl.dej,'Déjeuner')+mealLine(pl.col,'Collation')+mealLine(pl.din,'Dîner')+'</div>'; }
const SHORT={chicken:'Poulet',turkey:'Dinde',tuna:'Thon',cod:'Colin ou cabillaud',salmon:'Saumon',mackerel:'Maquereau',sardine:'Sardines',beef:'Bœuf haché 5 %',pork:'Filet mignon de porc',shrimp:'Crevettes',egg:'Œufs',tofu:'Tofu',tempeh:'Tempeh',seitan:'Seitan',
  lentils:'Lentilles',quinoa:'Quinoa',brownrice:'Riz complet',basmati:'Riz basmati',wwpasta:'Pâtes complètes',bulgur:'Boulgour',sweetpotato:'Patate douce',potato:'Pomme de terre',zucchini:'Courgettes',broccoli:'Brocoli',greenbeans:'Haricots verts'};
const sn=id=>SHORT[id]||F[id].n.split(' (')[0];
function shortP(id){ return id?esc(sn(id)):'—'; }
/* ---------- épices du midi : une signature par jour, sur la protéine, jamais dans le batch ---------- */
const SPICE=[
  {n:'Paprika fumé',ing:[['Paprika fumé',1],['Ail en poudre',.5]],end:[['Jus de citron','1 c.c.']],mix:'1 c.c. de paprika fumé + ½ c.c. d\'ail en poudre',fin:'un filet de citron',buy:['paprika fumé','ail en poudre']},
  {n:'Curry doux',ing:[['Curry doux',1],['Curcuma',.5],['Poivre','1 tour de moulin']],end:[['Coriandre fraîche','1 c.s., hachée']],mix:'1 c.c. de curry doux + ½ c.c. de curcuma + poivre',fin:'coriandre fraîche',buy:['curry doux','curcuma']},
  {n:'Herbes de Provence',ing:[['Herbes de Provence',1],['Ail en poudre',.5]],end:[['Jus de citron','1 c.c.'],['Persil','1 c.s., haché']],mix:'1 c.c. d\'herbes de Provence + ½ c.c. d\'ail en poudre',fin:'citron et persil',buy:['herbes de Provence']},
  {n:'Cumin et coriandre',ing:[['Cumin',.5],['Coriandre moulue',.5],['Paprika doux',.5]],end:[['Menthe ou persil','1 c.s., haché']],mix:'½ c.c. de cumin + ½ c.c. de coriandre moulue + ½ c.c. de paprika doux',fin:'menthe ou persil',buy:['cumin','coriandre moulue','paprika doux']},
  {n:'Citron et thym',ing:[['Zeste de citron','½ citron'],['Thym',1],['Poivre','1 tour de moulin']],end:[['Jus de citron','½ citron']],mix:'le zeste d\'un demi-citron + 1 c.c. de thym + poivre noir',fin:'le jus du demi-citron',buy:['thym']},
  {n:'Za\'atar',ing:[['Za\'atar (sans sel ajouté)',1],['Sumac',.5]],end:[['Jus de citron','1 c.c.']],mix:'1 c.c. de za\'atar + ½ c.c. de sumac',fin:'un filet de citron',buy:['za\'atar','sumac']},
  {n:'Ton préféré',ing:[['Ton épice préférée (ou paprika doux)',1]],end:[['Jus de citron','1 c.c.']],mix:'1 c.c. de ton épice préférée, ou de paprika doux',fin:'citron',buy:[]}];
/* za'atar : contient du sésame ; sumac : même famille que la noix de cajou et la pistache, réactions décrites chez des allergiques. Signature remplacée dans les deux cas (v2.07) */
const SPICE_ALT={n:'Origan et ail',ing:[['Origan',1],['Ail en poudre',.5]],end:[['Jus de citron','1 c.c.']],mix:'1 c.c. d\'origan + ½ c.c. d\'ail en poudre',fin:'un filet de citron',buy:['origan','ail en poudre']};
let _spP=null;   // aperçu de l'inscription : le profil n'est pas encore enregistré, ses allergies comptent déjà
const spiceList=()=>{ const p=_spP||S.profile; return p&&(K.has(p,'sesame')||K.has(p,'nuts'))?SPICE.map(x=>x.n==='Za\'atar'?SPICE_ALT:x):SPICE; };
const spiceOf=d=>spiceList()[(d+6)%7];                                   // lundi = première signature
const spiceDin=d=>spiceOf(d+3);                                   // le soir : décalé de trois jours, donc jamais la signature du midi
const dinRub=food=>{ const t=food&&K.PROT[food]?K.PROT[food].t:null; return !!t&&t.indexOf('fish')<0&&t.indexOf('shell')<0; };   // poissons et crevettes gardent leur sauce aneth et citron
/* poissons et crevettes : pas d'épices frottées, c'est la sauce froide qui tourne, à chaque dîner de la mer (v2.04), batch en cours compris (v2.08) : toutes ces herbes sont dans les courses */
const FISH_SAUCE=['aneth + citron','ciboulette + citron','persil + câpres','curry doux + citron','coriandre + citron'];   // cinq : la semaine conseillée va jusqu'à cinq dîners de la mer
const isSea=food=>{ const t=food&&K.PROT[food]?K.PROT[food].t:null; return !!t&&(t.indexOf('fish')>=0||t.indexOf('shell')>=0); };
function fishSauce(W,d){ let n=0; for(const x of [1,2,3,4,5,6,0]){ if(x===d) break; if(!W[x].free&&isSea(W[x].dinProt)) n++; } return FISH_SAUCE[n%FISH_SAUCE.length]; }
/* ---------- « Le goût » : pour chaque repas, quoi, combien, sur quoi et à quel moment (v2.01, demande de JC) ----------
   L'huile listée est toute l'huile du repas, celle de la poêle comprise : les kcal affichées restent justes. */
const THE={chicken:'le poulet',turkey:'la dinde',tuna:'le thon',cod:'le colin',salmon:'le saumon',mackerel:'le maquereau',sardine:'les sardines',beef:'le steak',pork:'le porc',shrimp:'les crevettes',egg:'les œufs',tofu:'le tofu',tempeh:'le tempeh',seitan:'le seitan',
  lentils:'les lentilles',quinoa:'le quinoa',brownrice:'le riz complet',basmati:'le riz basmati',wwpasta:'les pâtes complètes',bulgur:'le boulgour',sweetpotato:'la patate douce',potato:'les pommes de terre',zucchini:'les courgettes',broccoli:'le brocoli',greenbeans:'les haricots verts'};
const the=id=>THE[id]||sn(id).toLowerCase(), theAll=a=>a.map(i=>the(i.food)).filter((x,i,l)=>l.indexOf(x)===i).join(' et ');
const SAUCE_ING={'aneth + citron':[['Aneth','1 c.s., haché']],'ciboulette + citron':[['Ciboulette','1 c.s., hachée']],'persil + câpres':[['Persil','1 c.s., haché'],['Câpres rincées','1 c.c.']],'curry doux + citron':[['Curry doux','½ c.c.']],'coriandre + citron':[['Coriandre fraîche','1 c.s., hachée']],'paprika doux + persil':[['Paprika doux','½ c.c.'],['Persil','1 c.s., haché']],nature:[]};
const PAN={chicken:1,turkey:1,cod:1,pork:1,shrimp:1,tofu:1,tempeh:1,seitan:1,egg:1,beef:0,salmon:0};   // 1 : 1 c.c. d'huile dans la poêle ; 0 : cuit sans huile ajoutée ; absent : aucune cuisson
const spQ=(q,half)=>typeof q==='number'?({1:'1 c.c.',.5:'½ c.c.',.25:'¼ c.c.'})[half?q/2:q]:(half&&q==='½ citron'?'¼ citron':q);
function cookOf(food,k){ let c=K.PROT[food].cook; if(food==='egg') c=k==='dej'?'œufs durs du batch, froids ou tièdes':'omelette à feu moyen, 2–3 min'; return c.charAt(0).toUpperCase()+c.slice(1)+'.'; }
/* part de l'huile du repas qui va dans la poêle, en grammes */
function panOil(k,food,oil){ if(!PAN[food]||(k==='dej'&&(food==='egg'||food==='shrimp'))) return 0; return k==='dej'?(oil>=10?5:0):Math.min(5,oil); }
function tasteSteps(k,m,d,p){
  if(!m||m.type!=='ks'||!m.items) return [];
  const pr=m.items.find(i=>i.role==='prot'&&K.PROT[i.food]), oil=m.items.filter(i=>i.food==='oil').reduce((a,i)=>a+i.g,0), oq=g=>qty({food:'oil',g}), salt=['Sel','1 petite pincée'], st=[];
  if(k==='pd'){
    if(m.kind==='oeufs'||m.kind==='muffins'){ if(m.kind==='oeufs') st.push({w:'Au service',on:'les œufs',rows:[['Sel','1 pincée'],['Ciboulette ou persil','1 c.s., haché']],how:'Cuits sans matière grasse.'});
      if(m.items.some(i=>i.food==='avocado')) st.push({w:'Au service',on:'le pain',rows:[['Jus de citron','1 c.c.']],how:'Écrase l\'avocat sur le pain, le citron par-dessus.'}); if(oil) st.push({w:'Au service',on:'le pain',rows:[['Huile d\'olive',oq(oil)]],how:'En filet, juste avant de manger.'}); }
    if(m.kind==='nordique') st.push({w:'Au service',on:'les tartines',rows:[['Aneth ou ciboulette','1 c.s., haché'],['Jus de citron','1 c.c.']],how:'Pas de sel : le cottage et le seigle en apportent déjà.'});
    return st; }
  if(!pr) return st;
  const f=pr.food, din=k==='din', sea=isSea(f), can=PAN[f]===undefined, sauce=m.items.find(i=>i.role==='sauce'), rubbed=din?dinRub(f):true, sp=din?spiceDin(d):spiceOf(d), half=!din&&(f==='tuna'||f==='egg'), po=panOil(k,f,oil), rest=oil-po;
  const spices=()=>sp.ing.map(x=>[x[0],spQ(x[1],half)]);
  /* 1. sur la protéine, avant (ou pendant) la cuisson */
  if(rubbed){ const how=f==='tuna'?'Égoutte, puis mélange le tout au thon. Demi-dose, il n\'est pas cuit.':half?'Saupoudre sur les œufs coupés en deux. Demi-dose, rien ne cuit.':f==='egg'?'Bats avec les œufs.':f==='shrimp'?'Mélange aux crevettes égouttées.':f==='beef'?'Saupoudre sur la face cuite, quand tu retournes le steak.':(f==='tofu'?'Presse le tofu, coupe-le en dés, enrobe-le.':'Sèche au papier absorbant, frotte sur les deux faces.');
    st.push({w:f==='beef'?'Pendant la cuisson':half?'Avant de servir':'Avant la cuisson',on:the(f),name:'Épices : '+sp.n.charAt(0).toLowerCase()+sp.n.slice(1),rows:spices().concat(half?[]:[salt]),how}); }
  else if(!can&&f!=='shrimp') st.push({w:'Avant la cuisson',on:the(f),rows:[salt],how:'Éponge le poisson au papier absorbant. Pas d\'épices : c\'est la sauce qui donne le goût.'});
  /* 2. la cuisson, avec l'huile de la poêle */
  const cook={w:can||half?'Sans cuisson':'Cuisson',on:the(f),rows:po?[['Huile d\'olive, dans la poêle',oq(po)]]:[],how:(can?'Égoutte bien.':cookOf(f,k))+(po?(f==='cod'?' Au four, garde cette huile pour les légumes.':''):(can||half||(f==='shrimp'&&!din)?'':' Poêle antiadhésive, sans huile'+(!din&&oil?' : celle du repas va dans la vinaigrette.':'.')))};
  if(f==='beef'){ st.unshift(cook); } else if(!half) st.push(cook);
  /* 3. la sauce froide ou la vinaigrette */
  if(din&&sauce){ const fl=rubbed?'nature':fishSauce(K.week(p),d), tah=sauce.food==='tahini';
    st.push({w:can?'La sauce froide':'La sauce froide, pendant que ça cuit',on:the(f),name:fl==='nature'?'Sauce nature, citronnée':'Sauce '+fl.replace(' + ',' et '),rows:[[F[sauce.food].n,qty({food:sauce.food,g:sauce.g})],['Eau',tah?'2 c.s.':'1 c.s.'],['Jus de citron','¼ citron']].concat(SAUCE_ING[fl]||[],fl==='persil + câpres'||can?[]:[salt]),how:'Mélange à la fourchette, verse froide sur '+the(f)+(can?'':' au moment de servir')+'. Ne la chauffe pas.'+(fl==='persil + câpres'||can?' Sans sel ajouté : '+(can?'la conserve':'les câpres')+' en apporte'+(can?'':'nt')+' déjà.':'')}); }
  /* 4. au service */
  const fin=rubbed?sp.end.filter(x=>!(din&&sauce&&x[0]==='Jus de citron')):[];
  if(!din){ const raw=m.items.some(i=>i.role==='veg'), box=m.items.filter(i=>i.role==='legume'||i.role==='starch');
    if(fin.length) st.push({w:'Au service',on:the(f),rows:fin.map(x=>[x[0],spQ(x[1],half)]),how:''});
    if(raw) st.push({w:'Au service',on:'les crudités',name:'Vinaigrette',rows:[['Jus de citron','1 c.s.']].concat(rest?[['Huile d\'olive',oq(rest)]]:[],[salt]),how:'Verse directement dessus, mélange. Mange-les en premier.'});
    if(box.length) st.push({w:'Au service',on:theAll(box),rows:[['Jus de citron','1 c.c.'],['Persil ou coriandre','1 c.s., haché']],how:'Sur la boîte réchauffée. Rien d\'autre à ajouter.'}); }
  else { if(fin.length) st.push({w:'Au service',on:the(f),rows:fin,how:''});
    const box=m.items.filter(i=>i.role==='starch').concat(m.items.filter(i=>i.role==='veg')); if(box.length) st.push({w:'Au service',on:theAll(box),rows:(rest?[['Huile d\'olive',oq(rest)]]:[['Jus de citron','1 c.c.']]).concat([['Persil ou ciboulette','1 c.s., haché']]),how:rest?'Après le micro-ondes, jamais avant.':'Sur la boîte réchauffée.'}); }
  return st;
}
function tasteHTML(k,m,d,p){ const T=tasteSteps(k,m,d,p); if(!T.length) return ''; const oil=m.items.filter(i=>i.food==='oil').reduce((a,i)=>a+i.g,0);
  return '<div class="over" style="margin:18px 0 2px">Le goût, étape par étape</div><ol class="taste">'+T.map(s=>'<li><div class="tw">'+s.w+'</div><div class="to">'+(/^(Cuisson|Sans cuisson)$/.test(s.w)?s.on.charAt(0).toUpperCase()+s.on.slice(1):'Sur '+s.on)+'</div>'+(s.name?'<div class="tn">'+s.name+'</div>':'')+(s.rows.length?'<div class="tr">'+s.rows.map(x=>'<div><span>'+x[0]+'</span><b>'+x[1]+'</b></div>').join('')+'</div>':'')+(s.how?'<p>'+s.how+'</p>':'')+'</li>').join('')+'</ol>'+(oil?'<p class="sm muted" style="margin:8px 0 0">Huile d\'olive : <b>'+qty({food:'oil',g:oil}).replace(/ <small>.*/,'')+' en tout</b> pour ce repas, déjà comptée dans les calories.</p>':''); }
/* même contenu en texte, pour que le coach réponde juste */
const tasteText=(k,m,d,p)=>tasteSteps(k,m,d,p).map((s,i)=>(i+1)+') '+s.w+', sur '+s.on+' : '+s.rows.map(x=>x[0]+' '+String(x[1]).replace(/ ?<small>.*<\/small>/,'')).join(', ')).join(' ; ');
/* ---------- le goût dans les courses (v2.19) : citrons, herbes, câpres et épices, additionnés depuis les étapes du goût des repas du batch ----------
   Toute ligne de tasteSteps doit être classée ici ; ce qui ne l'est pas ressort dans `left` (vérifié en test). */
const JUICE={'1 c.c.':5,'½ c.c.':2.5,'1 c.s.':15,'¼ citron':11.25,'½ citron':22.5}, LEMON_ML=45;   // un citron moyen : 3 c.s. de jus
const HERBS=[[/persil/i,'persil','Persil',12],[/aneth/i,'dill','Aneth',8],[/ciboulette/i,'chive','Ciboulette',8],[/coriandre fraîche/i,'cilantro','Coriandre fraîche',10]];   // c.s. hachées par botte, ordre de grandeur
const SPICE_ROW=/^(Paprika|Ail en poudre|Curry|Curcuma|Poivre|Herbes de Provence|Cumin|Coriandre moulue|Thym|Za'atar|Sumac|Origan|Ton épice)/;
function tasteShop(p,B){
  let ml=0; const hb={}, sp={}, left={}; let cap=0;
  B.days.forEach((d,i)=>{ const pl=K.basePlan(p,d);
    ['pd','dej','din'].forEach(k=>{ const m=pl[k]; if(!m||m.type!=='ks'||(k==='dej'&&B.same===2&&i===0&&B.n<7)) return;
      if(m.items.some(x=>x.food==='cod'&&x.role==='prot')) ml+=LEMON_ML/4;   // rondelles de la papillote
      tasteSteps(k,m,d,p).forEach(st=>st.rows.forEach(([n,q])=>{
        if(n==='Jus de citron'){ if(JUICE[q]) ml+=JUICE[q]; else left[n+' '+q]=1; return; }
        if(n==='Zeste de citron'||n==='Sel'||n==='Eau'||/^Huile/.test(n)||(k==='din'&&st.name&&/^Sauce/.test(st.name)&&n===F[(m.items.find(x=>x.role==='sauce')||{}).food||'oil'].n)) return;   // zeste : pris sur le demi-citron pressé au service
        if(/^Câpres/.test(n)){ cap++; return; }
        if(SPICE_ROW.test(n)){ const t=/^Ton épice/.test(n)?'Paprika doux':n.split(' (')[0]; sp[t]=1; return; }
        const h=HERBS.find(x=>x[0].test(n)); if(h) hb[h[1]]=(hb[h[1]]||0)+1; else left[n]=1; })); }); });
  const fresh=[], ep=[];
  if(ml){ const n=Math.max(1,Math.ceil(ml/LEMON_ML-.05)); fresh.push({id:'t_lemon',name:'Citron',note:'sauces, vinaigrettes et assiettes',qty:n+' citron'+(n>1?'s':''),g:n}); }
  HERBS.forEach(h=>{ const c=hb[h[1]]; if(c){ const n=Math.ceil(c/h[3]-.05)||1; fresh.push({id:'t_'+h[1],name:h[2],note:c+' c.s. hachée'+(c>1?'s':'')+' en tout'+(c<=3?', surgelé conseillé : le reste se garde':', frais ou surgelé'),qty:c<=3?'1 boîte':n+' botte'+(n>1?'s':''),g:n}); } });
  if(cap) ep.push({id:'t_caper',name:'Câpres',note:cap+' c.c., à rincer',qty:'1 petit bocal',g:1});
  return {fresh,ep,spices:Object.keys(sp),left:Object.keys(left)}; }
/* la liste de courses complète : celle du moteur, plus le goût. Seule source pour l'affichage et les coches. */
function shopOf(p,B,T){ T=T||tasteShop(p,B); const L=B.shop.map(a=>({aisle:a.aisle,items:a.items.slice()}));
  const put=(name,x,first)=>{ if(!x.length) return; let a=L.find(y=>y.aisle===name); if(!a){ a={aisle:name,items:[]}; if(first) L.unshift(a); else L.push(a); } a.items=a.items.concat(x); };
  put('Fruits & légumes',T.fresh,true); put('Épicerie',T.ep); return L; }
function spiceCard(p,W){
  const L=p.coverage!=='soir', D=p.coverage!=='midi'&&[0,1,2,3,4,5,6].some(d=>!W[d].free&&dinRub(W[d].dinProt)), SEA=p.coverage!=='midi'&&[0,1,2,3,4,5,6].some(d=>!W[d].free&&isSea(W[d].dinProt));
  if(!L&&!D) return '';
  const when=L&&D?'midi et soir':(L?'chaque midi':'chaque soir');
  return '<details class="card tight"><summary>Tes épices de la semaine</summary><div class="sm" style="margin-top:10px"><p>La même protéine, un goût différent à chaque fois. Les quantités ne bougent pas, seule l\'assiette change de caractère. C\'est le moyen le plus simple de ne pas se lasser d\'un plan qui se répète.</p>'+
    '<table><tr><th>Signature</th><th>Pour une portion</th></tr>'+spiceList().map(x=>'<tr><td><b>'+x.n+'</b></td><td style="white-space:normal">'+x.mix+'<br><span class="muted">au service : '+x.fin+'</span></td></tr>').join('')+'</table>'+
    '<p style="margin-top:10px"><b>Quel jour, quelle signature.</b> C\'est écrit sous chaque protéine dans « Ta rotation », juste au-dessus, '+when+'. Les doses et le geste sont détaillés à chaque repas, ici et dans <a href="#" data-a="tab|now">l\'onglet Maintenant</a>.'+(L&&D?' Le soir n\'a jamais la signature du midi.':'')+'</p>'+
    '<p><b>Le geste, 30 secondes.</b> Sèche la protéine avec un papier absorbant, frotte les épices avec ta pincée de sel habituelle, puis cuis à feu moyen-vif : paprika et curry brûlent vite à feu fort. Herbes fraîches et citron au service seulement, la chaleur les éteint.</p>'+
    (D?'<p><b>Le soir.</b> Quand la protéine est épicée, la sauce froide reste nature, avec un trait de citron : un seul goût fort par assiette.</p>':'')+(SEA?'<p><b>Poissons et fruits de mer.</b> Pas d\'épices frottées, elles écrasent leur goût. C\'est la sauce froide qui change à chaque dîner de la mer, dans cet ordre : '+FISH_SAUCE.map(x=>x.replace(' + ',' et ')).join(', ')+'.</p>':'')+
    '<p><b>Jamais dans le batch.</b> Lentilles, féculents et légumes restent nature dans tes boîtes : épicés à la cuisson, ils auraient le même goût toute la semaine. Si tu veux, ajoute une pincée de l\'épice du jour au moment de manger.</p>'+
    '<p class="muted" style="margin-bottom:0">Achète des épices pures. Les mélanges tout prêts (« spécial poulet », « grill ») contiennent souvent du sel et du sucre.</p></div></details>';
}
/* « Ta rotation » suit le batch, pas la semaine (v2.08) : days = les jours du batch, dans l'ordre ; tout compte affiché porte sur ces jours-là */
function spiceNote(p,W,days){
  const N=days.length, cnt=(k,ok)=>{ const c={}; days.forEach(d=>{ const x=W[d][k]; if(x&&ok(d,x)) c[x]=(c[x]||0)+1; }); const t=Object.keys(c).sort((a,b)=>c[b]-c[a])[0]; return t?[t,c[t]]:null; };
  const l=p.coverage!=='soir'?cnt('lunchProt',()=>true):null, dn=p.coverage!=='midi'?cnt('dinProt',(d,x)=>!W[d].free&&(dinRub(x)||isSea(x))):null;
  const say=(x,m)=>x[1]===N?'tous les '+m:x[1]+' '+m+' sur '+N, a=[];
  if(l&&(l[1]>=3||l[1]===N)) a.push(sn(l[0])+' '+say(l,'midis')); if(dn&&dn[1]>=2) a.push(sn(dn[0]).toLowerCase()+' '+say(dn,'soirs'));
  if(!a.length) return ''; const t=a.join(', ');
  /* la promesse n'est écrite que si elle est vraie sur les jours affichés : une même protéine ne revient jamais avec la même signature, midi et soir confondus */
  const seen={}; let uniq=true; days.forEach(d=>{ const s=W[d], add=(id,g)=>{ const k=id+'|'+g; if(seen[k]) uniq=false; seen[k]=1; };
    if(p.coverage!=='soir'&&s.lunchProt) add(s.lunchProt,spiceOf(d).n);
    if(p.coverage!=='midi'&&!s.free&&s.dinProt) add(s.dinProt,dinRub(s.dinProt)?spiceDin(d).n:fishSauce(W,d)); });
  return '<p class="sm" style="margin:10px 0 0"><b>'+t.charAt(0).toUpperCase()+t.slice(1)+(uniq?', jamais deux fois avec le même goût.':'.')+'</b> Chaque repas a sa signature, épices ou sauce, indiquée sous la protéine. '+(p.system==='focus'?'Une base qui ne change pas, c\'est zéro décision ; le goût, lui, change d\'un jour à l\'autre.':'Le goût, lui aussi, change d\'un jour à l\'autre.')+'</p>'; }
function weekTable(p,W,days,from){
  const low=x=>x==='Ton préféré'?'au choix':x.charAt(0).toLowerCase()+x.slice(1), sub=x=>'<br><span class="sm muted">'+x+'</span>';
  let r='<table class="rot"><tr><th>Jour</th>'+(p.coverage!=='soir'?'<th>Midi</th>':'')+(p.coverage!=='midi'?'<th>Soir</th>':'')+'</tr>';
  days.forEach(d=>{ const s=W[d];
    r+='<tr data-dow="'+d+'"><td><b>'+K.DOW[d]+'</b>'+(from?sub(new Date(from.getFullYear(),from.getMonth(),from.getDate()+(d-from.getDay()+7)%7).getDate()):'')+'</td>'+
      (p.coverage!=='soir'?'<td>'+shortP(s.lunchProt)+(s.lunchProt?sub(low(spiceOf(d).n)):'')+'</td>':'')+
      (p.coverage!=='midi'?'<td>'+(s.free?'Repas libre':shortP(s.dinProt)+(dinRub(s.dinProt)?sub(low(spiceDin(d).n)):(isSea(s.dinProt)?sub('sauce '+fishSauce(W,d).replace(' + ',' et ')):'')))+'</td>':'')+'</tr>'; });
  return r+'</table>';
}
/* les jours de la semaine que le batch ne couvre pas, dans l'ordre */
const offDays=days=>[1,2,3,4,5,6].map(i=>(days[0]+i)%7).filter(d=>days.indexOf(d)<0);
const WEEK_REP='<p class="sm muted ln" style="margin:12px 0 0"><b>Repères à la semaine, sur 7 jours</b>, pas sur ce seul batch : un poisson gras et un poisson maigre quand ton régime le permet (repère ANSES), viande rouge deux fois au plus.</p>';
function offBlock(p,W,days,from){ const o=offDays(days); if(!o.length) return '';
  return '<details class="rotoff" style="margin-top:14px"><summary class="sm">Hors batch : '+dayList(o)+'</summary><p class="sm muted" style="margin:8px 0 4px">Ton batch couvre '+days.length+' jours. Rien n\'est en boîte '+(o.length>1?'ces jours-là':'ce jour-là')+' : si tu suis le plan, tu cuisines le jour même ou dans un second batch.</p>'+weekTable(p,W,o,from)+'</details>'; }
let _rview=null;   // null : le batch en cours tant qu'il n'est pas fini, sinon le prochain
function rotCard(){
  const cs=curStart(), ns=nextStart(), sp=batchSpan(), end=x=>addD(x,(x===ns?sp.next.days:sp.cur.days)-1), now=iso(logicalDate());
  const done=now>iso(end(cs)), fresh=!!S.since&&S.since>iso(cs)&&!(S.start&&S.start.cook), v=_rview||(done||fresh?'next':'now');
  const p=v==='next'?nextProf():S.profile, from=v==='next'?ns:cs, W=K.week(p), days=batchDays(p,v), N=days.length, dd=x=>K.DOW_FR[x.getDay()]+' '+dShort(x);
  return '<div class="card tight" id="sec-rot">'+SIG()+'<h2>Ta rotation</h2><div class="seg" style="margin:2px 0 12px">'+[['now',done?'Dernier batch':(fresh?'Cette semaine':'Batch en cours')],['next','Prochain batch']].map(o=>'<button data-a="rview|'+o[0]+'" class="'+(v===o[0]?'on':'')+'">'+o[1]+'</button>').join('')+'</div>'+
    '<p class="sm" style="margin:0 0 8px"><b>'+N+' jours, du '+dd(from)+' au '+dd(end(from)).replace(/\.$/,'')+'.</b> '+(v==='next'?'Ce que tu composes dans <a href="#" data-a="tab|batch">l\'onglet Batch</a>.':(done?'Ce batch est terminé.':(fresh?'Le plan de cette semaine, avant ton premier batch.':'Il ne bouge plus : tes changements valent pour le prochain.')))+'</p>'+
    weekTable(p,W,days,from)+spiceNote(p,W,days)+offBlock(p,W,days,from)+WEEK_REP+'</div>';
}

/* ============================================================
   MAINTENANT
============================================================ */
const OVER={go:'À table',wait:'Concentration',adjust:'Ajustement',sleep:'Sommeil',boost:'Sport',stop:'Attention'};
/* une icône au trait par état, pour que l'état se lise sans la couleur */
const TONE_IC={go:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/>',wait:'<path d="M7 4h10M7 20h10M8 4c0 4 8 4 8 8s-8 4-8 8M16 4c0 4-8 4-8 8s8 4 8 8"/>',adjust:'<path d="M5 8h9M18 8h1M5 16h1M10 16h9"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>',sleep:'<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',boost:'<path d="M13 3L6 13h5l-1 8 7-10h-5l1-8z"/>',stop:'<path d="M12 4l9 16H3L12 4z"/><path d="M12 10v5M12 17.5v.5"/>'};
const toneIc=t=>TONE_IC[t]?'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+TONE_IC[t]+'</svg>':'';
function vcard(c){
  return '<div class="vcard '+c.tone+(c.primary?' primary':'')+'"><div class="vh"><span class="over">'+toneIc(c.tone)+(c.over||OVER[c.tone]||'')+'</span>'+(c.when?'<span class="when">'+c.when+'</span>':'')+'</div><div class="vt">'+c.title+'</div>'+(c.lines||[]).map(l=>'<div class="l">'+l+'</div>').join('')+(c.html||'')+(c.btn?'<button class="btn pri block" style="margin-top:16px" data-a="'+c.btn[0]+'">'+c.btn[1]+'</button>':'')+(c.why?'<div class="why">'+c.why+'</div>':'')+(c.foot||'')+'</div>';
}
function ownGuide(p){
  const src=[]; const ok=id=>K.dietOK(id,p);
  if(ok('chicken')) src.push('viande'); if(ok('cod')) src.push('poisson'); if(ok('egg')) src.push('œufs'); if(ok('tofu')&&src.length<3) src.push('tofu'); if(src.length<2) src.push('légumineuses');
  return 'Assiette repère : une protéine de la taille de ta paume ('+src.slice(0,-1).join(', ')+' ou '+src[src.length-1]+'), une moitié d\'assiette de légumes, un quart de féculents, de l\'eau. Un fruit plutôt qu\'un dessert sucré.';
}
/* à table : trois gestes pour un repas posé qui ne s'étire pas */
function tableTips(C,k,running){
  const m=C.ctx.dur&&C.ctx.dur[k], slow=m&&m>35;
  const tips=running?['Téléphone hors de portée, écran retourné.','Petites bouchées, couverts posés entre deux.','Pointe la fin dès la dernière bouchée, pas après être resté à table.']
    :['Tout est prêt et sur la table avant la première bouchée, assaisonnement compris.','Téléphone hors de portée pendant le repas.','Pointe la fin dès la dernière bouchée, pas après être resté à table.'];
  return '<div class="tips"><div class="over-l">Trois gestes à table</div>'+(slow?'<p>Tu mets en général <b>'+gap(m)+'</b> pour ce repas. Pour le raccourcir sans manger plus vite, ce sont ces trois gestes qui comptent. Un repère pratique : 30 à 35 min, sans te presser.</p>':'')+'<ol>'+tips.map(t=>'<li>'+t+'</li>').join('')+'</ol></div>';
}
/* la raison de la version du dîner : un seul texte, repris par la carte du dîner, celle du repas hors plan et le coach */
function dinWhy(C){ const o=C.off&&C.off.meal==='dej'?C.off:null, sc=C.sc, m=C.dm, w=C.dmWhy;
  const lunch=o?'Ton déjeuner hors plan est compté : ≈ '+nf(o.est)+' kcal, soit '+(o.sur>=0?'+':'−')+nf(Math.abs(o.sur))+' kcal par rapport au plan. ':'';
  if(m==='soiree') return lunch+'Ce soir, ta soirée compte comme ton dîner.';
  if(m==='skip') return lunch+'Ton coucher est trop proche : pas de dîner ce soir.';
  if(m==='minimal') return lunch+(w==='clock'?'Trop près du coucher pour un vrai repas : dîner minimal, protéine et légumes seulement.':w==='coach'?'Décision prise avec le coach : dîner minimal, protéine et légumes seulement.':'Gros écart : dîner minimal, protéine et légumes seulement. Demain, retour au plan normal.');
  if(m==='light') return lunch+(w==='clock'?'Ton coucher approche : dîner allégé, moins de féculent et de gras pour protéger ton sommeil.':w==='coach'?'Décision prise avec le coach : dîner allégé, moins de féculent et de gras, protéine et légumes intacts.':w==='late'?'Ton déjeuner a fini tard : dîner allégé au lieu de le décaler, pour ne pas empiler la digestion.':w==='faim'?'Peu de faim aujourd\'hui : dîner allégé, protéine intacte.':'Écart modéré : dîner allégé, moins de féculent et de gras.');
  if(!o) return w==='coach'?'Décision prise avec le coach : dîner normal, portions complètes.':'';
  const snack=!C.col&&S.day.T.snack==null&&S.day.T.din==null&&(sc.snackRoom||sc.snackMini)&&C.now<=sc.snackMax?' Snack possible si tu as vraiment faim.':'';
  return lunch+(m==='boost'?'Dîner de récupération complet ce soir, comme prévu avec ton sport.':w==='coach'?'Décision prise avec le coach : dîner normal, portions complètes.':o.lighter?'Repas plus léger que prévu : dîner normal, portions complètes.':'Écart négligeable : dîner normal, portions complètes.')+snack; }
/* temps de préparation jusqu'à l'assiette posée sur la table, en minutes : cuisson, préchauffage du four compris, puis boîte réchauffée et dressage (v2.00) */
const PREP_MIN={chicken:15,turkey:15,tuna:5,cod:25,salmon:25,mackerel:5,sardine:5,beef:15,pork:15,shrimp:10,egg:10,tofu:20,tempeh:15,seitan:15};
function prepMin(k,m,p,d){
  if(!m||m.type!=='ks') return 0;
  if(k==='pd') return Math.max(5,Math.ceil(K.PD_FORMS[K.pdForm(p,d)].min/5)*5);
  const pr=m.items.find(i=>i.role==='prot'); return pr&&PREP_MIN[pr.food]||15; }
/* le repas ne s'affiche qu'à partir de sa préparation : 'soon' = on reste en deep work (demande de JC), 'prep' = en cuisine, 'table' = à table */
function mealPhase(now,t,P){ return now>=t-5?'table':P&&now>=t-P-5?'prep':'soon'; }
const mealOfC=(C,k)=>k==='pd'?C.base.pd:k==='dej'?C.dej:C.dinShown;
const tooSoon=(C,k)=>mealPhase(C.now,C.sc[k],prepMin(k,mealOfC(C,k),C.p,C.d))==='soon';
/* deep work jusqu'au prochain repas : une seule chose à savoir, quand se lever pour cuisiner */
function deepCard(C,k,extra){ const t=C.sc[k], P=prepMin(k,mealOfC(C,k),C.p,C.d), n={pd:'petit-déjeuner',dej:'déjeuner',din:'dîner'}[k];
  return {tone:'wait',primary:true,ic:'',title:'Deep work',when:n+' à '+fm(t),lines:[(extra?extra+' ':'')+(P?'Rien à décider, rien à manger d\'ici là. À <b>'+fm(t-P)+'</b>, tu lances la préparation du '+n+' pour être à table à <b>'+fm(t)+'</b>.':'Prochain repas : <b>'+n+' à '+fm(t)+'</b>.')]}; }
function prepSteps(C,k,m,t,P){
  const now=C.now, at=x=>'<b>'+(x<=now?'Maintenant':fm(x))+'</b>', end='<li><b>'+fm(t)+'</b> · À table.</li>', L=[];
  if(k==='pd') L.push(at(t-P)+' · '+({muffins:'Muffins 1 min au micro-ondes, pain, avocat et skyr à côté.',bol:'Sors le bocal, ajoute les amandes et les noix.',nordique:'Œufs, tartines de cottage, crudités, puis le smoothie.',oeufs:'Œufs, pain et avocat, puis le smoothie.'}[m.kind]||'Prépare le bol.'));
  else { const pr=m.items.find(i=>i.role==='prot'&&K.PROT[i.food]), last=(k==='dej'?'Boîte au micro-ondes 2 min 30, crudités et vinaigrette.':'Boîte au micro-ondes 2 min 30, '+(m.sauce&&C.dm!=='minimal'?'sauce froide, ':'')+'tu dresses.');
    if(pr&&P>5){ L.push(at(t-P)+' · '+sn(pr.food)+(pr.food==='beef'?' : tu lances la cuisson, les épices en retournant.':' : tu assaisonnes, puis tu lances la cuisson.')); L.push(at(t-5)+' · '+last); } else L.push(at(t-P)+' · '+last); }
  return '<ol class="psteps">'+L.map(x=>'<li>'+x+'</li>').join('')+end+'</ol>'+(k==='pd'?'':'<p class="sm muted" style="margin:6px 0 0">Doses et gestes, dans l\'ordre : « Le goût, étape par étape », plus bas.</p>'); }
function mealCard(C,k){
  const now=C.now, sc=C.sc;
  const names={pd:'Petit-déjeuner',dej:'Déjeuner',din:'Dîner'}, ics={pd:'',dej:'',din:''};
  const m=mealOfC(C,k), t=sc[k];
  const running=S.day.T[k]!=null&&S.day.E[k]==null;
  const c={meal:k,tone:'go',primary:true,ic:ics[k],title:names[k],when:running?'en cours':(now<t-5?'dans '+gap(t-now):'maintenant'),lines:[],html:'',btn:running?['tap|'+k,'J\'ai terminé']:['tap|'+k,'Je commence']};
  const P=prepMin(k,m,C.p,C.d), ph=!running&&mealPhase(now,t,P)==='prep'?'prep':'table';
  if(ph==='prep'){ c.over='En cuisine'; c.when='à table à '+fm(t); c.btn=['tap|'+k,'C\'est prêt, je passe à table']; }
  if(running){ c.tone='adjust'; c.lines.push('À table depuis <b>'+gap(now-S.day.T[k])+'</b>. '+((C.ctx.dur&&C.ctx.dur[k]>25)?'Prends ton temps, petites bouchées : manger lentement joue pour toi.':'Vise au moins 15 à 20 min, petites bouchées.')+' Appuie quand tu as fini.'); }
  if(m.type==='own'||m.type==='free'){
    c.lines.push(m.type==='free'?'<b>Repas libre cadré.</b> Ce que tu veux, où tu veux, sans culpabilité. Repère : ≈ '+nf(m.target.kcal*1.3)+' kcal, une vraie source de protéines, tu t\'arrêtes à satiété.':'<b>Repas hors système.</b> Repère : ≈ '+nf(m.target.kcal)+' kcal et '+nf(m.target.p)+' g de protéines.');
    if(m.type==='own') c.lines.push(k==='pd'?'Garde des protéines ('+[K.dietOK('egg',C.p)?'œufs':'',K.has(C.p,'milk')?'yaourt de soja':'skyr, fromage blanc'].filter(Boolean).join(', ')+') et évite le sucré seul : c\'est lui qui crée le creux de 11 h.':ownGuide(C.p));
    return c;
  }
  if(k==='din'&&(C.dm==='light'||C.dm==='minimal')){ c.tone='adjust'; c.title=C.dm==='light'?'Dîner allégé':'Dîner minimal'; c.why=dinWhy(C); }
  if(k==='din'&&C.dm==='boost'){ c.tone='boost'; c.title='Dîner de récupération'; }
  if(ph==='prep'){ c.title='Prépare ton '+c.title.charAt(0).toLowerCase()+c.title.slice(1); c.html=prepSteps(C,k,m,t,P); }
  const tst=running?'':tasteHTML(k,m,C.d,C.p); c.html+=groupedHTML(k,m,!!tst&&k!=='pd')+tst+macroHTML(m.mac)+(ph==='table'?tableTips(C,k,running):'');
  if(m.boost&&(m.boost.g||m.boost.protG)) c.lines.push((C.boosted?'Booster inclus : ':'Faim forte : ')+(m.boost.g?'+'+qty({food:m.boost.food,g:m.boost.g,role:'starch'}).replace(/<small>.*<\/small>/,'')+' de '+F[m.boost.food].n.toLowerCase():'')+(m.boost.g&&m.boost.protG?' et ':'')+(m.boost.protG?'protéine en portion pleine':'')+'.');
  if(k==='pd'&&m.kind==='oeufs'&&ph!=='prep') c.lines.push('<span class="sm muted">Smoothie : lait végétal, protéine, banane, myrtilles, lin. Le reste à côté.</span>');
  return c;
}
const windOf=p=>[15,30,60].includes(+p.wind)?+p.wind:60;
function windSteps(w,bed,dairyFree){
  const at=m=>'<b>'+fm(bed-m)+'</b>';
  if(w===15) return [at(15)+' · Écrans coupés, téléphone en charge hors de portée du lit. Lumière au minimum.','Chambre fraîche et sombre, puis au lit. C\'est le minimum : passe à 30 min dès que tu peux.'];
  if(w===30) return [at(30)+' · Écrans coupés, téléphone en charge hors de portée du lit. Lumière tamisée, chaude.',at(15)+' · Toilette, chambre fraîche (autour de 18 °C) et sombre. Quelques pages d\'un livre papier.'];
  return [at(60)+' · Écrans coupés : travail, messages et séries s\'arrêtent là. Téléphone en charge hors de portée du lit.',at(45)+' · Lumière tamisée, chaude, plus de plafonnier. Note en trois lignes ce qui t\'attend demain : ça sort de ta tête.',at(30)+' · Activité calme : livre papier, étirements doux, douche tiède.',at(10)+' · Chambre fraîche (autour de 18 °C), sombre et silencieuse. Au lit à '+fm(bed)+'.'];
}
function decide(C){
  const p=C.p, sc=C.sc, now=C.now, T=S.day.T, E=S.day.E, cards=[];
  const run=['pd','dej','din'].find(k=>T[k]!=null&&E[k]==null&&now-T[k]<90);
  if(now<sc.wake-30&&!T.pd&&!T.dej){ cards.push({tone:'sleep',primary:true,ic:'',title:'Tu dors encore',lines:['Réveil prévu à <b>'+fm(sc.wake)+'</b>. '+(sc.pdSkip?'Premier repas à '+fm(sc.dej)+'.':'Petit-déj à '+fm(sc.pd)+'.')]}); }
  else if(run){ cards.push(mealCard(C,run)); }
  else if(T.din!=null||C.mode==='skip'||now>=sc.L.skip){
    const sl=wakePlan(C).sleep, r=K.sleepRange(p.age);
    if(T.din==null&&!C.ctx.soiree) cards.push({tone:'sleep',primary:true,ic:'',title:preReg(C,'din')?'On commence demain':'Trop tard pour dîner',lines:preReg(C,'din')?['Ta journée est derrière toi, rien n\'est compté pour aujourd\'hui. Ce soir, tiens seulement ton heure de coucher : <b>'+fm(sc.bed)+'</b>.']:['Ton coucher est trop proche pour digérer un repas. Saute le dîner : tu dormiras mieux, et ton petit-déjeuner de demain reste celui du plan, sans rien rattraper.','Si la faim t\'empêche de dormir : '+(K.has(p,'milk')?'un yaourt de soja nature':'150 g de skyr nature')+', rien d\'autre.'],why:preReg(C,'din')?'':'Manger juste avant de dormir dégrade le sommeil. Un mauvais sommeil coûte plus cher demain qu\'un dîner sauté ce soir.'});
    else cards.push({tone:'sleep',primary:true,ic:'',title:C.ctx.soiree&&T.din==null?'Soirée en cours':'Dîner pris, soirée libre',lines:['Plus rien à manger ce soir. Retour au calme à <b>'+fm(sc.bed-windOf(p))+'</b> : lumière basse, écrans coupés.','Coucher prévu à <b>'+fm(sc.bed)+'</b>, soit <b>'+gap(sl)+'</b> de sommeil.'+(sl<r[0]*60?' C\'est sous le repère de '+r[0]+' h : avance ton coucher si tu peux.':'')]});
  }
  else if(!sc.pdSkip&&!sc.pdGone&&T.pd==null&&T.dej==null&&!preReg(C,'pd')){ cards.push(tooSoon(C,'pd')?deepCard(C,'pd'):mealCard(C,'pd')); }
  else if(T.dej==null&&!sc.dejGone&&!preReg(C,'dej')){
    if(tooSoon(C,'dej')) cards.push(Object.assign(deepCard(C,'dej',preReg(C,'pd')?'':sc.pdGone?'Petit-déj non pris : la fenêtre est passée. On ne rattrape pas, '+(sc.dejAdv?'le déjeuner est avancé.':'le déjeuner reste à son heure.'):(sc.pdSkip&&!sc.noPd?'Réveil tardif : pas de petit-déj aujourd\'hui.':'')),{why:'Entre deux repas, rien à grignoter : c\'est ce qui garde ta glycémie plate et ta concentration intacte.'}));
    else cards.push(mealCard(C,'dej'));
  }
  else if(T.dej==null&&sc.dejGone&&now<sc.din-90&&!preReg(C,'dej')){ const br=K.bridge(p); cards.push({tone:'adjust',primary:true,ic:'',title:'Déjeuner manqué : fais le pont',lines:['On ne rattrape pas un déjeuner à cette heure. Prends ce pont maintenant, puis <b>dîner complet à '+fm(sc.din)+'</b>.'],html:itemsHTML(br.items)+macroHTML(br.mac),why:'Un déjeuner tardif s\'empilerait sur le dîner. Le pont tient la faim sans décaler ta soirée.'}); }
  else {
    const snackOK=(C.col||sc.snackRoom||sc.snackMini)&&T.snack==null&&T.dej!=null&&now>=sc.snack-20&&now<=(C.col?sc.din-75:sc.snackMax);
    if(tooSoon(C,'din')&&!C.ctx.soiree){
      if(snackOK&&C.col){ cards.push({tone:'go',primary:true,ic:'',title:'Collation',when:'comprise dans ton plan',html:itemsHTML(C.col.items)+macroHTML(C.col.mac),btn:['tap|snack','Collation prise'],lines:['Tout dans un bol. Elle fait partie de ton total du jour : ne la saute pas.'],why:'Ta cible d\'énergie est élevée. Plutôt que des assiettes démesurées midi et soir, une quatrième prise garde des repas digestes.'}); }
      else if(snackOK){ const sport=C.boosted&&C.b.snack, it=sport?K.SNACK_SPORT(p):K.SNACK_STD(p); cards.push({tone:'go',primary:true,ic:'',title:sport?'Snack de sport':(sc.snackMini?'Snack mini, si faim réelle':'Snack, si faim réelle'),when:'optionnel',html:itemsHTML(it)+macroHTML(K.sum(it)),btn:['tap|snack','Snack pris'],lines:sport?['Prévu par ton booster du jour.']:['Pas faim ? Saute-le. Ce n\'est pas un repas, c\'est un signal de pause.']}); }
      else cards.push(deepCard(C,'din',T.snack!=null?'Snack pris.':''));
    } else if(C.ctx.soiree){
      cards.push({tone:'adjust',primary:true,ic:'',title:'Soirée prévue',lines:['<b>Avant de sortir</b> : un ancrage léger, '+(K.has(p,'milk')?'yaourt de soja nature + une pomme':'150 g de skyr + une pomme')+'. Tu arrives sans fringale.','<b>Sur place</b> : commence par la protéine et les légumes. Alcool : un verre d\'eau entre chaque verre.','<b>En rentrant</b> : rien de lourd. Demain, plan normal, sans compensation.'],btn:['tap|din','Soirée terminée'],why:'La soirée compte comme ton dîner. On ajuste avant, on ne punit pas après.'});
    } else cards.push(mealCard(C,'din'));
  }
  /* cartes secondaires */
  if(C.b){
    const b=C.b, s=C.ctx.sport;
    if(!C.boosted) cards.push({tone:'boost',ic:'',title:'Sport du jour',when:fm(pm(s.time)),lines:[b.note]});
    else { const L=[]; if(b.pre) L.push('<b>30 à 45 min avant</b> : '+(b.pre===120?'1 banane':'½ banane')+'.');
      ['dej','din'].forEach(k=>{ const m=C[k]; if(m.boost&&(m.boost.g||m.boost.protG)) L.push('<b>'+(k==='dej'?'Au déjeuner':'Au dîner')+'</b> : '+(m.boost.g?'+'+m.boost.cooked+' g cuit de '+F[m.boost.food].n.toLowerCase()+' (ta boîte BOOST, ou '+m.boost.g+' g '+(F[m.boost.food].b==='sec'?'sec':'cru')+' à cuire)':'')+(m.boost.g&&m.boost.protG?', ':'')+(m.boost.protG?'protéine +'+(m.boost.protG===55?'1 œuf':m.boost.protG+' g'):'')+'.'); });
      if(b.recov) L.push('<b>Dans l\'heure qui suit la séance</b> : '+(K.has(p,'milk')?'yaourt de soja nature 150 g':'skyr nature 150 g')+'.');
      if(b.snack) L.push('<b>Snack de sport</b> : 1 pomme + 10 amandes'+(C.col?', en plus de ta collation.':', à la place du snack habituel (½ pomme + 5 amandes).'));
      L.push('Eau : '+waterSportTxt(waterOf(C))+' Sel un peu plus généreux si tu transpires beaucoup.');
      cards.push({tone:'boost',ic:'',title:'Booster du jour : +'+nf(b.extra)+' kcal',when:fm(pm(s.time))+' · '+gap(s.dur),lines:L,why:'Dépense estimée de la séance : ≈ '+nf(b.net)+' kcal. On en remplace '+(p.goal==='prise'?'la totalité':'la part qui convient à ton objectif')+', surtout en glucides autour de l\'effort.'}); }
  }
  /* repas hors plan : une seule consigne à l'écran. Si la carte du dîner est affichée, elle la porte ; sinon une carte à part dit la même chose. */
  if(C.off&&C.off.meal==='dej'){ const dc=cards.find(c=>c.meal==='din');
    if(dc) dc.why=dinWhy(C);
    else if(T.din==null&&C.mode!=='skip') cards.push({tone:'adjust',ic:'',title:'Repas hors plan pris en compte',lines:[dinWhy(C)],why:'On ajuste le repas suivant, on ne saute rien et on ne « rattrape » pas le lendemain. Ce qui compte, c\'est la tendance sur 2 à 3 semaines.'}); }
  { const w=windOf(p), W=sc.bed-w;
    if(now>=sc.wake-10&&now<=sc.wake+90) cards.push({tone:'sleep',over:'Lumière du matin',ic:'',title:'Lumière du jour avant '+fm(sc.wake+60),lines:['<b>10 à 20 min dehors</b> dans l\'heure qui suit ton réveil, sans lunettes de soleil. Ciel couvert : compte 30 min.','Il fait encore nuit : allume fort à l\'intérieur, et sors dès que le jour est levé. Derrière une vitre, l\'effet est bien plus faible.'],why:(p.recal?'Tu es en recalage : c\'est ton meilleur allié. ':'')+'La lumière du matin avance l\'horloge interne : tu t\'endors plus facilement le soir. L\'effet est bien établi, les durées sont des repères.'});
    if(now>=W-45&&now<sc.bed+45&&!(C.ctx.soiree&&now<W)) cards.push({tone:'sleep',over:'Retour au calme',ic:'',title:now<W?'Retour au calme à '+fm(W):(now<sc.bed?'Retour au calme, maintenant':'Au lit'),when:w+' min avant le coucher',lines:now>=sc.bed?['Il est l\'heure de ton coucher. Écrans coupés, lumière éteinte : chaque quart d\'heure gagné ce soir se retrouve demain matin.']:windSteps(w,sc.bed),why:'La lumière vive et les écrans le soir retardent l\'endormissement. Une routine identique chaque soir donne au corps le signal que la journée est finie.'}); }
  if(p.caffeine&&now<sc.bed-540+120&&now>sc.wake) cards.push({tone:'sleep',over:'Caféine',ic:'',title:'Dernière caféine avant '+fm(sc.bed-540),lines:[now>sc.bed-540?'<b>C\'est passé.</b> À partir de maintenant : eau, tisane, décaféiné.':'Après, elle empiète sur ton sommeil même si tu t\'endors sans problème.'],why:'Repère prudent, calé sur ton coucher de ce soir. La sensibilité varie beaucoup d\'une personne à l\'autre.'});
  return cards;
}
/* prochain repas à prendre : le premier ni pris ni sauté ; aucun si un repas est en cours */
/* jour de l'inscription : un repas dont l'heure était déjà passée n'est ni pris ni sauté, l'app n'en sait rien (v2.06) */
function preReg(C,k){ if(S.since!==S.day.date||S.sinceT==null||S.day.T[k]!=null) return false;
  return k==='din'?C.mode==='skip'&&S.sinceT>C.sc.din+45:S.sinceT>C.sc[k]+45; }
function nextMeal(C){ const sc=C.sc, T=S.day.T, E=S.day.E;
  if(['pd','dej','din'].some(k=>T[k]!=null&&E[k]==null)) return null;
  const gone={pd:sc.pdSkip||sc.pdGone,dej:sc.dejGone,snack:!C.col||C.now>sc.din-75,din:C.mode==='skip'||C.ctx.soiree};
  return ['pd','dej','snack','din'].find(k=>T[k]==null&&!gone[k]&&!preReg(C,k))||null; }
/* saisie de l'heure réelle d'un repas, même après coup */
let _mt=null;
function mtForm(k){ const T=S.day.T, E=S.day.E, snack=k==='snack', v=x=>x==null?'':fm(x), now=nowMin();
  return '<div class="mt"><div class="mt-f"><div class="field"><label for="mtS">'+(snack?'Pris à':'Début')+'</label><input id="mtS" type="time" value="'+(_mtV?_mtV[0]:v(T[k]!=null?T[k]:now))+'"></div>'+(snack?'':'<div class="field"><label for="mtE">Fin</label><input id="mtE" type="time" value="'+(_mtV?_mtV[1]:v(E[k]))+'"></div>')+'</div>'+
    (snack?'':'<p class="sm muted" style="margin:8px 0 0">Laisse « Fin » vide si tu es encore à table.</p>')+
    (_mtErr?'<p class="sm" style="margin:8px 0 0;color:var(--rouge)">'+_mtErr+'</p>':'')+
    '<div class="row" style="gap:8px;margin-top:12px"><button class="btn sm pri" style="flex:1" data-a="mtsave|'+k+'">Enregistrer</button>'+(T[k]!=null?'<button class="btn sm" data-a="mtdel|'+k+'">Effacer</button>':'')+'<button class="btn sm ghost" data-a="mt|">Fermer</button></div></div>'; }
let _mtErr='', _mtV=null;
function mtSave(k){ const gs=id=>{ const e=document.getElementById(id); return e&&e.value?dayMin(pm(e.value)):null; }, s=gs('mtS'), e=k==='snack'?null:gs('mtE'), now=nowMin();
  _mtV=[(document.getElementById('mtS')||{}).value||'',(document.getElementById('mtE')||{}).value||'']; _mtErr=''; if(s==null){ _mtErr='Indique l\'heure de début.'; return; }
  if(s>now+5){ _mtErr='Cette heure n\'est pas encore passée.'; return; }
  if(e!=null&&e<=s){ _mtErr='La fin doit venir après le début.'; return; }
  if(e!=null&&e>now+5){ _mtErr='L\'heure de fin n\'est pas encore passée.'; return; }
  S.day.T[k]=s; if(k!=='snack'){ if(e!=null) S.day.E[k]=e; else delete S.day.E[k]; if(k==='dej') S.day.lb=!!S.day.ctx.sport; } _mt=null; _mtV=null; }
const startBy=(C,k,lim)=>{ const m=C.ctx.dur&&C.ctx.dur[k]; return m&&m>MEAL_D?' · tu mets en général '+gap(m)+' : commence avant <b>'+fm(lim-m)+'</b>':''; };
const MEAL_D=20;   // durée d'un repas, pour passer d'une heure limite de début à une heure limite de fin
function schedRow(C,k,label,sub){
  const sc=C.sc, T=S.day.T, E=S.day.E, now=C.now;
  const st=T[k]!=null?(E[k]!=null||k==='snack'?'done':'run'):'';
  let gone=false, note=sub;
  if(k==='pd'){ if(sc.pdSkip){ gone=true; note=sc.noPd?'pas de petit-déj dans ta formule':'réveil tardif : sauté'; } else if(sc.pdGone){ gone=true; note='heure limite dépassée : mieux vaut le sauter.'+(T.dej!=null?'':sc.dejAdv?' Déjeuner avancé à '+fm(sc.dejReco)+'.':' Déjeuner à '+fm(sc.dejReco)+', comme prévu.'); } else if(!st) note='à finir avant <b>'+fm(sc.pdStartMax+MEAL_D)+'</b>'+startBy(C,'pd',sc.pdStartMax+MEAL_D)+' · passé cette heure, on le saute'; }
  if(k==='dej'){ if(sc.dejGone&&!st){ gone=true; note='heure limite dépassée : mieux vaut le sauter. Un pont, puis dîner complet.'; } else if(!st) note=(sub?sub+' · ':'')+'à finir avant <b>'+fm(sc.dejHardMax+MEAL_D)+'</b>'+startBy(C,'dej',sc.dejHardMax+MEAL_D)+' · passé cette heure, on le saute'+(sc.dejStartMax+MEAL_D<sc.dejHardMax?' · fini après '+fm(sc.dejStartMax+MEAL_D)+' : dîner allégé':''); }
  if(k==='snack'&&C.col&&!st){ if(now>sc.din-75){ gone=true; note='trop près du dîner : on la saute, le dîner reste normal'; } else note='comprise dans ton plan · à prendre avant <b>'+fm(sc.din-75)+'</b>'; }
  else if(k==='snack'){ if(!sc.snackRoom&&!sc.snackMini&&!st){ gone=true; note='dîner trop proche : sauté'; } else if(!st) note=(sc.snackMini?'version mini':'optionnel')+' · jusqu\'à '+fm(sc.snackMax); }
  if(k==='din'){ if(!st){ if(C.ctx.soiree) note='soirée : compte comme dîner'; else if(C.mode==='skip'){ gone=true; note='heure limite dépassée : mieux vaut le sauter, ton sommeil passe avant.'; } else note=({base:'',boost:'récupération · ',light:'allégé · ',minimal:'minimal · '}[C.mode]||'')+(C.mode==='base'||C.mode==='boost'?'complet si fini avant <b>'+fm(sc.L.endFull)+'</b>'+startBy(C,'din',sc.L.endFull)+' · dernière limite <b>'+fm(sc.L.skip+MEAL_D)+'</b>, en version réduite':(C.mode==='light'?'à finir avant <b>'+fm(sc.L.light+MEAL_D)+'</b>'+startBy(C,'din',sc.L.light+MEAL_D)+' · plus tard, version minimale jusqu\'à <b>'+fm(sc.L.skip+MEAL_D)+'</b>, puis on le saute':'à finir avant <b>'+fm(sc.L.skip+MEAL_D)+'</b>'+startBy(C,'din',sc.L.skip+MEAL_D)+', sinon on le saute')); } }
  if(st==='run'){ const lim=k==='pd'?sc.pdStartMax+MEAL_D:(k==='dej'?sc.dejHardMax+MEAL_D:(k==='din'?sc.L.skip+MEAL_D:null)); note='en cours depuis '+gap(now-T[k])+' · appuie à la fin'+(lim!=null?(now>lim?' · heure limite dépassée, termine maintenant':' · à finir avant <b>'+fm(lim)+'</b>'):''); }
  if(st==='done'&&k!=='snack'&&E[k]!=null) note=gap(E[k]-T[k])+' à table'+(E[k]-T[k]<10?' · trop vite : vise 15 à 20 min':'');
  if(st==='done'&&k==='snack') note='pris à '+fm(T[k]);
  /* ce que pèse le repas dans la journée : dit en clair quand il saute, rappelé tant qu'il reste à prendre */
  const unk=!st&&!(k==='pd'&&sc.pdSkip)&&preReg(C,k); if(unk){ gone=false; note='avant ton inscription : rien n\'est compté'; }
  const mk=unk||(k==='pd'&&sc.noPd)?null:(k==='snack'?C.col:(k==='pd'?C.base.pd:(k==='dej'?C.dej:C.dinShown))), mkc=mk?((mk.mode&&!gone&&mk.mac&&mk.mac.kcal)||(mk.target&&mk.target.kcal)||(mk.mac&&mk.mac.kcal)||0):0,   // dîner allégé ou minimal : on affiche ce qui est réellement servi
  kc=Math.round(mkc/10)*10, pc=kc&&C.kcal?Math.round(kc/C.kcal*100):0;
  let cost='';
  if(kc&&pc){ if(gone) cost='<span class="cost lost">−'+nf(kc)+' kcal, soit '+pc+' % de l\'énergie de ta journée. On ne compense pas.</span>';
    else if((S.day.adj||{})[k]==null&&C.off&&C.off.meal===k&&C.off.est){ cost='<span class="cost'+(st==='done'?' got':'')+'">hors plan · environ '+nf(C.off.est)+' kcal · '+Math.round(C.off.est/C.kcal*100)+' % de ta journée</span><span class="cost">estimation '+(C.ctx.off.kcal?'du coach':'d\'après la taille déclarée')+', au lieu de '+nf(kc)+' kcal prévues</span>'; }
    else { const ad=(S.day.adj||{})[k];
      cost=ad!=null&&S.day.T[k]!=null?'<span class="cost got">environ '+nf(ad)+' kcal · '+Math.round(ad/C.kcal*100)+' % de ta journée</span><span class="cost">au lieu de '+nf(kc)+' kcal prévues · corrigé avec le coach. On ne compense pas.</span>'
        :'<span class="cost'+(st==='done'?' got':'')+'">'+nf(kc)+' kcal · '+pc+' % de ta journée</span>'; } }
  if(k==='snack'&&!C.col&&!gone&&!unk) cost='<span class="cost">en option, en plus des repas de ton plan</span>';
  const nx=!st&&!gone&&nextMeal(C)===k, state=st==='done'?'done':(st==='run'?'run':(unk?'unk':gone?'gone':(nx?(now>sc[k]+10?'late':'next'):'')));
  const word={done:'pris',run:'en cours',gone:'sauté',unk:'non renseigné',next:'prochain',late:'en retard'}[state]||'';
  return '<div class="sched'+(gone?' gone':'')+(state?' is-'+state:'')+'"><div class="t">'+fm(sc[k])+'</div><div class="d"><b>'+label+'</b>'+(word?'<i class="st '+state+'">'+word+'</i>':'')+'<small>'+note+'</small>'+cost+'</div><button class="chk '+(st||(state==='late'||state==='next'?state:''))+'" data-a="tap|'+k+'" aria-label="'+label+(word?', '+word:'')+'">'+(st==='done'?'<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>':'')+'</button>'+
    ((k==='pd'&&sc.noPd)||(k==='din'&&C.ctx.soiree)||(!st&&!gone&&_mt!==k&&sc[k]>now+60)?'':(_mt===k?mtForm(k):'<a href="#" class="mt-l" data-a="mt|'+k+'">'+(st?'Modifier l\'heure':(k==='snack'?'Déjà pris ? Saisir l\'heure':'Déjà mangé ? Saisir l\'heure'))+'</a>'))+'</div>';
}
/* ---------- coach en langage naturel : le message et le plan du jour partent vers le service intermédiaire, jamais de clé ici ---------- */
let _coachDraft='', _coachBusy=false, _coachErr='';
/* ---------- voix : dictée par le navigateur quand il la propose, lecture de la réponse par la synthèse de l'appareil. Aucun son ne passe par le service du coach. ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition||null, READ_ALOUD=false, TTS=READ_ALOUD&&('speechSynthesis' in window)&&('SpeechSynthesisUtterance' in window);   // lecture à voix haute désactivée (voix du téléphone jugée trop robotique) : le code reste prêt pour une voix naturelle
let _rec=null, _listening=false, _micHint='', _saying=-1;
function coachMic(){
  if(_listening){ try{ _rec.stop(); }catch(e){} return; }
  if(!SR){ _micHint='Ici, la dictée passe par ton clavier : touche le champ, puis le micro en bas du clavier.'; render(); return; }
  const base=_coachDraft?_coachDraft.replace(/\s+$/,'')+' ':'';
  try{
    _rec=new SR(); _rec.lang='fr-FR'; _rec.interimResults=true; _rec.continuous=false; _rec.maxAlternatives=1;
    _rec.onresult=ev=>{ let t=''; for(let i=0;i<ev.results.length;i++) t+=ev.results[i][0].transcript; _coachDraft=(base+t).slice(0,600); const el=document.getElementById('coachIn'); if(el) el.value=_coachDraft; };
    _rec.onerror=ev=>{ _micHint=ev.error==='not-allowed'||ev.error==='service-not-allowed'?'Micro refusé. Autorise-le pour ce site dans les réglages du navigateur, ou utilise le micro de ton clavier.':(ev.error==='no-speech'?'Je n\'ai rien entendu. Réessaie, ou utilise le micro de ton clavier.':'La dictée n\'est pas disponible ici. Touche le champ, puis le micro en bas de ton clavier.'); };
    _rec.onend=()=>{ _listening=false; render(); };
    _micHint=''; _listening=true; _rec.start(); render();
  }catch(e){ _listening=false; _micHint='La dictée n\'est pas disponible ici. Touche le champ, puis le micro en bas de ton clavier.'; render(); }
}
/* meilleure voix française de l'appareil : les voix « premium » ou « améliorées » d'abord, puis les voix connues, jamais les voix fantaisie */
let _voices=[];
function loadVoices(){ try{ _voices=(speechSynthesis.getVoices()||[]).filter(v=>/^fr/i.test(v.lang)); }catch(e){} }
if(TTS){ loadVoices(); try{ speechSynthesis.addEventListener('voiceschanged',loadVoices); }catch(e){} }
function bestVoice(){
  if(!_voices.length) loadVoices();
  const sc=v=>{ const n=(v.name||'').toLowerCase(); let x=0;
    if(/premium|enhanced|amélior|neural|natural|siri/.test(n)) x+=50;
    if(/aud?rey|aurélie|aurelie|amélie|amelie|thomas|marie|google français/.test(n)) x+=20;
    if(/compact|eloquence|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|jacques/.test(n)) x-=40;
    if(v.lang==='fr-FR') x+=10; if(v.localService) x+=2; return x; };
  return _voices.slice().sort((a,b)=>sc(b)-sc(a))[0]||null;
}
let _utt=null, _sayT=null;
function sayStop(){ clearInterval(_sayT); _sayT=null; _utt=null; _saying=-1; try{ speechSynthesis.cancel(); }catch(e){} }
function coachSay(i){
  if(!TTS) return; const th=S.day.coach||[], m=th[i], was=_saying;
  if(was>=0||speechSynthesis.speaking||speechSynthesis.pending) sayStop();
  if(was===i||!m){ render(); return; }
  const u=new SpeechSynthesisUtterance(m.content.replace(/\*\*|__|[#`]/g,'').replace(/\s*\n+\s*/g,'. ').replace(/\.\s*\./g,'.')); u.lang='fr-FR'; u.rate=1; u.pitch=1;
  const v=bestVoice(); if(v){ u.voice=v; u.lang=v.lang; }
  const done=()=>{ if(_utt===u){ clearInterval(_sayT); _sayT=null; _utt=null; _saying=-1; render(); } };
  u.onend=done; u.onerror=done;
  _utt=u; _saying=i;                                             // la référence gardée évite que le navigateur oublie la lecture en cours
  try{ speechSynthesis.speak(u); }catch(e){ done(); return; }      // tout de suite, dans le geste de l'utilisateur : iOS refuse une lecture lancée plus tard
  let idle=0; _sayT=setInterval(()=>{ if(_utt!==u){ return; } if(!speechSynthesis.speaking&&!speechSynthesis.pending){ if(++idle>=3) done(); } else idle=0; },500);
  render();
}
if(TTS){ try{ window.addEventListener('pagehide',()=>{ try{ speechSynthesis.cancel(); }catch(e){} }); }catch(e){} }
function coachUrl(){ return S.coachOff?'':(CFG.coachUrl||S.coachUrl||'').replace(/\/+$/,''); }
function coachSetup(){
  try{ const q=new URLSearchParams(location.search).get('coach'); if(q==null) return;
    if(q==='off'){ S.coachUrl=''; S.coachOff=true; save(); return; }
    if(q==='on'){ S.coachOff=false; save(); return; }
    const u=new URL(q); if(u.protocol==='https:'&&/(^|\.)workers\.dev$/.test(u.hostname)){ S.coachUrl=u.origin; S.coachOff=false; save(); }
  }catch(e){}
}
function coachContext(C){
  const p=C.p, T=C.base.T, sc=C.sc, t=S.day.T, L=[];
  const line=(nm,m,k)=>{ if(!m) return; const st=t[k]!=null?' [déjà pris à '+fm(t[k])+']':k!=='col'&&preReg(C,k)?' [avant son inscription dans l\'app aujourd\'hui : non renseigné, ne le compte ni comme pris ni comme sauté]':' [prévu à '+fm(sc[k==='col'?'snack':k])+']';
    if(m.type!=='ks'){ L.push(nm+st+' : '+(m.type==='free'?'repas libre':'hors système')+', repère ≈ '+nf(m.target.kcal)+' kcal'); return; }
    L.push(nm+st+' : '+m.items.map(i=>F[i.food].n+' '+qty(i).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).join(' ; ')+' (≈ '+nf(m.mac.kcal)+' kcal, '+nf(m.mac.p)+' g de protéines)'); };
  L.push('Heure actuelle : '+fm(C.now)+'. Coucher prévu : '+fm(sc.bed)+'. Lever prévu demain : '+wakePlan(C).w+'. Dîner complet possible jusqu\'à '+fm(sc.L.full)+'.');
  L.push('Profil : '+(p.sex==='f'?'femme':'homme')+', '+p.age+' ans, '+p.height+' cm, '+p.weight+' kg, poids visé '+T.ref+' kg. Objectif : '+({perte:'perdre du gras',maintien:'maintenir',prise:'prendre du muscle'})[p.goal]+'. Régime : '+({omni:'tout',noporc:'sans porc',pesc:'sans viande',vege:'végétarien'})[p.diet||'omni']+((p.allergies||[]).length?'. Allergies : '+p.allergies.join(', '):'')+'.');
  L.push('Cible du jour : '+nf(C.kcal)+' kcal'+(C.boosted?' (booster de sport inclus)':' (hors sport)')+', protéines '+T.p+' g.');
  line('Petit-déjeuner',C.base.pd,'pd'); line('Déjeuner',C.dej,'dej'); if(C.col) line('Collation',C.col,'col'); line('Dîner ('+({base:'normal',light:'version allégée',minimal:'version minimale',boost:'récupération après sport',skip:'trop tard pour dîner',done:'déjà pris',soiree:'soirée prévue'}[C.mode]||'normal')+')',C.dinShown,'din');
  if(C.mode!=='done') L.push('Consigne du dîner affichée en ce moment dans l\'app : '+({base:'dîner normal',boost:'dîner de récupération complet',light:'dîner allégé',minimal:'dîner minimal',skip:'pas de dîner, trop tard',soiree:'soirée'}[C.mode])+'. '+dinWhy(C));
  [['Déjeuner',C.dej,'dej'],['Dîner',C.dinShown,'din']].forEach(x=>{ if(t[x[2]]==null){ const tx=tasteText(x[2],x[1],C.d,p); if(tx) L.push('Assaisonnement affiché, '+x[0].toLowerCase()+' (huile comprise dans le total) : '+tx+'.'); } });
  if(!C.col) L.push('Snack optionnel : ½ pomme + 5 amandes'+(t.snack!=null?' [pris]':'')+'.');
  const sp=C.ctx.sport; L.push(sp?'Sport déclaré aujourd\'hui : '+K.SPORT_FR[sp.type]+', '+sp.dur+' min, intensité '+K.INT_FR[sp.int]+', à '+sp.time+(C.boosted?'. Booster : +'+nf(C.b.extra)+' kcal.':'. Séance légère, pas de booster.'):'Aucun sport déclaré aujourd\'hui.');
  { const w=waterOf(C); L.push('Eau affichée dans l\'app : environ '+vol(w.total)+' de boissons aujourd\'hui ('+w.slots.filter(x=>x.ml).map(x=>WAT_N[x.k].toLowerCase()+' '+x.ml+' ml').join(', ')+(w.sport?', séance + '+vol(w.sport.extra):'')+'), presque rien dans les 2 h avant le coucher, sans rattrapage.'); }
  if(C.ctx.off) L.push('Repas hors plan déjà déclaré : '+(C.ctx.off.meal==='dej'?'ce midi':'ce soir')+', taille '+K.OFF_SIZE[C.ctx.off.size].n.toLowerCase()+(C.off?', estimation affichée ≈ '+nf(C.off.est)+' kcal':'')+'.');
  Object.keys(S.day.adj||{}).forEach(k=>{ if(MEAL_FR[k]) L.push('Correction déjà enregistrée : '+MEAL_FR[k]+' pris en partie, environ '+nf(S.day.adj[k])+' kcal réellement mangées.'); });
  if(p.recal) L.push('Recalage du sommeil en cours, calé sur les heures réelles : ce soir coucher '+C.ctx.bed+', demain lever '+wakePlan(C).w+', cible '+p.recal.bed+' / '+p.recal.wake+'.');
  if(C.ctx.soiree) L.push('Soirée ou repas social prévu ce soir.');
  L.push('Réglages du profil : objectif '+p.goal+(p.goal==='perte'?', rythme '+(p.pace||'cible'):'')+', journées '+(p.activity||'assis')+', réveil habituel '+p.wake+', coucher habituel '+p.bed+'. Protéines du plan (identifiants) : '+Object.keys(K.PROT).filter(id=>K.dietOK(id,Object.assign({},p,{dislikes:[]}))).join(', ')+'. Retirées par l\'utilisateur : '+((p.dislikes||[]).join(', ')||'aucune')+'.');
  if(C.ctx.dinForce) L.push('Dîner déjà fixé en version '+({normal:'normale',light:'allégée',minimal:'minimale'}[C.ctx.dinForce])+' sur décision du coach.');
  L.push('Système : '+K.SYSTEMS[p.system].n+'. Batch de '+S.batch.days+' jours.');
  try{ const ds=Object.keys(S.log||{}).filter(d=>d<S.day.date).sort().slice(-7); if(ds.length) L.push('Jours précédents (date : repas du plan pris, repas hors plan, repas remplacés) : '+ds.map(d=>{ const x=S.log[d]||{}; return d.slice(5)+' : '+(x.meals==null?'non renseigné':x.meals)+', '+(x.off||0)+', '+(x.sw||0); }).join(' ; ')+'.'); }catch(e){}
  return L.join('\n').slice(0,6500);
}
/* ---------- décision du coach applicable d'un bouton : seules des valeurs connues passent ---------- */
const HHMM=/^([01]\d|2[0-3]):[0-5]\d$/;
function coachAct(a){ if(!a||typeof a!=='object') return null; const o={};
  if(a.off&&(a.off.meal==='dej'||a.off.meal==='din')&&K.OFF_SIZE[a.off.size]) { o.off={meal:a.off.meal,size:a.off.size}; if(Number.isFinite(a.off.kcal)&&a.off.kcal>=50&&a.off.kcal<=4000) o.off.kcal=Math.round(a.off.kcal/10)*10; }
  if((a.dinner==='normal'||a.dinner==='light'||a.dinner==='minimal')&&!(o.off&&o.off.meal==='din')) o.dinner=a.dinner;
  if(a.fix&&['pd','dej','din'].indexOf(a.fix.meal)>=0&&Number.isFinite(a.fix.kcal)&&a.fix.kcal>=0&&a.fix.kcal<=2500) o.fix={meal:a.fix.meal,kcal:Math.round(a.fix.kcal/10)*10};
  if(a.times&&typeof a.times==='object'){ const t={}; ['pd','dej','snack','din'].forEach(k=>{ const x=a.times[k]; if(x&&HHMM.test(x.start||'')) t[k]={start:x.start,end:k!=='snack'&&HHMM.test(x.end||'')?x.end:null}; }); if(Object.keys(t).length) o.times=t; }
  if(Array.isArray(a.untake)){ const u=a.untake.filter(k=>['pd','dej','snack','din'].indexOf(k)>=0&&!(o.times&&o.times[k])); if(u.length) o.untake=u; }
  if(a.day&&typeof a.day==='object'){ const d={}, x=a.day; ['wake','bed','bedPrev'].forEach(k=>{ if(HHMM.test(x[k]||'')) d[k]=x[k]; });
    if(['peu','n','forte'].indexOf(x.faim)>=0) d.faim=x.faim; if(typeof x.soiree==='boolean') d.soiree=x.soiree;
    if(x.sport===false) d.sport=false; else if(x.sport&&K.SPORT_FR[x.sport.type]) d.sport={type:x.sport.type,dur:Math.min(240,Math.max(15,Math.round(+x.sport.dur||60))),int:K.INT_FR[x.sport.int]?x.sport.int:'mod',time:HHMM.test(x.sport.time||'')?x.sport.time:'18:00'};
    if(Object.keys(d).length) o.day=d; }
  if(a.profile&&typeof a.profile==='object'){ const q={}, x=a.profile;
    if(Number.isFinite(x.weight)&&x.weight>=40&&x.weight<=220) q.weight=Math.round(x.weight*10)/10; if(Number.isFinite(x.ref)&&x.ref>=40&&x.ref<=220) q.ref=Math.round(x.ref*10)/10;
    if(['perte','maintien','prise'].indexOf(x.goal)>=0) q.goal=x.goal; if(K.PACE[x.pace]) q.pace=x.pace; if(['assis','actif','physique'].indexOf(x.activity)>=0) q.activity=x.activity;
    if(HHMM.test(x.wake||'')) q.wake=x.wake; if(HHMM.test(x.bed||'')) q.bed=x.bed;
    ['remove','restore'].forEach(k=>{ if(Array.isArray(x[k])){ const l=x[k].filter(id=>K.PROT[id]); if(l.length) q[k]=l; } });
    if(Object.keys(q).length) o.profile=q; }
  return Object.keys(o).length?o:null; }
const MEAL_FR={pd:'petit-déjeuner',dej:'déjeuner',snack:'snack',din:'dîner'};
function actLabel(a){ const t=[]; if(a.off) t.push((a.off.meal==='dej'?'déjeuner':'dîner')+' hors plan, '+K.OFF_SIZE[a.off.size].n.toLowerCase()+(a.off.kcal?' (≈ '+nf(a.off.kcal)+' kcal)':'')); if(a.dinner) t.push('dîner '+({normal:'normal',light:'allégé',minimal:'minimal'}[a.dinner])+' ce soir'); if(a.fix) t.push(MEAL_FR[a.fix.meal]+' corrigé à environ '+nf(a.fix.kcal)+' kcal');
  if(a.times) Object.keys(a.times).forEach(k=>t.push(MEAL_FR[k]+' pris à '+a.times[k].start+(a.times[k].end?', fini à '+a.times[k].end:'')));
  if(a.untake) a.untake.forEach(k=>t.push(MEAL_FR[k]+' remis à « pas encore pris »'));
  if(a.day){ const d=a.day; if(d.bedPrev) t.push('couché hier à '+d.bedPrev); if(d.wake) t.push('levé à '+d.wake); if(d.bed) t.push('coucher prévu à '+d.bed); if(d.faim) t.push('faim '+({peu:'faible',n:'normale',forte:'forte'})[d.faim]); if(d.soiree!=null) t.push(d.soiree?'soirée ce soir':'pas de soirée ce soir'); if(d.sport===false) t.push('pas de sport aujourd\'hui'); else if(d.sport) t.push(K.SPORT_FR[d.sport.type].split(' (')[0].toLowerCase()+' '+gap(d.sport.dur)+' à '+d.sport.time); }
  if(a.profile){ const q=a.profile; if(q.weight) t.push('profil : poids '+String(q.weight).replace('.',',')+' kg'); if(q.goal) t.push('profil : objectif « '+({perte:'perdre du gras',maintien:'maintenir',prise:'prendre du muscle'})[q.goal]+' »'); if(q.ref) t.push('profil : poids visé '+String(q.ref).replace('.',',')+' kg'); if(q.pace) t.push('profil : rythme « '+K.PACE[q.pace].n.toLowerCase()+' »'); if(q.activity) t.push('profil : journées '+({assis:'assises',actif:'actives',physique:'physiques'})[q.activity]); if(q.wake) t.push('profil : réveil habituel '+q.wake); if(q.bed) t.push('profil : coucher habituel '+q.bed); if(q.remove) t.push('profil : sans '+q.remove.map(id=>F[id].n.toLowerCase()).join(', ')); if(q.restore) t.push('profil : de nouveau '+q.restore.map(id=>F[id].n.toLowerCase()).join(', ')); }
  return t.join(' · '); }
function profAfter(q){ const d=Object.assign(obDefaults(),JSON.parse(JSON.stringify(S.profile)),{batchDays:S.batch.days,batchDay:(S.batch.start+(S.batch.same?0:6))%7,batchSame:S.batch.same||0}); if(!d.sport) d.sport={type:'',dur:60,int:'mod',n:0}; { const r=S.profile.recal; d.recalOn=!!r; d.recalWake=r?r.wake:''; d.recalEvery=r?recalEvery(r):1; delete d.recal; }
  ['weight','goal','pace','activity','wake','bed'].forEach(k=>{ if(q[k]!=null) d[k]=q[k]; }); if(q.ref!=null) d.ref=q.ref; else if(q.goal&&q.goal!==S.profile.goal) d.ref='';
  d.dislikes=(d.dislikes||[]).filter(id=>!(q.restore||[]).includes(id)).concat((q.remove||[]).filter(id=>!(d.dislikes||[]).includes(id)));
  const keep=S.ob.d; S.ob.d=d; let p=null, err=''; try{ if(!bodyOK(d)) err='ce poids sort des bornes de l\'app'; else if(!goalOK(d)) err='le poids visé ne colle pas avec cet objectif'; else { p=draftProfile(); if(p.coverage!=='soir'&&!K.allowed(p,'lunch').length||p.coverage!=='midi'&&!K.allowed(p,'dinner').length){ p=null; err='il ne resterait plus de protéine pour un de tes repas'; } } }catch(e){ err='réglage impossible'; p=null; } S.ob.d=keep; return {p,err}; }
function actCurrent(a){ const c=S.day.ctx, T=S.day.T, E=S.day.E; return (!a.off||(c.off&&c.off.meal===a.off.meal&&c.off.size===a.off.size&&(a.off.kcal==null||c.off.kcal===a.off.kcal)))&&(!a.dinner||c.dinForce===a.dinner||(a.dinner==='normal'&&!a.off&&!c.dinForce&&['base','boost'].includes(compute().mode)))&&(!a.fix||(S.day.adj||{})[a.fix.meal]===a.fix.kcal)
  &&(!a.times||Object.keys(a.times).every(k=>T[k]===dayMin(pm(a.times[k].start))&&(a.times[k].end==null||E[k]===dayMin(pm(a.times[k].end)))))&&(!a.untake||a.untake.every(k=>T[k]==null))
  &&(!a.day||Object.keys(a.day).every(k=>k==='sport'?(a.day.sport===false?!c.sport:JSON.stringify(c.sport)===JSON.stringify(a.day.sport)):c[k]===a.day[k]))
  &&(!a.profile||(['weight','ref','goal','pace','activity','wake','bed'].every(k=>a.profile[k]==null||S.profile[k]===a.profile[k])&&(a.profile.remove||[]).every(id=>(S.profile.dislikes||[]).includes(id))&&(a.profile.restore||[]).every(id=>!(S.profile.dislikes||[]).includes(id)))); }
/* demande de JC : tout ce qui touche la journée s'applique dès la réponse du coach, avec « Annuler ». Seul le profil, qui recalcule tout le plan, reste à valider. */
const actAuto=a=>!a.profile&&(!a.fix||S.day.T[a.fix.meal]!=null);
/* repas hors plan déclaré après coup, sans heure : on retient l'heure prévue, pas celle de la déclaration (sinon l'app croit à un repas tardif) */
function offStamp(k){ const sc=compute().sc, now=nowMin(), t=Math.round(Math.min(now,k==='dej'?sc.dejReco:sc.dinPlan)); S.day.T[k]=t; S.day.E[k]=t+15; return t; }
function coachApply(i,undo){
  const m=(S.day.coach||[])[i], D=S.day; if(!m||!m.act) return; const a=m.act;
  if(undo){ if(!m.prev) return; const P=JSON.parse(m.prev); D.T=P.T; D.E=P.E; D.ctx=P.ctx; D.adj=P.adj; D.lb=P.lb; D.rhOk=P.rhOk; if(P.profile){ S.profile=P.profile; D.swap=P.swap; } delete m.prev; m.done=0; S.notice=null; return; }
  if(a.times){ const fut=Object.keys(a.times).filter(k=>dayMin(pm(a.times[k].start))>nowMin()+5); if(fut.length){ S.notice='Rien n\'a été modifié : '+fut.map(k=>MEAL_FR[k]+' à '+a.times[k].start).join(', ')+', cette heure n\'est pas encore passée.'; m.act=null; return; } }
  let np=null; if(a.profile){ const r=profAfter(a.profile); if(!r.p){ S.notice='Changement de profil non appliqué : '+r.err+'. Rien n\'a été modifié.'; return; } np=r.p; }
  m.prev=JSON.stringify(Object.assign({T:D.T,E:D.E,ctx:D.ctx,adj:D.adj||{},lb:D.lb,rhOk:D.rhOk},np?{profile:S.profile,swap:D.swap||{}}:{})); const c=D.ctx, now=nowMin(); let est=null;
  if(np){ const old=S.profile; S.profile=np; if(old.wake!==np.wake&&c.wake===old.wake) c.wake=np.wake; if(old.bed!==np.bed&&c.bed===old.bed) c.bed=np.bed; if(a.profile.remove||a.profile.restore) D.swap={}; }
  if(a.off){ const k=a.off.meal; c.off=Object.assign({},a.off); delete c.dinForce; if(D.T[k]==null) est=offStamp(k); }
  m.est=est!=null&&!(a.times&&a.times[a.off.meal])?fm(est):null;
  if(a.day&&a.day.faim&&c.dinForce==='normal') delete c.dinForce;
  if(a.dinner) c.dinForce=a.dinner;
  if(a.fix){ D.adj=D.adj||{}; D.adj[a.fix.meal]=a.fix.kcal; }
  if(a.day){ const d=a.day; ['wake','bed','bedPrev','faim','soiree'].forEach(k=>{ if(d[k]!=null) c[k]=d[k]; }); if(d.sport===false) c.sport=null; else if(d.sport) c.sport=Object.assign({},d.sport); if(d.wake||d.bed||d.bedPrev) D.rhOk=1; }
  if(a.untake) a.untake.forEach(k=>{ delete D.T[k]; delete D.E[k]; if(D.adj) delete D.adj[k]; });
  if(a.times) Object.keys(a.times).forEach(k=>{ const x=a.times[k], st=dayMin(pm(x.start)), en=x.end?dayMin(pm(x.end)):null; if(st>now+5) return; D.T[k]=st; if(k!=='snack'){ if(en!=null&&en>st&&en<=now+5) D.E[k]=en; else if(en==null&&D.E[k]!=null&&D.E[k]>st){} else delete D.E[k]; if(k==='dej') D.lb=!!c.sport; } });
  (D.coach||[]).forEach((x,j)=>{ if(j!==i&&x.done){ x.done=0; delete x.prev; } });
  m.done=1; S.notice=(a.profile?'C\'est appliqué : ':'Ta journée est à jour : ')+actLabel(a)+'. '+(a.off?'L\'écart est compté dans ton Suivi.'+(m.est?' Heure du repas supposée : '+m.est+'. Corrige-la dans « Tes horaires » si besoin.':''):'')+(a.profile?'Ton plan est recalculé'+(a.profile.goal&&S.profile.goal!=='maintien'?', poids visé '+String(S.profile.ref).replace('.',',')+' kg':'')+'.':'');
}
function actHTML(m,i){ if(!m.act) return ''; const a=m.act;
  if(m.done) return '<p class="sm" style="margin:-2px 0 8px"><b>Appliqué à ta journée</b> <span class="muted">· '+actLabel(a)+(m.est?', heure supposée '+m.est:'')+'</span> · <a href="#" data-a="coachapply|'+i+'|undo">Annuler</a></p>';
  if(actCurrent(a)) return '<p class="sm muted" style="margin:-2px 0 8px">Déjà pris en compte dans ta journée.</p>';
  return '<div class="act-ask"><p class="sm"><b>À valider.</b> '+actLabel(a)[0].toUpperCase()+actLabel(a).slice(1)+'. Rien n\'est changé tant que tu n\'as pas validé.</p><button class="btn pri block" data-a="coachapply|'+i+'">'+(a.profile?'Appliquer à mon profil':'Appliquer à ma journée')+'</button></div>'; }
function coachCard(C){
  if(!coachUrl()) return '';
  const th=S.day.coach||[], left=S.day.coachLeft, cm=S.coachMonth&&S.coachMonth.m===new Date().toISOString().slice(0,7)?S.coachMonth.left:null;
  return '<div class="card tight" id="coach"><div class="row between" style="align-items:baseline"><h2 style="margin:0">'+((S.day.coach||[]).length?'Conversation du jour':'Ton message')+'</h2>'+(cm===0?'<span class="sm muted">Plafond du mois atteint</span>':left!=null?'<span class="sm muted" style="text-align:right">'+left+' restant'+(left>1?'s':'')+' aujourd\'hui'+(cm!=null?' · '+cm+' ce mois':'')+'</span>':'')+'</div>'+
    '<p class="sm muted" style="margin:6px 0 10px">Un imprévu ? Dis-le ou écris-le, comme tu le dirais à un coach : « J\'ai mangé un bo bun ce midi, ça change mon dîner ? »</p>'+
    (()=>{ if(!th.length) return ''; const v=S.day.coachView||'last', n=Math.ceil(th.length/2), from=v==='all'?0:Math.max(0,th.length-2);
      const msg=(m,i)=>'<div class="'+(m.role==='user'?'banner':'why')+'" style="margin:8px 0;white-space:pre-wrap">'+(m.role==='user'?'<span></span><div>':'')+esc(m.role==='user'?m.content:m.content.replace(/\*\*|__|^#+\s*/gm,''))+(m.role==='user'?'</div>':'')+'</div>'+(m.role!=='user'?actHTML(m,i):'')+(m.role!=='user'&&TTS?'<p style="margin:-2px 0 8px"><a href="#" class="sm" data-a="coachsay|'+i+'">'+(_saying===i?'Arrêter la lecture':'Écouter la réponse')+'</a></p>':'');
      if(v==='min') return '<p class="sm" style="margin:0 0 10px"><a href="#" data-a="coachview|last">Afficher la conversation du jour</a> <span class="muted">· '+n+' échange'+(n>1?'s':'')+'</span></p>';
      return (from>0?'<p class="sm" style="margin:0 0 4px"><a href="#" data-a="coachview|all">Voir les '+(n-1)+' échange'+(n-1>1?'s':'')+' précédent'+(n-1>1?'s':'')+'</a></p>':'')+th.map((m,i)=>i<from?'':msg(m,i)).join('')+
        '<p class="sm" style="margin:0 0 6px">'+(v==='all'&&n>1?'<a href="#" data-a="coachview|last">Ne garder que le dernier échange</a> · ':'')+'<a href="#" data-a="coachview|min">Réduire la conversation</a></p>'; })()+
    (_coachErr?'<div class="banner warn"><span></span><div>'+esc(_coachErr)+'</div></div>':'')+
    '<div class="field" style="margin:10px 0 8px"><textarea id="coachIn" rows="3" maxlength="600" placeholder="'+(_listening?'Je t\'écoute…':'Ton message')+'" style="width:100%;font:inherit;padding:12px;border:1px solid var(--line);border-radius:10px;background:transparent;color:inherit;resize:vertical"'+(_coachBusy?' disabled':'')+'>'+esc(_coachDraft)+'</textarea></div>'+
    '<div class="row" style="gap:8px"><button class="btn" style="flex:1" data-a="coachmic"'+(_coachBusy?' disabled':'')+'>'+(_listening?'Terminer':'Parler')+'</button><button class="btn pri" style="flex:1" data-a="coach"'+(_coachBusy?' disabled':'')+'>'+(_coachBusy?'Le coach réfléchit…':'Envoyer')+'</button></div>'+
    (_micHint?'<p class="sm" style="margin:8px 0 0">'+_micHint+'</p>':'')+
    '<p class="sm muted" style="margin:10px 0 0">Ton message et ton plan du jour sont envoyés au service du coach pour répondre. Ni ton prénom ni ton suivi ne partent. Ta voix n\'y va jamais : elle est transcrite par ton téléphone ou ton navigateur, seul le texte est envoyé. Le coach ajuste ton plan, il ne donne pas d\'avis médical.</p></div>';
}
/* onglet Coach : la conversation a sa place à elle, le plan du jour reste sur Maintenant */
const COACH_Q=['J\'ai mangé dehors ce midi, voilà ce que j\'ai pris : ','Je n\'ai pas faim ce soir, je fais quoi ?','Je me suis levé tard, comment je cale mes repas ?','Je fais du sport plus tard que prévu, ça change quoi ?','J\'ai une sortie ce soir, comment je m\'organise ?'];
function renderCoach(){
  const C=compute(), th=S.day.coach||[];
  let h='<div class="card hero coach-hero"><div class="sub">Ton coach</div><div class="coach-title">Parle-lui comme à un coach.</div><p>Il connaît ton plan du jour, tes horaires et ta semaine. Raconte-lui un imprévu, il te dit quoi faire et met ta journée à jour aussitôt.</p></div>';
  if(!coachUrl()){ $('#app').innerHTML=h+'<div class="card tight"><p class="sm muted" style="margin:0">Le coach est désactivé sur cet appareil.</p></div>'; return; }
  if(!th.length&&!_coachDraft) h+='<div class="card tight"><div class="over-l">Pour commencer</div>'+COACH_Q.map((q,i)=>'<button class="qrow" data-a="coachq|'+i+'"><span>'+esc(q.replace(/ : $/,'…'))+'</span><i aria-hidden="true">+</i></button>').join('')+'</div>';
  $('#app').innerHTML=h+coachCard(C);
}
function coachEntry(){ if(!coachUrl()) return ''; const n=Math.ceil((S.day.coach||[]).length/2);
  return '<button class="card tight coach-entry" data-a="tab|coach"><span><b>Un imprévu ? Demande au coach.</b><small>'+(n?n+' échange'+(n>1?'s':'')+' aujourd\'hui · reprendre la conversation':'Repas dehors, levé tard, sport décalé : il recale ta journée.')+'</small></span><i aria-hidden="true">→</i></button>'; }
/* accès au coach au pied de la carte du moment : mis en avant quand la journée déraille, discret sinon */
function coachFoot(C,cards){ if(!coachUrl()||!cards.length) return cards;
  let ix=cards.findIndex(c=>c.primary); if(ix<0) ix=0; const c=cards[ix], sc=C.sc, T=S.day.T, nx=nextMeal(C);
  const tm={pd:sc.pd,dej:sc.dej,din:sc.din}[nx];
  const off=c.tone==='adjust'||(T.pd==null&&(sc.pdSkip||sc.pdGone)&&!preReg(C,'pd'))||(T.dej==null&&sc.dejGone&&!preReg(C,'dej'))||C.mode==='light'||C.mode==='minimal'||(C.mode==='skip'&&!preReg(C,'din'))||(tm!=null&&C.now>tm+10);
  const n=Math.ceil((S.day.coach||[]).length/2);
  cards=cards.slice(); cards[ix]=Object.assign({},c,{foot:off?
    '<button class="cfoot hot" data-a="tab|coach"><span><b>Un imprévu ? Demande au coach.</b><small>'+(n?'Reprendre la conversation du jour.':'Dis-lui ce qui s\'est passé : il recale ta journée.')+'</small></span><i aria-hidden="true">→</i></button>':
    '<button class="cfoot" data-a="tab|coach"><span>Un imprévu ? Demande au coach</span><i aria-hidden="true">→</i></button>'});
  return cards; }
/* ---------- compléments personnels : module vide dans le code publié.
   Contenu importé une fois par un lien privé (#mes-complements=…), gardé dans cet appareil seulement, jamais envoyé au coach.
   Keystone ne conseille aucun complément : ce module ne fait que rappeler ce que l'utilisateur a lui-même saisi. ---------- */
function suppImport(){ try{ const h=location.hash||''; const m=/[#&]mes-complements=([^&]+)/.exec(h); if(!m) return;
    if(m[1]==='off'){ delete S.supp; S.notice='Tes compléments sont retirés de cet appareil.'; }
    else { const j=JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[1]).replace(/-/g,'+').replace(/_/g,'/')))));
      const ok=x=>x&&typeof x.name==='string'&&typeof x.dose==='string'&&['anchor','dej','snack','din'].indexOf(x.when)>=0;
      const items=(Array.isArray(j.items)?j.items:[]).filter(ok).slice(0,8).map((x,i)=>({id:'s'+i,name:x.name.slice(0,60),dose:x.dose.slice(0,60),when:x.when,extra:!!x.extra,noFish:!!x.noFish,note:typeof x.note==='string'?x.note.slice(0,240):''}));
      if(items.length){ S.supp={items,extraLabel:typeof j.extraLabel==='string'?j.extraLabel.slice(0,40):'Jour tendu',extraHint:typeof j.extraHint==='string'?j.extraHint.slice(0,160):''}; S.notice='Tes compléments sont enregistrés sur cet appareil seulement.'; } }
    history.replaceState(null,'',location.pathname+location.search); save(); }catch(e){} }
function suppCard(C){ const P=S.supp; if(!P||!P.items||!P.items.length) return '';
  const sc=C.sc, T=S.day.T, D=S.day.supp=S.day.supp||{}, tense=!!S.day.suppTense;
  const fish=[C.dej,C.din].some(m=>m&&m.items&&m.items.some(i=>i.role==='prot'&&K.PROT[i.food]&&K.PROT[i.food].t.indexOf('fatty')>=0));
  const snackOk=sc.snack!=null&&sc.snackRoom&&!(T.snack==null&&C.now>sc.din-75);
  const anchor=snackOk?'snack':((T.dej==null&&!sc.dejGone)||(T.dej!=null&&S.day.E.dej==null)?'dej':'din');
  const NM={snack:'le snack',dej:'le déjeuner',din:'le dîner'}, AT={snack:sc.snack,dej:sc.dej,din:sc.din};
  const rows=P.items.filter(x=>(!x.extra||tense)).map(x=>{ const k=x.when==='anchor'?anchor:x.when, off=x.noFish&&fish, done=D[x.id];
    return '<label class="check'+(done?' on':'')+'"><input type="checkbox" data-a="supp|'+x.id+'" '+(done?'checked':'')+(off?' disabled':'')+'><span>'+esc(x.name)+'<small>'+(off?'Pas aujourd\'hui : poisson gras au menu.':esc(x.dose)+' pendant '+NM[k]+(AT[k]!=null?', vers '+fm(AT[k]):'')+(done?' · pris à '+fm(done):''))+(x.note?'<br>'+esc(x.note):'')+'</small></span></label>'; }).join('');
  const hasExtra=P.items.some(x=>x.extra);
  return '<details class="card tight" '+(S.suppOpen!==false?'open':'')+' data-keep="suppOpen"><summary><span class="sum2"><span>Mes compléments</span><small>'+P.items.filter(x=>(!x.extra||tense)&&D[x.id]).length+' / '+P.items.filter(x=>(!x.extra||tense)&&!(x.noFish&&fish)).length+' pris · visibles sur cet appareil seulement</small></span></summary>'+
    '<div style="margin-top:8px">'+rows+(hasExtra?'<div class="field" style="margin-top:12px"><label>'+esc(P.extraLabel)+'</label><div class="seg"><button data-a="supptense|0" class="'+(tense?'':'on')+'">Non</button><button data-a="supptense|1" class="'+(tense?'on':'')+'">Oui</button></div>'+(P.extraHint?'<span class="hint">'+esc(P.extraHint)+'</span>':'')+'</div>':'')+
    '<p class="sm muted" style="margin:10px 0 0">Ta liste, saisie par toi : Keystone n\'en conseille aucun. Pour toute question de dose, vois ton médecin.</p></div></details>'; }
async function coachSend(){
  const msg=(_coachDraft||'').trim(); if(!msg||_coachBusy) return;
  if(!S.uid){ S.uid='u-'+Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b=>b.toString(16).padStart(2,'0')).join(''); }
  const th=S.day.coach=S.day.coach||[];
  _coachBusy=true; _coachErr=''; render();
  try{
    const r=await fetch(coachUrl()+'/coach',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({uid:S.uid,message:msg,context:coachContext(compute()),history:th.slice(-6).map(m=>({role:m.role,content:m.content.slice(0,1900)}))})});
    const j=await r.json().catch(()=>({}));
    if(j.monthLeft!=null) S.coachMonth={m:new Date().toISOString().slice(0,7),left:j.monthLeft};
    if(r.ok&&j.reply){ th.push({role:'user',content:msg},Object.assign({role:'assistant',content:j.reply},coachAct(j.action)?{act:coachAct(j.action)}:{})); if(th.length>20) th.splice(0,th.length-20); _coachDraft=''; { const li=th.length-1, la=th[li].act; if(la&&actAuto(la)&&!actCurrent(la)) coachApply(li); } S.day.coachView='last'; if(j.left!=null) S.day.coachLeft=j.left; }
    else { _coachErr=j.message||'Le coach n\'a pas pu répondre. Réessaie dans un instant.'; if(j.error==='limit'||j.error==='month') S.day.coachLeft=0; }
  }catch(e){ _coachErr='Pas de connexion au coach. Ton plan reste valable : vérifie ta connexion et réessaie.'; }
  _coachBusy=false; save(); render();
}
/* ---------- lassitude : en Focus, des repas sautés, remplacés ou hors plan qui se répètent → proposer Équilibre ---------- */
function driftDays(){
  const p=S.profile; if(!p||(p.system||'focus')!=='focus') return null;
  const exp=p.breakfast==='none'?2:3; let seen=0, drift=0;
  for(let i=1;i<=7;i++){ const d=iso(new Date(logicalDate().getTime()-i*86400000)), l=S.log[d]; if(!l||l.meals==null) continue; seen++; if(l.meals<exp||l.off||l.sw) drift++; }
  return {seen,drift};
}
function driftCard(){
  const r=driftDays(); if(!r||r.seen<4||r.drift<3) return '';
  if(S.sysNudge&&(new Date(today())-new Date(S.sysNudge))/86400000<14) return '';
  const e=K.SYSTEMS.equi;
  return '<div class="card tight"><h2 style="margin-bottom:4px">Tu décroches du plan ?</h2><p class="sm" style="margin:0 0 8px">Sur tes 7 derniers jours, <b>'+r.drift+' jours</b> avec un repas sauté, remplacé ou hors plan. C\'est souvent de la lassitude, pas un manque de volonté : le plan est peut-être devenu trop répétitif pour toi.</p>'+
    '<p class="sm muted" style="margin:0 0 10px"><b>Équilibre</b> : '+e.d.charAt(0).toLowerCase()+e.d.slice(1)+' Même énergie, mêmes protéines, un peu plus de cuisine. Le changement modifie tes repas et ta liste de courses tout de suite : fais-le de préférence le jour de ton prochain batch.</p>'+
    '<div class="row" style="gap:8px"><button class="btn sm" data-a="sysnudge|go">Passer à Équilibre</button><button class="btn sm ghost" data-a="sysnudge|later">Je reste en Focus</button></div></div>';
}
function recalSay(p,bed,wake){   // bed, wake : les heures affichées en haut, les seules citées ici
  const r=p.recal, q=r.plan, f=r.fit, L=[];
  if(!f){ if(q&&q.miss) L.push('Tes heures d\'hier n\'ont pas été confirmées : le palier n\'a pas bougé.'); L.push('Confirme en haut ton coucher et ton lever réels : la suite du recalage en part.'); return L; }
  const off=(real,plan)=>{ const d=sdiff(real,plan); return gap(Math.abs(d))+(d>0?' après':' avant')+' le palier'; };
  const say=(k,nom,real,plan,suite)=>k==='late'?nom+' '+off(real,plan)+' : on repart de ton heure réelle, '+suite+'.':(k==='odd'?nom+' '+off(real,plan)+' : gros écart, compté comme une exception. On garde le palier, '+suite+'. S\'il se répète demain, on repartira de ton heure réelle.':(k==='early'?nom+' '+off(real,plan)+' : tu es en avance, on en tient compte, '+suite+'.':''));
  const b=say(f.b,'Coucher',f.rb,q.prev,'ce soir '+bed), w=say(f.w,'Lever',f.rw,q.wake,'demain '+wake); if(b) L.push(b); if(w) L.push(w);
  const no=k=>k==='late'||k==='odd', half=f.b==='ok'&&sdiff(f.rb,q.prev)>10;
  if(half) L.push('Coucher '+off(f.rb,q.prev)+', mais le rattrapage avance : on continue.');
  if(no(f.b)&&!no(f.w)) L.push('Lever tenu, coucher non : le lever de demain n\'avance pas, pour ne pas rogner ta nuit.');
  else if(no(f.w)&&!no(f.b)) L.push('Coucher tenu, lever non : le coucher de ce soir n\'avance pas.');
  else if(!b&&!w&&!half) L.push(recalLeft(p)?(recalDue(p)<=1?'Palier tenu : on avance.':'Palier tenu : on le garde encore '+(recalDue(p)-1)+' jour'+(recalDue(p)>2?'s':'')+'.'):'Tu es à tes heures cibles : encore une nuit tenue et le recalage est terminé.');
  return L;
}
/* le bandeau reprend les heures du palier : au démarrage, à chaque réglage, ou sur demande */
function recalAdopt(){ const c=S.day.ctx; delete c.wakeTom; delete c.tomR; recalFit(S); c.bed=S.profile.bed; }
/* réglages du recalage, dépliés dans la carte de Maintenant : S.recalD est le brouillon, rien ne change avant le bouton */
function recalForm(p){
  const x=S.recalD, on=!!p.recal, t=recalTarget({age:p.age,wake:p.wake,recalWake:x.wake}), ev=+x.every===3?3:1;
  const n=Math.ceil(Math.max(Math.abs(sdiff(t.wake,p.wake)),Math.abs(sdiff(t.bed,p.bed)))/15);
  return '<div style="margin-top:12px"><div class="field"><label for="rcWake">Réveil cible</label><input id="rcWake" type="time" data-b="recalD.wake" value="'+t.wake+'"></div>'+
    '<div class="field"><label>Cadence, par paliers de 15 min</label>'+seg('every',[[1,'Chaque jour · conseillé'],[3,'Tous les 3 jours']],ev,'recalset')+'</div>'+
    '<p class="sm" style="margin:8px 0 12px">'+(n?'Cible : <b>réveil '+t.wake+', coucher '+t.bed+'</b>. Au mieux '+(n*ev)+' jour'+(n*ev>1?'s':'')+', si tu tiens chaque palier. Sinon, l\'app repart de tes heures réelles. Si ta nuit est plus courte que '+gap(t.need)+', le coucher avance d\'abord plus vite que le lever.':'Tu es déjà à ces heures : choisis un autre réveil pour te recaler.')+'</p>'+
    (n?'<button class="btn pri block" data-a="recal|save">'+(on?'Enregistrer':'Démarrer le recalage')+'</button>':'')+
    (on?'<div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" data-a="recal|hold">Pause de '+RECAL_HOLD+' jours</button><button class="btn sm ghost" data-a="recal|stop">Arrêter</button></div>':'')+'</div>';
}
/* durée au lit de la nuit à venir, et pourquoi le coucher avance plus vite que le lever */
function recalNight(p,bed,wake){
  const r=p.recal, dur=(a,b)=>((pm(b)-pm(a))%1440+1440)%1440, night=dur(bed,wake), need=dur(r.bed,r.wake);
  return '<b>'+gap(night)+' au lit cette nuit.</b>'+(r.fast&&r.catch?(night<need?' Le coucher avance de 45 min au plus par soir, jusqu\'à retrouver '+gap(need)+'.':' Le coucher avance plus vite que le lever pour retrouver ta durée.')+' Pas sommeil à '+bed+' ? Attends de l\'avoir, mais garde ton lever.':'');
}
function recalCard(p,C){
  const r=p.recal, open=!!S.recalD, tog='<a href="#" class="sm" data-a="recal|'+(open?'close':'open')+'">'+(open?'Fermer':'Régler')+'</a>';
  const head=t=>'<div class="row between" style="align-items:baseline;flex-wrap:nowrap"><h2 style="margin:0">'+t+'</h2>'+tog+'</div>';
  if(!r){
    const why=recalWhy(p), t=recalTarget({age:p.age,wake:p.wake});
    return '<div class="card tight" id="recal">'+head('Recaler mon sommeil')+(open?'':'<p class="sm" style="margin:6px 0 0">'+(why?'<b>Conseillé pour toi.</b> De '+p.wake+' vers un réveil à '+t.wake+', par paliers de 15 min calés sur tes heures réelles.':'<span class="muted">Ton rythme est bien calé. Tu peux viser un autre réveil, par paliers de 15 min.</span>')+'</p>'+(why?'<button class="btn sm" style="margin-top:10px" data-a="recal|open">Choisir mon réveil cible</button>':''))+(open?recalForm(p):'')+'</div>';
  }
  const left=recalLeft(p), nx=recalNext(p), q=r.plan||{prev:p.bed,wake:p.wake}, f=r.fit, c=S.day.ctx, tom=wakePlan(C), mine=c.bed!==p.bed||tom.own;
  return '<div class="card tight" id="recal">'+head('Recalage du sommeil')+
    '<table style="margin-top:8px"><tr><td>Nuit dernière, palier</td><td class="n">'+q.prev+' → '+q.wake+'</td></tr>'+(f?'<tr><td>Nuit dernière, réel</td><td class="n">'+f.rb+' → '+f.rw+'</td></tr>':'')+'<tr><td><b>Ce soir → demain</b></td><td class="n"><b>'+c.bed+' → '+tom.w+'</b></td></tr><tr><td>Cible, '+(left?'encore '+left+' palier'+(left>1?'s':''):'dernier palier')+'</td><td class="n">'+r.bed+' → '+r.wake+'</td></tr></table>'+
    (mine?'<p class="sm" style="margin:8px 0 0">Heures de ce soir et de demain choisies par toi. Demain, le recalage repartira de ce que tu auras vraiment fait. <a href="#" class="ln" data-a="recal|plan">Reprendre le palier, '+p.bed+' → '+nx.wake+'</a></p>':recalSay(p,c.bed,tom.w).concat(recalNight(p,c.bed,tom.w)).map(x=>'<p class="sm" style="margin:8px 0 0">'+x+'</p>').join('')+(tom.w!==nx.wake?'<p class="sm" style="margin:8px 0 0">Lever repoussé à '+tom.w+' au lieu de '+nx.wake+', pour garder 7 h de sommeil.</p>':''))+
    (open?recalForm(p):'')+'</div>';
}
/* chaque soir : l'heure de lever conseillée pour demain, d'après le coucher de ce soir */
function wakeAdvice(C){
  const p=C.p, bed=C.sc.bed, need=(+p.age>=65?450:480), MIN=420;
  let habS=p.wake, recal=false;
  if(p.recal){ habS=recalNext(p).wake; recal=true; }
  let hab=pm(habS)+1440; while(hab-bed>1440) hab-=1440; while(hab<=bed) hab+=1440;
  const sl=hab-bed, short=sl<MIN, wake=short?Math.ceil((bed+MIN)/5)*5:hab;
  let bedTom=K.bedAbs(p.bed)+1440; while(bedTom-wake>1440) bedTom-=1440;
  return {wake,hab,habS,recal,short,sleep:wake-bed,tight:!short&&sl<need,bedFull:hab-need,bedMin:hab-MIN,awake:bedTom-wake,late:wake-hab};
}
/* lever de demain : celui choisi dans le bandeau (ctx.wakeTom), sinon le lever conseillé */
function wakePlan(C){
  const a=wakeAdvice(C), adv=fm(a.wake), own=C.ctx.wakeTom&&C.ctx.wakeTom!==adv?C.ctx.wakeTom:null;
  let abs=a.wake; if(own){ abs=pm(own); while(abs<=C.sc.bed) abs+=1440; while(abs-C.sc.bed>1440) abs-=1440; }
  return {w:own||adv,adv,own:!!own,sleep:abs-C.sc.bed,bedMin:abs-420,awake:a.awake+a.wake-abs};
}
function wakeOwnNote(C,t){
  const back=' <a href="#" data-a="waketom">Revenir au lever conseillé, '+t.adv+'</a>';
  if(t.sleep>720) return '<p class="rhythm-note"><b>Vérifie ces deux heures :</b> coucher à '+fm(C.sc.bed)+' et lever à '+t.w+', cela ferait '+gap(t.sleep)+' de sommeil.'+back+'</p>';
  if(t.sleep<420) return '<p class="rhythm-note short"><b>Demain, lever à '+t.w+' : '+gap(t.sleep)+' de sommeil, c\'est trop court.</b> '+(C.now<t.bedMin-10?'Pour garder ce lever, avance ton coucher à '+fm(t.bedMin)+' au plus tard.':'Il est trop tard pour dormir 7 h avec ce lever.')+back+'</p>';
  return '<p class="rhythm-note">Demain, lever à '+t.w+' : '+gap(t.sleep)+' de sommeil.'+back+'</p>';
}
function wakeCard(C){
  if(C.now<C.sc.bed-240) return '';
  const a=wakeAdvice(C), w=fm(a.wake), lines=[], t=wakePlan(C);
  if(t.own) return vcard({tone:'sleep',over:'Demain',title:'Lever prévu : '+t.w,when:'ton choix',lines:['Coucher à <b>'+fm(C.sc.bed)+'</b>, lever à <b>'+t.w+'</b> : <b>'+gap(t.sleep)+'</b> de sommeil.'+(t.sleep<420?' C\'est moins de 7 h.'+(C.now<t.bedMin-10?' Au lit avant <b>'+fm(t.bedMin)+'</b>, tu gardes ce lever sans rogner ta nuit.':' Le lever conseillé est '+t.adv+'.'):''),'Règle ton réveil maintenant, et lève-toi à la première sonnerie.'],why:'Avancer le coucher et le lever ensemble, par petits pas de 15 minutes, garde une nuit de même durée.'});
  if(a.short){ lines.push('Avec un coucher à <b>'+fm(C.sc.bed)+'</b>, ton lever habituel de '+a.habS+' te laisserait moins de 7 h de sommeil. Demain, la priorité est de dormir : lever à <b>'+w+'</b>, '+gap(a.late)+' plus tard que d\'habitude.');
    if(C.now<a.bedMin-10) lines.push('Tu peux encore l\'éviter : au lit avant <b>'+fm(a.bedMin)+'</b>, et tu gardes ton lever de '+a.habS+'.'); }
  else if(a.tight){ lines.push('Tu dormiras <b>'+gap(a.sleep)+'</b> : suffisant, un peu court.'+(C.now<a.bedFull-10?' Au lit vers <b>'+fm(a.bedFull)+'</b>, tu fais une nuit complète sans rien perdre de ta journée.':'')); }
  else lines.push('Tu dormiras <b>'+gap(a.sleep)+'</b> en te couchant à '+fm(C.sc.bed)+' : une nuit complète.'+(a.recal?' C\'est le palier suivant de ton recalage.':''));
  lines.push('Demain : <b>'+gap(a.awake)+' d\'éveil</b> si tu te couches à ton heure. Règle ton réveil maintenant, et lève-toi à la première sonnerie.');
  return vcard({tone:'sleep',over:'Demain',title:'Lever conseillé : '+w,when:a.short?'sommeil d\'abord':'ton rythme',lines:lines,why:'Un lever régulier, suivi de lumière du jour, est le repère qui cale le mieux ton horloge. C\'est lui qui te donne le plus d\'heures utiles.'});
}
/* ---------- eau (v2.21) : combien et à quel moment, sans rien à saisir ni à cocher ---------- */
const waterOf=C=>K.water(C.p,C.sc,C.ctx,C.now,C.mode==='skip'&&S.day.T.din==null&&!C.ctx.soiree);
const WAT_N={wake:'Au réveil',am:'En matinée',dej:'Au déjeuner',pm:'L\'après-midi',din:'Au dîner',eve:'Avant la nuit'};
function waterWhen(C,x){ return {wake:'dans la première demi-heure, à ton rythme',am:'par petits verres, jusqu\'à '+fm(x.to),dej:'un verre, pendant le repas',pm:'par petits verres, jusqu\'à '+fm(x.to),din:C.ctx.soiree?'de l\'eau, un verre entre chaque verre d\'alcool':(x.ml?'un verre, pendant le repas':'pas de dîner ce soir : quelques gorgées suffisent'),eve:'quelques gorgées seulement si tu as soif, pour ne pas te relever la nuit'}[x.k]; }
function waterSportTxt(w){ const s=w.sport; return '<b>'+s.pre+' ml</b> dans l\'heure avant, pris sur ta ration du jour. '+(s.during?'Pendant : environ <b>'+s.sip+' ml</b> tous les quarts d\'heure. ':'')+'Dans les 2 h après : <b>'+s.after+' ml</b>'+(s.late?', par petites gorgées car le coucher approche':'')+'.'; }
function waterCard(C){
  const w=waterOf(C), p=C.p, cur=w.slots[w.cur];
  const head=!cur?(w.cur<0?'Commence au réveil par <b>'+w.slots[0].ml+' ml</b>.':'La journée est finie : plus rien à boire, on ne rattrape pas.'):cur.k==='eve'?'Ta ration du jour s\'arrête ici. Plus que quelques gorgées si tu as soif.':'D\'ici <b>'+fm(cur.to)+'</b>, vise <b>'+vol(w.goal)+'</b> au total depuis ton lever.';
  const row=(t,n,ml,note,on)=>'<div class="wrow'+(on?' on':'')+'"><span class="wt">'+t+'</span><span class="wd"><b>'+n+'</b>'+(on?'<i>maintenant</i>':'')+'<small>'+note+'</small></span><span class="wm">'+ml+'</span></div>';
  const R=w.slots.map((x,i)=>({t:x.t,h:row(fm(x.t),WAT_N[x.k],x.ml?x.ml+' ml':'–',waterWhen(C,x),i===w.cur)}));
  if(w.sport) R.push({t:w.sport.t,h:row(fm(w.sport.t),'Séance','+ '+vol(w.sport.extra),waterSportTxt(w),false)});
  R.sort((a,b)=>a.t-b.t);
  return '<div class="card tight water" id="water"><div class="wtop"><h2>Boire aujourd\'hui</h2><span class="wtot">≈ '+vol(w.total)+'</span></div>'+
    '<p style="margin:2px 0 10px">'+head+'</p>'+R.map(x=>x.h).join('')+
    '<p class="sm muted" style="margin:10px 0 0">Rien à cocher. Eau d\'abord ; café, thé, tisane, lait et smoothie comptent aussi. En retard ? Reprends au rythme prévu, sans rattraper d\'un coup.</p>'+
    '<details style="margin-top:10px" '+(S.watOpen?'open':'')+' data-keep="watOpen"><summary class="sm">Pourquoi ces quantités</summary><div class="sm muted" style="margin-top:8px"><p><b>Le total.</b> Le repère européen (EFSA) est de '+(p.sex==='f'?'2 L':'2,5 L')+' d\'eau par jour pour '+(p.sex==='f'?'une femme':'un homme')+'. L\'alimentation en apporte environ 20 % : restent '+vol(w.base)+' à boire, hors sport.</p><p><b>Les moments.</b> La répartition est une organisation pratique, pas une norme : assez tôt dans la journée pour rester concentré, presque rien dans les 2 h avant le coucher.</p><p><b>Ajuste.</b> Urine jaune pâle : tu es bien. Foncée : bois un peu plus. Forte chaleur ou grosse sueur : ajoute environ 500 ml.'+(+p.age>=65?' Après 65 ans, la soif prévient moins bien : bois sans l\'attendre.':'')+'</p><p><b>Trop, c\'est risqué aussi.</b> Ne dépasse pas environ 800 ml par heure au repos. À l\'effort, ne bois pas plus que ce que tu transpires. Si un médecin t\'a demandé de limiter l\'eau ou le sel (cœur, reins, certains traitements), sa consigne passe avant cette carte.</p></div></details>'+
    '<details style="margin-top:10px" '+(S.filtOpen?'open':'')+' data-keep="filtOpen"><summary class="sm">Eau du robinet : la filtrer ?</summary><div class="sm muted" style="margin-top:8px"><p><b>Utile pour le goût, pas obligatoire.</b> En France, l\'eau du robinet est très contrôlée et se boit telle quelle, sauf consigne locale contraire.</p><p><b>Juste un goût de chlore ?</b> Laisse-la reposer 30 min en carafe ouverte, puis au frais.</p><p><b>Tu filtres ?</b> Carafe au réfrigérateur, eau bue dans les 24 h, cartouche changée à la date indiquée par le fabricant (souvent 4 semaines). Un filtre mal entretenu peut dégrader l\'eau au lieu de l\'améliorer. Et aucune carafe ne rend potable une eau qui ne l\'est pas.</p><p>Régime pauvre en sodium ou en potassium : demande l\'avis de ton médecin avant d\'utiliser une carafe filtrante.</p></div></details></div>'; }
function renderNow(){
  const C=compute(), p=C.p, sc=C.sc, d=logicalDate(), ctx=C.ctx, sp=ctx.sport;
  const hello=C.now<720?'Bonjour':(C.now<1080?'Bon après-midi':'Bonsoir');
  const tom=wakePlan(C), slp=tom.sleep;
  if(!S.sim&&(!S.nextWake||S.nextWake.on!==today()||S.nextWake.wake!==tom.adv)){ S.nextWake={on:today(),wake:tom.adv}; save(); }
  const last=(()=>{ let b=pm(ctx.bedPrev||p.bed); if(b>=720) b-=1440; let d=pm(ctx.wake)-b; while(d<=0) d+=1440; while(d>1440) d-=1440; return d; })();   // nuit dernière : du coucher réel d'hier au levé de ce matin
  S.day.slept=last;
  let h=(S.notice?'<div class="banner"><span></span><div>'+S.notice+' <a href="#" data-a="notice">Compris</a></div></div>':'')+(S.sim?'<div class="banner warn"><span></span><div><b>Heure simulée : '+S.sim+'.</b> Ce que tu vois n\'est pas calé sur l\'heure réelle. <a href="#" data-a="sim">Revenir à l\'heure réelle</a></div></div>':'')+
    '<div class="card hero"><div class="sub">'+hello+(p.name?' '+esc(p.name):'')+', '+K.DOW_FR[d.getDay()]+' '+d.getDate()+' '+FR_MON[d.getMonth()]+'</div><div class="clock">'+fm(C.now)+'</div>'+
    '<div class="rhythm r4"><div class="field"><label for="hPrev">Couché hier</label><input id="hPrev" type="time" data-b="day.ctx.bedPrev" value="'+(ctx.bedPrev||p.bed)+'"></div><div class="field"><label for="hWake">Levé ce matin</label><input id="hWake" type="time" data-b="day.ctx.wake" value="'+ctx.wake+'"></div><div class="field"><label for="hBed">Coucher prévu</label><input id="hBed" type="time" data-b="day.ctx.bed" value="'+ctx.bed+'"></div><div class="field"><label for="hTom">Lever prévu demain</label><input id="hTom" type="time" data-b="day.ctx.wakeTom" value="'+tom.w+'"></div></div>'+
    (S.day.rhOk?((ctx.wake!==p.wake||ctx.bed!==p.bed)?'<p class="rhythm-note">Journée décalée : tes repas sont recalés sur ces heures.'+(tom.own||p.recal?'':' Retour à ton rythme habituel demain.')+'</p>':'')
      :'<div class="rhythm-ask"><p><b>Avant tout, ces heures sont-elles justes ?</b> '+(p.recal?'Ton recalage repart de tes vraies heures.':'Tes repas et ton sommeil en dépendent.')+' Corrige-les ci-dessus, ou confirme.</p><button class="btn sm" data-a="rhok">C\'est juste</button></div>')+(tom.own?wakeOwnNote(C,tom):'')+
(last<420?'<p class="rhythm-note short"><b>Nuit courte : '+gap(last)+'.</b> Ce soir, tiens ton heure de coucher plutôt que de rattraper par une grasse matinée.</p>':'');
  h+='</div>';
  const stats='<div class="card hero hero2"><div class="sub">Ton sommeil et ton énergie du jour</div>'+
    '<div class="meta m3"><span class="chip'+(last<420?' low':'')+'"><i>Nuit dernière</i>'+gap(last)+'</span><span class="chip"><i>Éveil</i>'+gap(sc.awake)+'</span><span class="chip"><i>Nuit à venir</i>'+gap(slp)+'</span></div>'+'<div class="meta m2"><span class="chip"><i>Énergie'+(C.boosted?' + sport':'')+'</i>'+nf(C.kcal)+' kcal</span><span class="chip"><i>Protéines min.</i>'+C.base.T.p+' g</span></div></div>';
  h+=recalCard(p,C)+startCard(C)+(lenCard()||ideasCard())+driftCard()+coachFoot(C,decide(C)).map(vcard).join('');
  const mealsLeft=nextMeal(C)!=null||['pd','dej','din'].some(k=>S.day.T[k]!=null&&S.day.E[k]==null);
  if(!mealsLeft) h+=wakeCard(C);
  h+='<div class="card tight"><h2 style="margin-bottom:2px">Tes horaires aujourd\'hui</h2><p class="sm muted" style="margin:0 0 4px">Touche le rond quand tu commences à manger, puis encore quand tu as fini : l\'app recale la suite de ta journée. Tu as oublié de pointer ? Saisis l\'heure réelle sous le repas.</p>'+
    schedRow(C,'pd','Petit-déj','')+schedRow(C,'dej','Déjeuner',p.coverage==='soir'?'repas libre':'')+schedRow(C,'snack',C.col?'Collation':'Snack','')+schedRow(C,'din','Dîner','')+
    '<p class="sm muted" style="margin:10px 0 0">Retour au calme à <b>'+fm(sc.bed-windOf(p))+'</b> · coucher à <b>'+fm(sc.bed)+'</b></p>'+
    '<details style="margin-top:8px"><summary class="sm">Comment ces heures sont calculées</summary><div class="sm muted" style="margin-top:8px"><p><b>Par ordre d\'impact :</b> 1. le contenu et la quantité des repas, extras compris · 2. un rythme régulier · 3. un dîner terminé bien avant le coucher · 4. de vraies pauses entre les repas.</p><p>Le petit-déj suit ton réveil, le déjeuner tombe à une heure de repas habituelle, à bonne distance du petit-déj et du dîner, le snack n\'apparaît que s\'il reste assez de temps avant le dîner, et le dîner se cale sur ton coucher de ce soir : 4 h 10 avant, un peu moins si tu te couches avant 22 h 10, pour ne pas dîner en plein après-midi.</p><p>Solide : la marge entre dîner et coucher, la régularité. Les minutes exactes sont une convention du système : un quart d\'heure d\'écart ne change rien.</p></div></details></div>';
  h+=waterCard(C);
  h+=suppCard(C);
  if(mealsLeft) h+=wakeCard(C);
  h+=stats;
  h+='<details class="card tight" '+(S.ctxOpen?'open':'')+' data-keep="ctxOpen"><summary><span class="sum2"><span>Aujourd\'hui est différent ?</span><small>'+([sp?'sport':'',ctx.soiree?'soirée':'',ctx.off?'hors plan':'',ctx.faim!=='n'?'faim '+(ctx.faim==='peu'?'faible':'forte'):''].filter(Boolean).join(' · ')||'Faim, sport, sortie, repas hors plan')+'</small></span></summary>'+
    '<p class="sm muted">Signale ce qui change aujourd\'hui : l\'app adapte tes repas. Tout revient à la normale demain.</p>'+

    '<div class="field"><label>Faim aujourd\'hui</label>'+seg('day.ctx.faim',[['peu','Peu'],['n','Normale'],['forte','Forte']],ctx.faim,'set')+'<span class="hint">Peu : dîner allégé. Forte : plus de protéine au déjeuner.</span></div>'+
    '<div class="field"><label>Sport aujourd\'hui</label><select class="boxed" data-b="sporttype"><option value="">Aucun</option>'+Object.keys(K.SPORT_FR).map(k=>'<option value="'+k+'"'+(sp&&sp.type===k?' selected':'')+'>'+K.SPORT_FR[k]+'</option>').join('')+'</select><span class="hint">Une séance déclenche le booster : du féculent en plus autour de l\'effort.</span></div>'+
    (sp?'<div class="field"><label>Durée</label>'+seg('day.ctx.sport.dur',[[30,'30 min'],[60,'1 h'],[90,'1 h 30'],[120,'2 h']],sp.dur,'setn')+'</div><div class="field"><label>Intensité</label>'+seg('day.ctx.sport.int',[['low','Faible'],['mod','Modérée'],['high','Forte']],sp.int,'set')+'</div><div class="field"><label>Heure de début</label><input class="boxed" type="time" data-b="day.ctx.sport.time" value="'+sp.time+'"></div>':'')+
    '<div class="field"><label>Soirée ou repas social ce soir</label><div class="seg"><button data-a="soiree|0" class="'+(ctx.soiree?'':'on')+'">Non</button><button data-a="soiree|1" class="'+(ctx.soiree?'on':'')+'">Oui</button></div><span class="hint">Sortie, restaurant, apéro : la soirée compte comme ton dîner.</span></div>'+
    (()=>{ const manual=seg('offmeal',[['','Non'],['dej','Ce midi'],['din','Ce soir']],ctx.off?ctx.off.meal:'','off')+
    (ctx.off?'<div style="margin-top:8px">'+seg('offsize',Object.keys(K.OFF_SIZE).map(k=>[k,K.OFF_SIZE[k].n]),ctx.off.size,'off')+'</div><span class="hint">Léger : salade, soupe, sandwich simple. Normal : plat du jour. Copieux : plat + dessert, burger-frites, plat en sauce avec riz. Très copieux : menu complet, pizza entière + dessert, alcool.</span>':'')+'';
      if(!coachUrl()) return '<div class="field"><label>J\'ai mangé hors plan</label>'+manual+'</div>';
      return '<div class="field"><label>J\'ai mangé hors plan</label><button class="cfoot hot" style="margin-top:0" data-a="coachoff"><span><b>Dis-le au coach</b><small>« Burger et frites ce midi » : il estime le repas et adapte ton dîner.</small></span><i aria-hidden="true">→</i></button>'+
        '<details class="inl" style="margin-top:10px" '+(ctx.off||S.offOpen?'open':'')+' data-keep="offOpen"><summary class="sm">'+(ctx.off?'Déclaré : '+(ctx.off.meal==='dej'?'ce midi':'ce soir')+', '+K.OFF_SIZE[ctx.off.size].n.toLowerCase():'Ou le déclarer à la main')+'</summary><div style="margin-top:10px">'+manual+'</div></details></div>'; })()+
    '</div></details>';
  h+=installNudge()+'<p class="foot">Keystone est réservé aux adultes (18 ans et plus) et ne remplace pas un avis médical.</p>';
  $('#app').innerHTML=h;
}

/* ============================================================
   REPAS
============================================================ */
function swapSel(C,k){
  const p=C.p, slot=k==='dej'?'lunch':'dinner', cur=(k==='dej'?C.dej:C.din).prot;
  let list=K.allowed(p,slot); if(list.length<2) return '';
  const rec=(K.week(p)[C.d]||{})[k==='dej'?'lunchProt':'dinProt'];
  if(list.indexOf(rec)>=0) list=[rec].concat(list.filter(x=>x!==rec));
  const nm=id=>F[id].n.split(' (')[0];
  return '<div class="field" style="margin:10px 0 0"><label>Remplacer la protéine <span class="muted" style="font-weight:400">grammes recalculés</span></label><select data-b="swap.'+k+'">'+list.map(id=>'<option value="'+id+'"'+(id===cur?' selected':'')+'>'+nm(id)+(id===rec?' · conseillé':'')+'</option>').join('')+'</select>'+
    '<span class="hint">'+(cur===rec?'<b>Conseillé '+(k==='dej'?'ce midi':'ce soir')+'.</b> ':'')+K.PROT_NOTE[cur]+(cur!==rec&&rec?' Conseillé '+(k==='dej'?'ce midi':'ce soir')+' : <b>'+nm(rec).toLowerCase()+'</b>. Les autres sont classés du plus au moins adapté.':' Les autres sont classés du plus au moins adapté.')+'</span></div>';
}

/* une fiche recette ; celle du petit-déjeuner sert à l'onglet Repas et au configurateur */
const rec=(n,t,ing,steps,tip)=>'<div class="rec"><div class="urg-h"><b>'+n+'</b>'+(t?'<i>'+t+'</i>':'')+'</div>'+
    (ing.length?'<ul class="rec-i">'+ing.map(x=>'<li>'+x+'</li>').join('')+'</ul>':'')+
    '<ol class="rec-s">'+steps.map(x=>'<li>'+x+'</li>').join('')+'</ol>'+(tip?'<p class="rec-tip"><b>Le repère.</b> '+tip+'</p>':'')+'</div>';
function pdRecipe(pdK,p){
  if(pdK==='oeufs') return rec('Smoothie du matin','1 min',['Lait végétal','Protéine en poudre','Banane','Myrtilles surgelées','Lin moulu'],['Tout dans le blender, myrtilles encore surgelées.','Mixe 30 secondes.','Sers les œufs à côté, avec le pain, '+((p.pdFat||'avocat')==='avocat'?'l\'avocat':'l\'huile d\'olive')+' et les amandes.'],'Œufs durs, mollets ou brouillés, sans matière grasse ajoutée.');
  if(pdK==='muffins') return rec('Muffins d\'œufs du batch','25 min au batch · 1 min le matin',['Œufs','Épinards et poivron surgelés','Poivre, herbes'],['Four à 180 °C. Moule à muffins en silicone, posé sur la grille.','Bats les œufs du batch, ajoute les légumes encore surgelés, poivre, herbes. Pas de sel ajouté.','Remplis les empreintes : 1 œuf par empreinte.','20 min à 180 °C avec un moule, 22 min avec deux : le centre ne tremble plus.','Laisse tiédir, répartis par jour. Frigo pour 3 jours, le reste au congélateur.','Le matin : 1 min au micro-ondes (2 min s\'ils sortent du congélateur la veille).'],'1 muffin = 1 œuf : prends autant de muffins que d\'œufs indiqués dans ta portion.');
  if(pdK==='bol') return rec('Bocal du matin','2 min la veille · 1 min le matin',['Skyr nature','Gros flocons d\'avoine','Fruits rouges surgelés','Lin moulu','Amandes et noix'],['La veille au soir : skyr, flocons, fruits rouges encore surgelés et lin dans un bocal. Ferme, frigo.','Le matin : ouvre, ajoute amandes et noix pour le croquant.'],'Gros flocons, pas de flocons fins : la glycémie reste plus calme. Jamais plus de 3 jours d\'avance.');
  if(pdK==='nordique') return rec('Assiette nordique','5 min',['Pain de seigle complet','Cottage cheese','Œufs durs ou mollets','Concombre, radis','Noix','Petit smoothie : lait végétal, protéine, fruits rouges, lin'],['Œufs : 9 min pour durs, 6 min pour mollets (ou cuits d\'avance au batch).','Tartine le cottage sur le seigle, crudités et œufs par-dessus, noix à côté.','Smoothie : tout dans le blender, 30 secondes.'],'La plus salée des formules (cottage, seigle) : pas de sel ajouté ailleurs dans l\'assiette.');
  return rec('Bol du matin','2 min',['Flocons d\'avoine',pdK==='skyr'?'Skyr':'Protéine et lait végétal','Fruits','Lin moulu','Oléagineux'],['Flocons au fond du bol.',pdK==='skyr'?'Skyr par-dessus.':'Protéine délayée dans le lait végétal, versée dessus.','Fruits, lin et oléagineux pour finir.'],'Se prépare la veille, au frigo.');
}
function mealBlock(title,m,extra,key,d){
  if(!m) return '';
  if(m.type!=='ks') return '<div class="card tight"><h2>'+title+'</h2><p class="sm">'+(m.type==='free'?'Repas libre cadré : ≈ '+nf(m.target.kcal*1.3)+' kcal, une vraie source de protéines.':'Hors système. Repère : ≈ '+nf(m.target.kcal)+' kcal et '+nf(m.target.p)+' g de protéines. '+ownGuide(S.profile))+'</p></div>';
  return '<div class="card tight"><h2>'+title+'</h2>'+(key?groupedHTML(key,m,d!=null&&key!=='pd')+(d!=null?tasteHTML(key,m,d,S.profile):''):itemsHTML(m.items,m.boost))+macroHTML(m.mac)+(extra||'')+'</div>';
}
/* ---------- micronutriments : apports dominants par aliment (ordres de grandeur, tables de composition, ± 20 %) ---------- */
const MICRO={
  egg:['3 œufs','Choline ≈ 440 mg · sélénium ≈ 45 µg · B12 ≈ 1,7 µg · vitamine D ≈ 3 µg · vitamine A ≈ 240 µg'],
  avocado:['½ avocat','Potassium ≈ 340 mg · folates ≈ 55 µg · vitamine K ≈ 15 µg · vitamine E ≈ 1,5 mg'],
  almonds:['20 g','Vitamine E ≈ 5 mg · magnésium ≈ 55 mg · manganèse ≈ 0,4 mg'],
  pumpkin:['20 g','Magnésium ≈ 110 mg · zinc ≈ 1,5 mg · fer ≈ 1,7 mg · phosphore ≈ 240 mg'],
  bread:['50 g','Manganèse ≈ 1 mg · magnésium ≈ 35 mg · sélénium ≈ 10 µg · vitamine B1'],
  breadgf:['50 g','Variable selon la recette : lis l\'étiquette (fibres, enrichissement éventuel)'],
  whey:['30 g','Calcium ≈ 100 à 150 mg selon la marque · leucine ≈ 3 g'],
  pea:['30 g','Fer ≈ 5 mg (non héminique) · leucine ≈ 2 g · sodium variable selon la marque'],
  pmilk:['200 ml','Calcium ≈ 240 mg, B12 et vitamine D seulement s\'il est enrichi : vérifie l\'étiquette'],
  banana:['½ banane','Potassium ≈ 215 mg · vitamine B6 ≈ 0,2 mg'],
  berries:['100 g','Anthocyanes (polyphénols) · manganèse ≈ 0,3 mg · vitamine K ≈ 19 µg · vitamine C ≈ 10 mg'],
  flax:['1 c.s.','Oméga-3 végétal (ALA) ≈ 2,3 g · magnésium ≈ 40 mg · vitamine B1 ≈ 0,15 mg'],
  skyr:['100 g','Calcium ≈ 150 mg · phosphore ≈ 180 mg · B12 ≈ 0,4 µg · B2 ≈ 0,2 mg · iode (variable)'],
  soyyog:['100 g','Calcium ≈ 120 mg s\'il est enrichi (étiquette) · isoflavones'],
  tahini:['10 g','Calcium ≈ 40 mg · cuivre ≈ 0,15 mg · fer ≈ 0,9 mg'],
  oats:['60 g','Manganèse ≈ 2 mg · magnésium ≈ 80 mg · bêta-glucanes (fibres solubles) · fer ≈ 2,5 mg · zinc ≈ 2 mg'],
  apple:['½ pomme','Pectine (fibres solubles) · polyphénols dans la peau · vitamine C ≈ 4 mg'],
  lentils:['80 g sec','Folates ≈ 360 µg · fer ≈ 6,5 mg (non héminique) · potassium ≈ 740 mg · magnésium ≈ 70 mg · zinc ≈ 2,5 mg'],
  quinoa:['40 g sec','Magnésium ≈ 80 mg · manganèse ≈ 0,8 mg · phosphore ≈ 180 mg · fer ≈ 1,8 mg · folates ≈ 50 µg'],
  brownrice:['40 g sec','Manganèse ≈ 1,5 mg · magnésium ≈ 55 mg · sélénium ≈ 9 µg · vitamine B3 ≈ 2 mg'],
  basmati:['40 g sec','Peu de micronutriments : c\'est une source d\'énergie digeste. Manganèse ≈ 0,4 mg'],
  wwpasta:['40 g sec','Manganèse ≈ 1,2 mg · magnésium ≈ 55 mg · sélénium ≈ 25 µg · vitamine B1'],
  bulgur:['40 g sec','Manganèse ≈ 1,2 mg · magnésium ≈ 65 mg · fer ≈ 1 mg · vitamine B3 ≈ 2 mg'],
  sweetpotato:['250 g cuit','Vitamine A ≈ 1 950 µg (bêta-carotène) · potassium ≈ 575 mg · vitamine C ≈ 30 mg · B6 ≈ 0,4 mg'],
  potato:['250 g cuit','Potassium ≈ 950 mg · vitamine C ≈ 20 mg · B6 ≈ 0,7 mg'],
  zucchini:['200 g','Potassium ≈ 500 mg · vitamine C ≈ 25 mg · folates ≈ 55 µg'],
  broccoli:['200 g','Vitamine C ≈ 120 mg · vitamine K ≈ 200 µg · folates ≈ 120 µg · potassium ≈ 600 mg'],
  greenbeans:['200 g','Vitamine K ≈ 90 µg · folates ≈ 65 µg · vitamine C ≈ 20 mg · potassium ≈ 400 mg'],
  greens:['50 g','Vitamine K ≈ 50 à 200 µg selon le mélange · folates ≈ 40 à 70 µg · bêta-carotène'],
  cucumber:['100 g','Eau (≈ 95 %) · potassium ≈ 150 mg · vitamine K ≈ 16 µg'],
  carrot:['100 g','Vitamine A ≈ 835 µg (bêta-carotène) · potassium ≈ 320 mg · vitamine K ≈ 13 µg'],
  olives:['6 olives','Sodium ≈ 300 mg (moins une fois rincées) · vitamine E ≈ 0,8 mg · polyphénols'],
  oil:['1 c.s.','Vitamine E ≈ 1,4 mg · polyphénols · acide oléique ≈ 7 g'],
  chicken:['150 g','Vitamine B3 ≈ 15 mg · B6 ≈ 1,2 mg · sélénium ≈ 30 µg · phosphore ≈ 320 mg · potassium ≈ 500 mg'],
  turkey:['170 g','Vitamine B3 ≈ 17 mg · B6 ≈ 1,4 mg · sélénium ≈ 38 µg · phosphore ≈ 340 mg · B12 ≈ 1 µg'],
  cod:['200 g','Iode ≈ 150 à 250 µg (très variable) · sélénium ≈ 60 µg · B12 ≈ 2 à 6 µg · phosphore ≈ 400 mg · potassium ≈ 750 mg'],
  salmon:['160 à 180 g','Oméga-3 EPA + DHA ≈ 2,5 à 3 g · vitamine D ≈ 15 µg · B12 ≈ 5,5 µg · sélénium ≈ 40 µg · B3 ≈ 15 mg'],
  beef:['200 g','Zinc ≈ 10 mg · fer héminique ≈ 4,5 mg · B12 ≈ 4,5 µg · B3 ≈ 11 mg · sélénium ≈ 35 µg'],
  mackerel:['120 g égoutté','Oméga-3 EPA + DHA ≈ 2 à 3 g · vitamine D ≈ 8 à 12 µg · B12 ≈ 10 µg · sélénium ≈ 50 µg'],
  sardine:['120 g égoutté','Oméga-3 EPA + DHA ≈ 1,5 à 2 g · calcium ≈ 400 mg (avec les arêtes) · vitamine D ≈ 6 à 10 µg · B12 ≈ 10 µg'],
  tuna:['120 g égoutté','Sélénium ≈ 90 µg · B3 ≈ 14 mg · B12 ≈ 3 µg · vitamine D ≈ 2 à 4 µg'],
  shrimp:['150 g','Iode ≈ 100 à 200 µg (variable) · sélénium ≈ 50 µg · B12 ≈ 2 µg · zinc ≈ 2,5 mg'],
  pork:['150 g','Vitamine B1 ≈ 1,3 mg · B6 ≈ 0,8 mg · sélénium ≈ 45 µg · zinc ≈ 3 mg'],
  tofu:['200 g','Calcium ≈ 250 à 600 mg s\'il est coagulé au calcium (étiquette) · fer ≈ 5 mg · magnésium ≈ 70 mg'],
  tempeh:['200 g','Magnésium ≈ 160 mg · fer ≈ 5 mg · manganèse ≈ 2,5 mg · B2 ≈ 0,7 mg'],
  seitan:['150 g','Sélénium ≈ 40 µg · fer ≈ 2 à 5 mg selon la marque · peu de lysine : complète avec les lentilles']
};
/* poids de référence (base de pesée) des valeurs ci-dessus : les chiffres sont remis à l'échelle de la portion réelle */
const MREF={egg:165,avocado:70,almonds:20,pumpkin:20,bread:50,breadgf:50,whey:30,pea:30,pmilk:200,banana:60,berries:100,flax:10,skyr:100,soyyog:100,tahini:10,oats:60,apple:75,lentils:80,quinoa:40,brownrice:40,basmati:40,wwpasta:40,bulgur:40,
  sweetpotato:300,potato:288,zucchini:200,broccoli:200,greenbeans:200,greens:50,cucumber:100,carrot:100,olives:20,oil:10,chicken:150,turkey:170,cod:200,salmon:170,beef:200,mackerel:120,sardine:120,tuna:120,shrimp:150,pork:150,tofu:200,tempeh:200,seitan:150};
function sig(x){ if(x<=0) return '0'; const m=x>=100?(x>=1000?50:10):(x>=20?5:(x>=10?1:(x>=2?0.5:(x>=0.2?0.1:0.05)))); const v=Math.round(x/m)*m; return (v>=1000?nf(v):String(Math.round(v*100)/100).replace('.',',')); }
function microTxt(it){
  const k=it.g/(MREF[it.food]||it.g);
  if(Math.abs(k-1)<0.04) return MICRO[it.food][1];
  const num=t=>parseFloat(t.replace(/[\s\u202f\u00a0]/g,'').replace(',','.'));
  return MICRO[it.food][1].replace(/≈ ([\d\s\u202f\u00a0,]*\d)( à ([\d\s\u202f\u00a0,]*\d))? (mg|µg|g)(?! pour)/g,(m,a,b,c,u)=>'≈ '+sig(num(a)*k)+(c?' à '+sig(num(c)*k):'')+' '+u);
}
function microCard(p,pl,W){
  const groups=[['Petit-déjeuner',pl.pd],['Déjeuner',pl.dej],['Collation',pl.col],['Dîner',pl.din]];
  let h='<details class="card tight"><summary>Micronutriments par aliment</summary><div class="sm" style="margin-top:10px"><p class="muted">Ce que chaque aliment de ta journée apporte de plus notable, pour ta portion du jour. Ordres de grandeur des tables de composition (± 20 % selon le produit et la cuisson).</p>';
  groups.forEach(g=>{ const m=g[1]; if(!m||m.type!=='ks') return;
    h+='<div class="over" style="margin-top:14px">'+g[0]+'</div><table><tbody>'+m.items.filter(i=>MICRO[i.food]).map(i=>'<tr><td style="width:38%;vertical-align:top"><b>'+K.FOODS[i.food].n+'</b><br><span class="muted">'+qty(i).replace(/<small>.*?<\/small>/g,'').trim()+'</span></td><td>'+microTxt(i)+'</td></tr>').join('')+'</tbody></table>'; });
  /* repères du jour : situation qualitative du plan, sans conseil de complément */
  const D=K.allowed(p,'dinner'), L=K.allowed(p,'lunch'), all=D.concat(L);
  const tag=id=>all.some(x=>K.PROT[x].t.indexOf(id)>=0);
  const dairy=!K.has(p,'milk'), fatty=W.some(s=>s&&s.dinProt&&K.PROT[s.dinProt].t.indexOf('fatty')>=0), animal=tag('meat')||tag('fish')||tag('shell');
  const f=p.sex==='f', ok='<b>Couvert</b>', mid='<b>Tout juste</b>', warn='<b style="color:var(--accent)">À surveiller</b>';
  const rows=[
    ['Folates (B9)','330 µg',ok+' · lentilles, légumes verts'],
    ['Fer',f?'11 à 16 mg':'11 mg',(animal?ok:mid)+' · lentilles'+(animal?', viande ou poisson':'')+'. Fer végétal moins bien absorbé : le citron aide'+(f?'. Besoin plus élevé en cas de règles abondantes':'')],
    ['Magnésium',f?'300 mg':'380 mg',ok+' · légumineuses, céréales complètes, oléagineux'],
    ['Potassium','3 500 mg',ok+' · légumes, féculents, fruits'],
    ['Zinc',f?'≈ 9 mg':'≈ 11 mg',(animal?ok:mid)+(animal?' · viandes, œufs, légumineuses':' · légumineuses, céréales complètes, graines')],
    ['Vitamine A',f?'650 µg':'750 µg',ok+' · carotte, patate douce (bêta-carotène)'],
    ['Vitamine C','110 mg',mid+' · crudités, légumes, citron. Un fruit en plus suffit à passer au-dessus'],
    ['Vitamine B12','4 µg',(animal?ok+' · viande, poisson, œufs':warn+' · presque absente d\'une alimentation végétarienne')],
    ['Oméga-3 EPA + DHA','500 mg',(fatty?ok+' en moyenne sur la semaine · un poisson gras':warn+' · aucun poisson gras dans ta rotation')],
    ['Calcium','950 mg',((pl.pd&&pl.pd.kind==='skyr')?mid:warn)+' · '+(dairy?'skyr, ':'')+'lait végétal seulement s\'il est enrichi (≈ 120 mg pour 100 ml sur l\'étiquette)'],
    ['Iode','150 µg',warn+' · apport irrégulier (poisson blanc, laitages). Le sel iodé est le repère simple'],
    ['Vitamine D','15 µg',warn+' · l\'alimentation ne suffit presque jamais, le soleil fait le reste']
  ];
  h+='<div class="over" style="margin-top:18px">Repères du jour</div><table><thead><tr><th>Nutriment</th><th>Référence</th><th>Avec ce plan</th></tr></thead><tbody>'+rows.map(r=>'<tr><td style="vertical-align:top">'+r[0]+'</td><td style="vertical-align:top;white-space:nowrap">'+r[1]+'</td><td>'+r[2]+'</td></tr>').join('')+'</tbody></table>'+
    '<p class="muted" style="margin-top:10px">Références : apports conseillés pour un adulte (ANSES). Ce sont des repères, pas un bilan : au-dessus de la référence, aucun bénéfice démontré. « À surveiller » ne veut pas dire « à complémenter ». Un doute se tranche avec ton médecin, par une prise de sang (ferritine, B12, vitamine D).</p></div></details>';
  return h;
}
/* ---------- repas d'urgence : 5 minutes, sans boîte du batch ----------
   Chaque repas est recalculé pour tenir l'énergie et les protéines du repas qu'il remplace.
   Produits du placard : valeurs moyennes d'étiquette, pour 100 g. */
const UF={tortilla:{n:'Tortilla complète',m:[300,9,50,6],u:62,ul:'tortilla'},gftortilla:{n:'Tortilla sans gluten',m:[290,5,52,6],u:62,ul:'tortilla'},
  hummus:{n:'Houmous',m:[300,7,10,25]},pouch:{n:'Céréales et légumineuses, sachet micro-ondes',m:[150,6,24,3]},gfpouch:{n:'Quinoa ou riz aux lentilles, sachet micro-ondes sans gluten',m:[150,5,25,3]},
  ricepouch:{n:'Riz basmati cuit, sachet micro-ondes',m:[140,3,30,1.5]},spinach:{n:'Épinards surgelés',m:[25,3,1,0.5]},rocket:{n:'Roquette',m:[25,2.5,2,0.5]}};
const uMac=(id,g)=>{ const f=UF[id], m=f?f.m:[F[id].m.kcal,F[id].m.p,F[id].m.g,F[id].m.l]; return {kcal:m[0]*g/100,p:m[1]*g/100}; };
const uName=id=>(UF[id]?UF[id].n:F[id].n).replace(/ \(boîte, égoutté(e?s?)\)/,', égoutté$1');
function urgQty(id,g){ if(id==='egg') return Math.round(g/55)+' œuf'+(g>55?'s':''); const f=UF[id]; if(f&&f.u){ const n=Math.round(g/f.u*2)/2; return String(n).replace('.5',',5').replace(/^0,5$/,'½')+' '+f.ul+(n>1?'s':''); }
  if(id==='hummus') return Math.round(g/20)+' c.s.'; if(id==='oil') return g<=5?'1 c.c.':'1 c.s.'; return g+' g'; }
/* cherche, parmi des quantités réalistes, celles qui serrent le mieux la cible du repas remplacé */
function urgFit(def,T){ let best=null;
  const ex=def.extra?def.extra.opts:[0];
  def.starch.opts.forEach(sg=>def.prot.opts.forEach(pg=>ex.forEach(eg=>{ const xt=eg?[[def.extra.id,eg]]:[]; const items=def.fix.concat([[def.starch.id,sg],[def.prot.id,pg]],xt); let k=0,pr=0; items.forEach(i=>{ const m=uMac(i[0],i[1]); k+=m.kcal; pr+=m.p; });
    const sc=Math.abs(k-T.kcal)/T.kcal+Math.abs(pr-T.p)/T.p*0.8+(pr<T.p*0.9?0.15:0)+(eg?0.02:0); if(!best||sc<best.sc) best={sc,k,pr,items:[[def.prot.id,pg],[def.starch.id,sg]].concat(def.fix,xt)}; })));
  return best; }
const range=(a,b,st)=>{ const o=[]; for(let x=a;x<=b+1e-9;x+=st) o.push(x); return o; };
function urgentMeals(p,forK){
  const ok=id=>K.dietOK(id,p), gl=!K.has(p,'gluten');
  const can=['tuna','sardine','mackerel'].filter(ok), fat=['sardine','mackerel'].filter(ok);
  const protOpt=id=>id==='egg'?range(110,330,55):(id==='chickpeas'?range(100,350,50):range(60,280,20));
  const p1=ok('tuna')?'tuna':(can[0]||(ok('egg')?'egg':(ok('tofu')?'tofu':'chickpeas')));
  const p2=fat[0]||(ok('tuna')?'tuna':(ok('egg')?'egg':(ok('tofu')?'tofu':'chickpeas')));
  const p3=ok('egg')?'egg':(ok('tofu')?'tofu':(ok('cod')?'cod':'chicken'));
  const tor=gl?'tortilla':'gftortilla';
  const defs={wrap:{name:'Wrap complet',min:3,how:(K.has(p,'sesame')?'Écrase l\'avocat sur la tortilla':'Tartine le houmous')+', garnis, roule. Aucune cuisson.',why:'Aucune cuisson, se prépare et se mange partout.',fix:[[K.has(p,'sesame')?'avocado':'hummus',40],['rocket',30],['cucumber',100]],starch:{id:tor,opts:[62,93,124,155,186,217,248]},prot:{id:p1,opts:protOpt(p1)}},
    bowl:{name:'Bol express',min:3,how:'Sachet 2 min au micro-ondes. Verse dessus l\'huile, 1 c.s. de jus de citron et 1 c.s. de persil, mélange, puis pose la protéine.',why:'Un vrai bol chaud en 3 minutes, riche en fibres.',fix:[['oil',5]],starch:{id:gl?'pouch':'gfpouch',opts:[125,190,250,315,375]},prot:{id:p2,opts:protOpt(p2)}},
    hot:{name:({egg:'Œufs, riz, épinards',tofu:'Tofu, riz, épinards',cod:'Poisson blanc, riz, épinards',chicken:'Poulet, riz, épinards'})[p3],min:p3==='egg'?5:8,how:(p3==='egg'?'Omelette ou œufs brouillés à feu moyen':(p3==='tofu'?'Tofu en dés à la poêle, feu moyen-vif':(p3==='cod'?'Filet surgelé à la poêle, feu moyen':'Filet aplati à la poêle, feu moyen-vif')))+', avec l\'huile, 1 pincée de sel et 1 c.c. de paprika doux. Épinards réchauffés, riz 2 min au micro-ondes, un filet de citron sur le tout.',why:'Chaud, digeste, peu de gras : le plus proche d\'un dîner du plan.',fix:[['spinach',150],['oil',5]],starch:{id:'ricepouch',opts:range(75,350,25)},prot:{id:p3,opts:p3==='egg'?range(110,275,55):range(100,280,20)},extra:p3==='egg'&&(!K.has(p,'milk')&&p.diet!=='vegan')?{id:'skyr',opts:[0,150,200,250,300]}:null}};
  const order=forK==='din'?['hot','bowl','wrap']:['wrap','bowl','hot'];
  return {order,defs,can};
}
const URG_STOCK=p=>{ const ok=id=>K.dietOK(id,p), gl=!K.has(p,'gluten'), o=[];
  ['tuna','sardine','mackerel'].filter(ok).forEach(x=>o.push([x,({tuna:'Thon au naturel',sardine:'Sardines',mackerel:'Maquereau au naturel'})[x],'2 boîtes']));
  o.push(['tortilla',gl?'Tortillas complètes':'Tortillas sans gluten','1 paquet'],['pouch',gl?'Céréales et légumineuses, sachets micro-ondes':'Quinoa ou riz aux lentilles, sachets sans gluten','2 sachets'],['ricepouch','Riz basmati, sachets micro-ondes','2 sachets'],K.has(p,'sesame')?['avocado','Avocat','1']:['hummus','Houmous','1 pot'],['spinach','Épinards surgelés','1 sac']);
  if(ok('egg')){ o.push(['egg','Œufs','6']); if((!K.has(p,'milk')&&p.diet!=='vegan')) o.push(['skyr','Skyr nature','1 grand pot']); } else if(ok('tofu')) o.push(['tofu','Tofu ferme nature','2 blocs']); return o; };
/* courses : viandes et poissons annoncés en portions prêtes, pour ne rien avoir à couper ni à peser au moment du repas */
const PORTION_HOW={chicken:'en escalopes ou en filets',turkey:'en escalopes ou en filets',
  beef:'en steaks hachés',tuna:'en boîtes, au naturel',sardine:'en boîtes, au naturel',mackerel:'en boîtes, au naturel : le poids égoutté varie selon la marque, lis l\'étiquette',salmon:'en pavés, en paquet au rayon frais ou surgelé',cod:'en filets surgelés',
  pork:'en filet mignon, environ 450 g la pièce : coupe ta portion en médaillons et congèle le reste',tempeh:'en paquets',seitan:'en paquets',
  shrimp:'cuites, décortiquées, en barquettes',tofu:'en blocs'};
let _cut=null;
const UNIT_N={beef:['steak','steaks'],salmon:['pavé','pavés'],cod:['filet','filets'],turkey:['escalope','escalopes'],shrimp:['barquette','barquettes'],tuna:['boîte','boîtes'],sardine:['boîte','boîtes'],tofu:['bloc','blocs'],tempeh:['paquet','paquets'],seitan:['paquet','paquets']};
/* épicerie, frais, surgelés : conditionnements courants (fiche 10), pour dire combien en acheter */
const PACK={skyr:[450,'pot','pots'],berries:[450,'sachet','sachets'],lentils:[500,'paquet','paquets'],quinoa:[400,'paquet','paquets'],greens:[125,'sachet','sachets'],bread:[500,'pain','pains'],breadgf:[400,'pain','pains'],pmilk:[1000,'brique','briques'],olives:[160,'bocal','bocaux'],greenbeans:[1000,'sachet','sachets']};
/* ---------- fiches produit (v2.07, demande de JC) : d = ce que c'est, g = le goût, h = l'intérêt santé, s = par quoi le remplacer à quantité égale ----------
   h : seulement des effets reconnus dans l'UE (règlement 432/2012), dans leur formulation, pour un aliment qui est « source » du nutriment.
   Épices : rien n'est établi à ½ ou 1 c.c., et on le dit. Aucune promesse de prévention ni de traitement. Aucun remplacement ne doit contenir un allergène déclaré. */
const SP_H='Du goût sans calories ni sel ajouté. Aucun effet santé établi à cette dose.';
const INFO={
  'S:paprika fumé':{d:'Poivron rouge séché au feu de bois, puis moulu. Spécialité espagnole (pimentón).',g:'Fumé, doux, légèrement sucré.',s:'Paprika doux, sans la note fumée.'},
  'S:paprika doux':{d:'Poivron rouge séché et moulu, sans piquant.',g:'Doux, rond, un peu sucré.',s:'Paprika fumé.'},
  'S:ail en poudre':{d:'Ail séché puis moulu. Choisis-le pur : le « sel d\'ail » est surtout du sel.',g:'Ail doux, moins fort que l\'ail frais.',s:'Une demi-gousse d\'ail frais râpée.'},
  'S:curry doux':{d:'Mélange d\'épices moulues : curcuma, coriandre, cumin, fenugrec, selon la marque.',g:'Chaud et parfumé, sans piquer.',s:'Moitié curcuma, moitié cumin.',a:'Certains mélanges contiennent de la moutarde ou du céleri : lis l\'étiquette en cas d\'allergie.'},
  'S:curcuma':{d:'Racine de la famille du gingembre, séchée et moulue. C\'est elle qui colore le curry en jaune.',g:'Terreux, un peu amer. Il colore beaucoup, il tache aussi.',h:'Du goût et de la couleur sans calories ni sel. Malgré sa réputation, aucun effet santé établi à cette dose.',s:'Curry doux.'},
  'S:herbes de Provence':{d:'Mélange d\'herbes séchées : thym, romarin, origan, sarriette.',g:'Garrigue, résineux, un peu poivré.',s:'Thym ou origan séché.'},
  'S:cumin':{d:'Petite graine séchée, moulue. La base des cuisines du Maghreb, du Moyen-Orient et de l\'Inde.',g:'Chaud, terreux, très présent : respecte la dose.',s:'Curry doux.'},
  'S:coriandre moulue':{d:'La graine de la coriandre, séchée et moulue. Rien à voir avec le goût des feuilles fraîches.',g:'Doux, citronné, un peu noisette.',s:'Cumin, moitié moins.'},
  'S:thym':{d:'Herbe aromatique du bassin méditerranéen, ici séchée.',g:'Boisé, légèrement citronné.',s:'Herbes de Provence ou origan.'},
  'S:origan':{d:'Herbe méditerranéenne séchée, cousine de la marjolaine. L\'herbe de la pizza.',g:'Chaud, un peu poivré.',s:'Thym ou herbes de Provence.'},
  'S:za\'atar':{d:'Mélange du Moyen-Orient : thym ou origan, graines de sésame et sumac.',g:'Herbes, sésame grillé, pointe acidulée.',h:'Du goût sans calories. Beaucoup de marques ajoutent du sel : choisis-le sans. Aucun effet santé établi à cette dose.',s:'Thym séché.',w:'Rayon cuisine du monde ou épicerie orientale.',a:'Contient du sésame.'},
  'S:sumac':{d:'Baie rouge d\'un arbuste méditerranéen, séchée et moulue. Très utilisée au Liban et en Turquie.',g:'Acidulé, comme un citron doux. Ne pique pas.',s:'Un filet de citron en plus.',w:'Rayon cuisine du monde ou épicerie orientale.',a:'Même famille que la noix de cajou et la pistache : à éviter si tu y es allergique.'},
  lentils:{d:'Légumineuse, la petite lentille verte qui reste ferme à la cuisson.',g:'Doux, terreux, un peu noisette.',h:'Riches en fibres, source de protéines, de fer et de folates. Le fer et les folates contribuent à réduire la fatigue. Le citron aide : la vitamine C accroît l\'absorption du fer.'},
  chickpeas:{d:'Légumineuse, ici déjà cuite, en bocal. Rince-les pour retirer une partie du sel.',g:'Doux, crémeux.',h:'Source de fibres et de protéines végétales. Les protéines contribuent au maintien de la masse musculaire.'},
  quinoa:{d:'Petite graine des Andes, cuisinée comme une céréale, naturellement sans gluten. Rince-la : son enveloppe est amère.',g:'Doux, noisette, légèrement croquant.',h:'Source de magnésium, qui contribue à réduire la fatigue et à une fonction musculaire normale.'},
  brownrice:{d:'Riz qui a gardé son enveloppe, le son.',g:'Noisette, plus ferme que le riz blanc.',h:'Source de manganèse, qui contribue à un métabolisme énergétique normal. Plus de fibres que le riz blanc.'},
  basmati:{d:'Riz blanc long et parfumé, d\'Inde et du Pakistan.',g:'Léger, parfumé, grains bien séparés.',h:'Surtout de l\'énergie. Peu de vitamines et de fibres.'},
  wwpasta:{d:'Pâtes de blé dur faites avec le grain entier.',g:'Plus rustique que les pâtes blanches.',h:'Riches en fibres, source de manganèse, qui contribue à un métabolisme énergétique normal.'},
  bulgur:{d:'Blé dur précuit, séché et concassé.',g:'Doux, noisette, proche de la semoule.',h:'Source de fibres et de manganèse, qui contribue à un métabolisme énergétique normal.'},
  oats:{d:'Grains d\'avoine aplatis. Prends les gros flocons, sans sucre ajouté.',g:'Doux, lacté, un peu noisette.',h:'Leurs fibres, les bêta-glucanes, contribuent au maintien d\'une cholestérolémie normale (taux de cholestérol). L\'effet demande 3 g par jour, soit environ 75 g de flocons.',a:p=>K.has(p,'gluten')?'Prends-les certifiés sans gluten : les flocons classiques en contiennent des traces.':''},
  bread:{d:'Pain de farine complète, levé au levain et non à la levure. Vérifie « complet » sur l\'étiquette.',g:'Légèrement acide, mie dense.',h:'Riche en fibres, source de manganèse, qui contribue à un métabolisme énergétique normal.'},
  breadgf:{d:'Pain à base de riz, de sarrasin ou de maïs, sans blé. Cherche « complet » et plus de 5 g de fibres pour 100 g.',g:'Doux, meilleur toasté.',h:'Surtout de l\'énergie. Les fibres et les vitamines varient beaucoup d\'une marque à l\'autre.'},
  rye:{d:'Pain dense et sombre de farine de seigle complète, classique du nord de l\'Europe.',g:'Corsé, un peu acide.',h:'Riche en fibres. Les fibres de seigle contribuent à une fonction intestinale normale.'},
  whey:{d:'Protéine du lait en poudre, filtrée pour enlever presque tout le lactose et le gras. « Nature » : sans arôme ni édulcorant.',g:'Neutre, légèrement lacté.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire.'},
  pea:{d:'Protéine extraite du pois jaune, en poudre. L\'équivalent végétal de la protéine de lait.',g:'Végétal, un peu terreux : la banane l\'adoucit.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire.'},
  pmilk:{d:p=>'Boisson végétale'+(l=>l.length?' : '+l.join(' ou '):'')([K.has(p,'nuts')?'':'amande',K.has(p,'soy')?'':'soja',K.has(p,'gluten')?'':'avoine'].filter(Boolean))+'. Choisis « sans sucres ajoutés » et enrichie en calcium.',g:'Léger, neutre.',h:'Peu de nutriments au naturel. Enrichie, elle apporte du calcium, nécessaire au maintien d\'une ossature normale.'},
  almonds:{d:'Fruit à coque, ici entier, ni grillé ni salé.',g:'Doux, croquant.',h:'Riches en vitamine E, qui contribue à protéger les cellules contre le stress oxydatif, et en magnésium, qui contribue à réduire la fatigue.',s:'Noisettes nature.'},
  walnuts:{d:'La noix sans sa coque. Garde le sachet fermé, au frais : elle rancit vite.',g:'Boisé, un peu amer.',h:'Riches en oméga-3 végétaux. Les noix contribuent à améliorer l\'élasticité des vaisseaux sanguins, avec 30 g par jour.'},
  pumpkin:{d:'Graines de courge décortiquées, vertes, ni grillées ni salées.',g:'Doux, noisette.',h:'Riches en magnésium, qui contribue à réduire la fatigue et à une fonction musculaire normale.',s:'Graines de tournesol nature.'},
  flax:{d:'Petite graine brune, moulue. Entière, elle traverse le corps sans être digérée. Une fois ouverte : au frigo.',g:'Très discret, un peu noisette.',h:'Très riches en oméga-3 végétal (ALA), qui contribue au maintien d\'une cholestérolémie normale (taux de cholestérol) avec 2 g par jour : environ 1 c.s.'},
  tahini:{d:'Purée de graines de sésame. La base du houmous.',g:'Sésame grillé, un peu amer.',h:'Riche en graisses insaturées et en magnésium, qui contribue à réduire la fatigue.',a:'Contient du sésame.'},
  oil:{d:'Jus d\'olives pressées. Prends « vierge extra », la moins transformée.',g:'Fruité, parfois un peu piquant : c\'est normal.',h:'Riche en graisses insaturées : remplacer des graisses saturées par des insaturées contribue au maintien d\'une cholestérolémie normale (taux de cholestérol). Source de vitamine E.'},
  olives:{d:'Olives cueillies avant maturité, conservées dans l\'eau salée. Rince-les.',g:'Salé, un peu amer.',h:'Graisses insaturées, mais du sel : c\'est pour cela que la portion est petite.'},
  avocado:{d:'Fruit à chair grasse. Mûr quand il cède sous le pouce. Pas mûr : dans un sac avec une banane.',g:'Doux, beurré.',h:'Source de potassium, qui contribue au maintien d\'une pression sanguine normale. Fibres et graisses insaturées.'},
  banana:{d:'Plus elle est mûre, plus elle est sucrée : prends-la jaune, sans trop de taches.',h:'Source de potassium, qui contribue à une fonction musculaire normale, et de vitamine B6, qui contribue à réduire la fatigue.'},
  apple:{d:'Garde la peau, bien lavée : elle contient une bonne partie des fibres.',h:'Des fibres et du volume pour peu de calories. Pas d\'effet santé particulier reconnu.'},
  berries:{d:'Surgelées, elles sont cueillies mûres et se gardent des mois.',g:'Acidulé, peu sucré.',h:'Peu sucrées, avec des fibres. Leurs pigments (anthocyanes) sont étudiés, mais aucun effet n\'est reconnu à ce jour.',s:'Framboises ou mélange de fruits rouges surgelés.'},
  sweetpotato:{d:'Racine à chair orange, sans lien de famille avec la pomme de terre.',g:'Doux, sucré.',h:'Très riche en vitamine A (bêta-carotène), qui contribue au maintien d\'une vision normale et au fonctionnement normal du système immunitaire.'},
  potato:{d:'Prends une variété à chair ferme : elle tient à la vapeur.',h:'Source de potassium, qui contribue au maintien d\'une pression sanguine normale.'},
  egg:{d:'Code 0 (bio) ou 1 (plein air) imprimé sur la coquille : les poules sortent.',h:'Source de protéines, qui contribuent au maintien de la masse musculaire, et de choline, qui contribue à un métabolisme lipidique normal.'},
  skyr:{d:'Laitage islandais écrémé et égoutté, entre le yaourt et le fromage frais.',g:'Épais, doux, un peu acide.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire. Source de calcium, nécessaire au maintien d\'une ossature normale.'},
  soyyog:{d:'Boisson de soja fermentée comme un yaourt. Choisis-le nature, enrichi en calcium.',g:'Doux, un peu végétal.',h:'Source de protéines végétales, qui contribuent au maintien de la masse musculaire.'},
  cottage:{d:'Fromage frais en petits grains, peu gras.',g:'Lacté, légèrement salé.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire. Il contient du sel : n\'en rajoute pas.'},
  greens:{d:'Mélange de jeunes feuilles : épinard, roquette, laitue.',g:'Frais, parfois poivré.',h:'Source de folates, qui contribuent à réduire la fatigue, et de vitamine K, qui contribue à une coagulation sanguine normale.',s:'Mâche ou roquette.'},
  cucumber:{d:'Garde la peau, bien lavée.',h:'95 % d\'eau, presque aucune calorie : du volume et du croquant.'},
  carrot:{d:'À râper à la minute.',h:'Riche en vitamine A (bêta-carotène), qui contribue au maintien d\'une vision normale. L\'huile de la vinaigrette aide à l\'absorber.'},
  mveg:{d:'Épinards et poivron déjà lavés et coupés. Ils vont dans les muffins encore surgelés.',h:'Source de folates, qui contribuent à réduire la fatigue, et de vitamine C, qui accroît l\'absorption du fer.'},
  greenbeans:{d:'Gousses cueillies jeunes. Surgelés, ils sont déjà équeutés.',g:'Doux, végétal.',h:'Source de fibres et de vitamine K, qui contribue à une coagulation sanguine normale.'},
  chicken:{d:'Le blanc, sans la peau : le morceau le plus maigre.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire. Source de niacine (B3), qui contribue à réduire la fatigue.'},
  turkey:{d:'Le blanc de dinde, aussi maigre que le poulet, un peu plus ferme.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire. Source de vitamine B6, qui contribue à réduire la fatigue.'},
  beef:{d:'Bœuf haché à 5 % de matière grasse, le plus maigre du rayon.',h:'Riche en protéines. Source de fer, qui contribue à réduire la fatigue et à une fonction cognitive normale, et de vitamine B12. 500 g de viande rouge par semaine au plus.'},
  pork:{d:'Muscle du dos, le morceau le plus tendre et l\'un des plus maigres du porc.',g:'Doux, fondant.',h:'Riche en protéines. Source de vitamine B1 (thiamine), qui contribue à un métabolisme énergétique normal.'},
  cod:{d:'Poissons blancs très maigres de la même famille. Au rayon surgelé, prends des filets nature, non panés.',g:'Doux, peu marqué : la sauce fait le goût.',h:'Riche en protéines. Source d\'iode, qui contribue à une fonction cognitive normale, et de sélénium.'},
  salmon:{d:'Poisson gras. Le pavé est coupé dans le filet, avec ou sans la peau.',g:'Fondant, marqué.',h:'Riche en oméga-3 EPA et DHA, qui contribuent à une fonction cardiaque normale avec 250 mg par jour. Source de vitamine D.'},
  mackerel:{d:'Petit poisson gras, déjà cuit en boîte. « Au naturel » : sans huile ni sauce.',g:'Marqué, iodé.',h:'Riche en oméga-3 EPA et DHA, qui contribuent à une fonction cardiaque normale avec 250 mg par jour. Source de vitamine D.'},
  sardine:{d:'Petit poisson gras, déjà cuit en boîte. Les arêtes se mangent.',g:'Marqué, iodé.',h:'Riches en oméga-3 EPA et DHA, qui contribuent à une fonction cardiaque normale avec 250 mg par jour. Avec les arêtes, source de calcium.'},
  tuna:{d:'Thon cuit en boîte. « Au naturel » : dans l\'eau, sans huile.',g:'Doux, ferme.',h:'Riche en protéines et en sélénium, qui contribue au fonctionnement normal du système immunitaire. 3 fois par semaine au plus, à cause du mercure.'},
  shrimp:{d:'Déjà cuites et sans carapace : il n\'y a qu\'à les réchauffer.',g:'Doux, iodé, un peu sucré.',h:'Riches en protéines. Source d\'iode, qui contribue à une fonction cognitive normale, et de vitamine B12.'},
  tofu:{d:'Lait de soja caillé puis pressé, un peu comme un fromage. « Ferme » pour qu\'il tienne à la poêle.',g:'Presque neutre : il prend le goût des épices.',h:'Source de protéines végétales, qui contribuent au maintien de la masse musculaire. Du calcium s\'il est préparé avec : regarde l\'étiquette.'},
  tempeh:{d:'Graines de soja entières, fermentées et pressées en bloc. Spécialité d\'Indonésie.',g:'Noisette, champignon.',h:'Riche en protéines végétales. Source de magnésium, qui contribue à réduire la fatigue.',w:'Rayon frais végétarien ou magasin bio.'},
  seitan:{d:'Protéine du blé (gluten), cuite dans un bouillon.',g:'Ferme, proche de la viande, souvent salé.',h:'Riche en protéines, qui contribuent au maintien de la masse musculaire.',w:'Rayon frais végétarien ou magasin bio.',a:'C\'est du gluten pur.'}
};
/* la fiche : définition d'abord, puis une ligne par repère */
function infoHTML(id,p){ const x=INFO[id]; if(!x) return ''; const v=k=>typeof x[k]==='function'?x[k](p):x[k], h=v('h')||(id.slice(0,2)==='S:'?SP_H:''), li=(t,k)=>k?'<div><dt>'+t+'</dt><dd>'+k+'</dd></div>':'';
  return '<p class="infd">'+v('d')+'</p><dl class="inf">'+li('Goût',v('g'))+li('Intérêt santé',h)+li('À la place',v('s'))+li('Où le trouver',v('w'))+li('Allergie',v('a'))+'</dl>'; }
const PACK_TIP={bread:'Congèle le reste en tranches.',breadgf:'Congèle le reste en tranches.',greens:'Un sachet ouvert tient mal : achète en deux fois si ton batch dépasse 4 jours.',berries:'Surgelé : le reste se garde.',lentils:'Le reste se garde pour le batch suivant.',quinoa:'Le reste se garde pour le batch suivant.'};
function packTxt(i){ const P=PACK[i.id]; if(!P||!i.g) return ''; const n=Math.max(1,Math.ceil(i.g/P[0]-0.02)), left=n*P[0]-i.g;
  return ' <small>'+(i.basis?'('+i.basis+') · ':'')+'<b style="font-family:inherit;font-size:inherit;font-weight:600;color:var(--ink)">'+n+' '+P[n>1?2:1]+' de '+(P[0]>=1000?(P[0]/1000)+' '+(i.id==='pmilk'?'L':'kg'):P[0]+' g')+'</b>'+(left>P[0]*0.25&&PACK_TIP[i.id]?'<br>'+PACK_TIP[i.id]:'')+'</small>'; }
function portionTxt(B,id,basis){ const x=(B.prot||[]).find(q=>q.food===id); if(!x||!PORTION_HOW[id]||!x.ps||!x.ps.length) return '';
  const by={}; x.ps.forEach(g=>{ const r=Math.round(g/5)*5; by[r]=(by[r]||0)+1; });
  const parts=Object.keys(by).map(Number).sort((a,b)=>b-a).map(g=>by[g]+' × '+nf(g)+' g');
  const c=+(Object.assign({},K.CUT_STD,S.profile.cut)[id])||0, std=!(S.profile.cut&&S.profile.cut[id]!=null), pl=(x.plan||[]).map(g=>Math.round(g/5)*5).filter((v,i,a)=>a.indexOf(v)===i).sort((a,b)=>a-b);
  /* viande fraîche dont la portion ne tombe sur aucune pièce entière : une barquette à partager, sans peser */
  const shareTxt=()=>{ if(['chicken','turkey'].indexOf(id)<0) return ''; const gs=x.ps.map(g=>Math.round(g/10)*10); if(!gs.every(g=>g===gs[0])) return ''; const g=gs[0], n=gs.length, B_=t=>'<b style="font-family:inherit;font-size:inherit;font-weight:600;color:var(--ink)">'+t+'</b>';
    if(n===1) return B_('1 barquette d\'environ '+nf(g)+' g')+'.';
    if(n===2) return B_('1 barquette d\'environ '+nf(2*g)+' g')+' : la moitié par repas, sans peser.';
    const k=Math.floor(n/2); return B_(k+' barquette'+(k>1?'s':'')+' d\'environ '+nf(2*g)+' g')+' : la moitié '+(k>1?'d\'une barquette ':'')+'par repas, sans peser'+(n%2?', plus une portion d\'environ '+nf(g)+' g':'')+'.'; };
  let fmt='', un='';
  if(x.units&&x.units.length===x.ps.length){ const u=x.units[0].u, same=x.units.every(q=>q.u===u&&q.n===x.units[0].n), tot=x.units.reduce((a,q)=>a+q.n,0);
    if(x.units.every(q=>q.u===u)) un='<br><b style="font-family:inherit;font-size:inherit;font-weight:600;color:var(--ink)">Soit '+tot+' '+(UNIT_N[id]||['pièce','pièces'])[tot>1?1:0]+' de '+u+' g à acheter</b>'+(same?' : '+x.units[0].n+' par repas':'')+'.'+(std&&id==='salmon'?' Les pavés en paquet font 125 à 150 g selon l\'enseigne. Chez le poissonnier, demande ta portion exacte.':'')+(std&&id==='beef'?(u===100?' C\'est le format surgelé. En frais, les steaks font plutôt 125 à 130 g.':' C\'est le format frais courant. En surgelé, les steaks font plutôt 100 g.'):''); }
  if(_cut===id) fmt='<span class="cutf" data-stop="1"><label for="cutIn">Poids d\'une tranche, d\'un pavé ou d\'un steak en magasin</label><span class="row" style="gap:8px;align-items:center"><input id="cutIn" type="number" inputmode="numeric" min="50" max="400" step="5" value="'+(c||'')+'" placeholder="150"><span>g</span><button type="button" class="btn sm" data-a="cutsave|'+id+'">Enregistrer</button>'+(c?'<a href="#" data-a="cutdel|'+id+'">Revenir à la portion exacte</a>':'')+'</span></span>';
  else if(K.CUT_UNIT[id]) fmt=c&&!std?(x.units?'<br><span class="cutok">Calé sur ton format de '+nf(c)+' g (plan : '+pl.map(nf).join(' ou ')+' g). <a href="#" data-a="cut|'+id+'">Modifier</a></span>':'<br>Avec un format de '+nf(c)+' g, on s\'éloigne trop de ta portion de '+pl.map(nf).join(' ou ')+' g : pèse-la une fois en rentrant. <a href="#" data-a="cut|'+id+'">Modifier</a>'):((!x.units||!x.units.length)&&std?(shareTxt()?'<br>Cherche '+shareTxt()+' ':'<br>En magasin : '+UNIT_N[id][1]+' d\'environ '+K.CUT_UNIT[id].slice().sort((a,b)=>a-b).join(' ou ')+' g. Ta portion ne tombe pas sur un nombre entier : pèse-la une fois en rentrant. '):'<br>')+'<a href="#" data-a="cut|'+id+'">Autre poids en magasin ?</a>';
  else if(c&&x.fit) fmt='<br><span class="cutok">Calé sur '+(std?'le format courant en magasin, ':'ton format de ')+nf(c)+' g'+(x.fit<x.ps.length?' quand il est proche de ta portion':'')+' (plan : '+pl.map(nf).join(' ou ')+' g). Rien à couper. <a href="#" data-a="cut|'+id+'">Modifier</a></span>';
  else if(c&&!std) fmt='<br>Ton format de '+nf(c)+' g est trop éloigné de ta portion : garde '+pl.map(nf).join(' ou ')+' g, coupe une fois en rentrant. <a href="#" data-a="cut|'+id+'">Modifier</a>';
  else fmt=(shareTxt()?'<br>Cherche '+shareTxt()+' ':'<br>')+'<a href="#" data-a="cut|'+id+'">Autre format en magasin ?</a>';
  return ' <small>'+(basis?'('+basis+') · ':'')+'<b style="font-family:inherit;font-size:inherit;font-weight:600;color:var(--ink)">'+x.ps.length+' portion'+(x.ps.length>1?'s':'')+(parts.length===1?' de '+nf(+Object.keys(by)[0])+' g':' : '+parts.join(' + '))+'</b><br>'+PORTION_HOW[id][0].toUpperCase()+PORTION_HOW[id].slice(1)+'.'+(['chicken','turkey','beef','salmon','pork'].indexOf(id)>=0?' En rentrant : une portion par sachet.':'')+un+fmt+'</small>'; }
function urgentCard(p){
  const b=K.basePlan(p,dow()), tg={dej:b.dej&&b.dej.target,din:b.din&&b.din.target}, avail=['dej','din'].filter(k=>tg[k]&&tg[k].kcal);
  if(!avail.length) return '';
  let forK=S.urgFor&&avail.includes(S.urgFor)?S.urgFor:(avail.includes('dej')&&(nowMin()<K.bedAbs(S.day.ctx.bed)-420||!avail.includes('din'))?'dej':avail[avail.length-1]);
  const T=tg[forK], U=urgentMeals(p,forK), nm={dej:'déjeuner',din:'dîner'};
  const cards=U.order.map((id,ix)=>{ const d=U.defs[id], f=urgFit(d,T);
    return '<div class="urg'+(ix===0?' on':'')+'">'+(ix===0?'<span class="tag">Conseillé</span>':'')+'<div class="urg-h"><b>'+d.name+'</b><i>'+d.min+' min</i></div>'+
      '<p class="urg-w">'+(ix===0?d.why:d.why)+'</p>'+
      '<table class="urg-t">'+f.items.map(i=>'<tr><td>'+uName(i[0])+(i[0]==='skyr'?', en dessert':'')+'</td><td class="n">'+urgQty(i[0],i[1])+(UF[i[0]]&&UF[i[0]].u?' <small>'+Math.round(i[1])+' g</small>':(i[0]==='egg'||i[0]==='hummus'||i[0]==='oil'?'':''))+'</td></tr>').join('')+'</table>'+
      '<div class="urg-m"><span><b>'+nf(Math.round(f.k/10)*10)+'</b> kcal</span><span><b>'+Math.round(f.pr)+' g</b> de protéines</span></div>'+
      '<p class="urg-how">'+d.how+'</p></div>'; }).join('');
  const st=URG_STOCK(p), S_=S.urg||{}, miss=st.filter(x=>!S_[x[0]]).length;
  return '<details class="card tight" '+(S.urgOpen?'open':'')+' data-keep="urgOpen"><summary>Repas d\'urgence, 5 minutes</summary><div style="margin-top:10px">'+
    '<p class="sm muted">Pas de boîte prête, pas le temps, pas chez toi : un de ces repas remplace celui du plan. Les quantités sont calculées pour toi, pour tenir l\'énergie et les protéines du repas remplacé.</p>'+
    (avail.length>1?'<div class="field" style="margin:12px 0 4px"><label>Je remplace</label>'+seg('urgFor',[['dej','Mon déjeuner'],['din','Mon dîner']],forK,'set')+'</div>':'')+
    '<p class="sm" style="margin:10px 0 4px">Ton '+nm[forK]+' du plan : <b>'+nf(Math.round(T.kcal/10)*10)+' kcal</b>, <b>'+Math.round(T.p)+' g</b> de protéines.</p>'+cards+
    '<p class="sm"><b>La règle.</b> L\'urgence remplace le repas, à son heure : le suivant reste à l\'heure prévue, en version normale. Si l\'heure limite du repas est déjà dépassée, on ne le rattrape pas : on le saute. On ne compense pas.</p>'+
    '<div class="over" style="margin-top:16px">Le placard d\'urgence</div><p class="sm muted" style="margin:4px 0 2px">Coche ce que tu as. '+(miss?'Ce qui manque s\'ajoute à tes courses, onglet Batch.':'Tout y est : tu es couvert.')+' Rachète dès qu\'un élément est utilisé.</p>'+
    st.map(x=>'<label class="check'+(S_[x[0]]?' on':'')+'"><input type="checkbox" data-a="urg|'+x[0]+'" '+(S_[x[0]]?'checked':'')+'><span>'+x[1]+'</span><b>'+x[2]+'</b></label>').join('')+
    (U.can.length?'<p class="sm muted" style="margin-top:12px">Conserves de poisson : au naturel ou à l\'huile d\'olive, sel inférieur à 1,2 g pour 100 g. Petits poissons gras : en dépannage, à la place du poisson gras de la semaine, pas en plus. Thon : pas tous les jours.</p>':'')+
    '<p class="sm muted">Kcal et protéines calculées sur des valeurs moyennes d\'étiquette : compte une marge de 10 % selon les marques.</p>'+
    '</div></details>';
}
function renderMeals(){
  const C=compute(), p=C.p, T=C.base.T, W=K.week(p), bd=batchDays(S.profile,'now');
  const sel=S.mealDay==null?C.d:S.mealDay, isToday=sel===C.d;
  const pl=isToday?{pd:C.base.pd,dej:C.dej,din:C.din,col:C.col}:K.basePlan(p,sel);
  const around=isToday?C.around:[];
  const tot=K.add(K.total(pl),K.sum(around)), kT=isToday?C.kcal:T.kcal;
  const mine=['pd','dej','col','din'].map(k=>pl[k]).filter(m=>m&&m.type==='ks'), partial=mine.length<['pd','dej','din'].filter(k=>pl[k]).length;
  const mm=mine.reduce((a,m)=>K.add(a,m.mac),K.sum(around));
  let h='<div class="card tight"><div class="daysel">'+[1,2,3,4,5,6,0].map(d=>'<button data-a="mealday|'+d+'" class="'+(d===sel?'on':'')+(d===C.d?' today':'')+(bd.indexOf(d)<0?' off':'')+'">'+K.DOW[d]+'</button>').join('')+'</div>'+
    '<div><div class="row between" style="align-items:baseline"><b style="font-family:var(--serif);font-weight:500;font-size:21px">'+(isToday?'Aujourd\'hui':K.DOW_FR[sel][0].toUpperCase()+K.DOW_FR[sel].slice(1))+'</b><span class="sm muted">'+nf(tot.kcal)+' / '+nf(kT)+' kcal</span></div><div class="bar"><i style="width:'+Math.min(100,tot.kcal/kT*100)+'%"></i></div>'+macroHTML(tot)+
    '<p class="sm muted" style="margin-bottom:0">'+(mm.kcal>0?'Lipides '+nf(mm.l*9/mm.kcal*100)+' % de l\'énergie'+(partial?' des repas Keystone':'')+' · ':'')+'protéines '+Math.round(tot.p)+' g pour un minimum de '+T.p+' g.'+(partial?' Les repas hors système comptent pour leur repère.':'')+(isToday&&C.boosted?' Booster du jour inclus.':' Hors booster.')+'</p>'+(bd.indexOf(sel)<0?'<p class="sm muted" style="margin:8px 0 0"><b>Hors de ton batch de '+bd.length+' jours.</b> Rien n\'est en boîte ce jour-là : tu cuisines le jour même ou dans un second batch.</p>':'')+'</div></div>';
  h+=mealBlock('Petit-déjeuner',pl.pd, pdNote(p)+(pl.pd&&pl.pd.kind==='oeufs'?'<div class="field" style="margin:10px 0 0"><label>Graisse du matin</label>'+seg('profile.pdFat',[['avocat','½ avocat · conseillé'],['huile','Huile d\'olive']],p.pdFat||'avocat','set')+'<span class="hint">L\'avocat apporte en plus des fibres et du potassium. L\'huile d\'olive est plus simple à stocker, pour la même énergie.</span></div>':''),'pd',sel);
  h+=mealBlock('Déjeuner',pl.dej,isToday?swapSel(C,'dej'):'','dej',sel);
  const snk=K.SNACK_STD(p);
  const colCard=pl.col?'<div class="card tight"><h2>Collation <span class="muted sm" style="font-weight:400">comprise dans le total</span></h2>'+itemsHTML(pl.col.items)+macroHTML(pl.col.mac)+'<p class="sm muted" style="margin-bottom:0">Vers le milieu de l\'après-midi, tout dans un bol. Ta cible d\'énergie est élevée : une quatrième prise évite des assiettes démesurées midi et soir.</p></div>':'';
  const sportCard=around.length?'<div class="card tight"><h2>Autour de ta séance <span class="muted sm" style="font-weight:400">compris dans le total</span></h2>'+itemsHTML(around)+macroHTML(K.sum(around))+'<p class="sm muted" style="margin-bottom:0">'+[C.b.pre?'Banane 30 à 45 min avant.':'',C.b.snack?'Pomme et amandes au snack de l\'après-midi.':'',C.b.recov?'Skyr ou yaourt dans l\'heure qui suit.':''].filter(Boolean).join(' ')+'</p></div>':'';
  const snackCard=(pl.col||(isToday&&C.boosted&&C.b.snack))?'':'<div class="card tight"><h2>Snack <span class="muted sm" style="font-weight:400">optionnel, hors total</span></h2>'+itemsHTML(snk)+macroHTML(K.sum(snk))+'<p class="sm muted" style="margin-bottom:0">Seulement si faim réelle, et s\'il reste 2 h avant le dîner.</p></div>';
  h+=colCard+sportCard+snackCard;
  h+=mealBlock('Dîner',pl.din,(isToday?swapSel(C,'din'):'')+(pl.din.type==='ks'?'<details style="margin-top:10px"><summary class="sm">Versions allégée et minimale</summary><p class="sm muted">Allégé (dîner tardif, peu de faim, écart le midi) :</p>'+groupedHTML('din',K.lighten(pl.din,'light'))+'<p class="sm muted" style="margin-top:14px">Minimal (très tard) : la protéine réduite et les légumes, rien d\'autre.</p>'+itemsHTML(K.lighten(pl.din,'minimal').items)+'</details>':''),'din',sel);
  h+=rotCard();
  const dairy=!K.has(p,'milk');
  h+=spiceCard(p,W);
  const pdK=pl.pd&&pl.pd.type==='ks'?pl.pd.kind:null, R=[];
  if(pdK) R.push(pdRecipe(pdK,p));
  if(p.coverage!=='soir'){ R.push(rec('Crudités du midi','3 min',['Carotte','Concombre','Jeunes pousses'],['Râpe la carotte.','Coupe le concombre en rondelles.','Ajoute les jeunes pousses.'],'À la minute, jamais à l\'avance : elles rendent de l\'eau.'));
    R.push(rec('Vinaigrette','30 s',['1 c.s. de jus de citron','L\'huile d\'olive de ta portion','Une petite pincée de sel','Herbes'],['Verse directement sur les crudités.','Mélange.'],'Moutarde douce si tu veux.')); }
  if(p.coverage!=='midi'){ R.push(rec('Sauce du soir','1 min',[dairy?'100 g de skyr nature':(K.has(p,'soy')?(K.has(p,'sesame')?'35 g d\'avocat écrasé':'1 c.s. de tahini'):'100 g de yaourt de soja nature'),dairy?'1 c.s. d\'eau':(K.has(p,'soy')?'2 c.s. d\'eau':null),'Un quart de citron','Les herbes ou l\'épice du jour (« Le goût » de ton dîner)','1 pincée de sel'].filter(Boolean),['Détends au fouet ou à la fourchette.','Assaisonne.'],'Servie froide, sur la protéine chaude.'));
    R.push(rec('Réchauffer la boîte','2 min 30',[],['Retire le couvercle, pose une assiette dessus.','Micro-ondes 2 min à 2 min 30.','Remue à mi-temps.','Ajoute l\'huile d\'olive qui te reste à la sortie.'],'L\'huile d\'olive après, jamais avant.')); }
  h+='<details class="card tight" '+(S.recOpen?'open':'')+' data-keep="recOpen"><summary>Recettes de base</summary><div style="margin-top:10px">'+
    '<p class="sm muted">'+R.length+' gestes à connaître, rien de plus. Les quantités sont celles de tes repas, plus haut.</p>'+R.join('')+
    '<p class="rec-tip" style="margin-top:14px"><b>Le sel.</b> Léger par défaut, un peu plus les jours où tu transpires beaucoup. Iodé de préférence.</p></div></details>';
  h+=urgentCard(p)+microCard(p,pl,W);
  h+='<details class="card tight"><summary>Pourquoi ces quantités</summary><div class="sm" style="margin-top:8px"><p><b>Énergie.</b> Ta dépense hors sport, estimée d\'après ton âge, ta taille, ton poids et ton activité : '+nf(T.tdeeNow)+' kcal. Ta cible : '+T.why+', soit <b>'+nf(T.kcal)+' kcal</b>. Le sport s\'ajoute le jour même.</p><p><b>Protéines.</b> Au moins '+T.p+' g par jour, calculés sur ton poids visé ('+T.ref+' kg). Bien étayé : un apport élevé protège le muscle, surtout en déficit.</p><p><b>Dans l\'assiette.</b> Chaque repas part d\'une assiette de référence éprouvée. Tes bases (lentilles, féculent, pain, oléagineux, huile) sont mises à l\'échelle ensemble selon ton énergie, les protéines selon ta cible. '+(p.system==='vari'?'En système Variété, les bases alternent d\'un jour à l\'autre, pour la même énergie.':'Tes boîtes restent identiques toute la semaine : seule la protéine tourne.')+' Le total du jour bouge de quelques pour cent avec la protéine : c\'est normal, la cible se lit en moyenne sur la semaine.</p><p><b>Glucides.</b> À index glycémique bas, placés autour de l\'activité. Ce sont eux qui varient avec le sport.</p><p><b>Lipides.</b> Le reste, surtout insaturés (huile d\'olive, avocat, poisson gras, oléagineux).</p><p class="muted">Ces chiffres sont des estimations (± 10 %). L\'arbitre, c\'est ta tendance de poids sur 2 à 3 semaines, dans <a href="#" data-a="tab|track">l\'onglet Suivi</a>. Jamais un repas isolé.</p></div></details>';
  $('#app').innerHTML=h+'<p class="foot">Viandes et poissons : poids cru. Féculents : dose pesée à sec, équivalent cuit indiqué.</p>';
}

/* ============================================================
   BATCH
============================================================ */
/* volume occupé par un aliment cuit : légumineuses et céréales se tassent (≈ 1,15 ml/g), tubercules en morceaux ≈ 1,5, légumes vapeur ≈ 1,7.
   Calé sur Gold A : 320 g de lentilles et quinoa → 0,4 L (0,38 L chez JC) ; 250 g de patate douce + 200 g de courgettes → 0,8 L (0,76 L). */
const VOL={lentils:1.15,quinoa:1.15,bulgur:1.15,wwpasta:1.15,brownrice:1.15,basmati:1.15,sweetpotato:1.5,potato:1.5};
const volOf=content=>content.reduce((s,c)=>s+c.cooked*(VOL[c.food]||1.7),0);
const BOX_L={'0,25 L':0.25,'0,4 L':0.4,'0,6 L':0.6,'0,8 L':0.8,'1 L':1,'1,2 L':1.2};
function boxSize(ml){ return ml<=250?'0,25 L':ml<=400?'0,4 L':(ml<=600?'0,6 L':(ml<=800?'0,8 L':(ml<=1000?'1 L':'1,2 L'))); }
const BOX_EUR={'0,25 L':3,'0,4 L':4,'0,6 L':4.5,'0,8 L':5.5,'1 L':6.5,'1,2 L':7.5};
function gearList(B){
  const p=S.profile||{}, lunch=p.coverage!=='soir', din=p.coverage!=='midi';
  const mx=k=>Math.max.apply(null,[0].concat(B.boxes.filter(b=>b.meal===k).map(b=>b.content.reduce((s,c)=>s+c.cooked,0))));
  const nD=B.boxes.filter(b=>b.meal==='dej').length, nS=B.boxes.filter(b=>b.meal==='din').length, L=[];
  const mv=k=>Math.max.apply(null,[0].concat(B.boxes.filter(b=>b.meal===k).map(b=>volOf(b.content))));
  const sD=boxSize(mv('dej')), sS=boxSize(mv('din')), g10=x=>Math.round(x/10)*10;
  const what=k=>{ const bs=B.boxes.filter(b=>b.meal===k); if(!bs.length) return ''; const big=bs.reduce((a,b)=>volOf(b.content)>volOf(a.content)?b:a), foods=[...new Set(bs.flatMap(b=>b.content.map(c=>sn(c.food).toLowerCase())))];
    return foods.join(', ')+' · jusqu\'à '+g10(mx(k))+' g, soit '+(Math.round(volOf(big.content)/10)/100).toLocaleString('fr-FR')+' L de contenu'; };
  /* indispensable */
  if(nD&&nS&&sD===sS) L.push({id:'bdej',n:nD+nS,name:'Boîtes en verre '+sD,why:nD+' déjeuners ('+what('dej')+') et '+nS+' dîners ('+what('din')+') · même contenance',eur:(nD+nS)*BOX_EUR[sD]});
  else {
    if(nD) L.push({id:'bdej',n:nD,name:'Boîtes en verre '+sD,why:'déjeuners · '+what('dej'),eur:nD*BOX_EUR[sD]});
    if(nS) L.push({id:'bdin',n:nS,name:'Boîtes en verre '+sS,why:'dîners · '+what('din'),eur:nS*BOX_EUR[sS]});
  }
  if(B.boost.length){ const sB=boxSize(Math.max.apply(null,B.boost.map(b=>volOf([b])))); L.push({id:'bboost',n:B.boost.length,name:'Petites boîtes '+sB,why:'boosters des jours de sport',eur:B.boost.length*BOX_EUR[sB]}); }
  /* verre doseur : indispensable dès qu'un aliment se cuit à l'eau mesurée, juste après les boîtes ; confort si tout est à la vapeur */
  const dryN=B.cook.filter(c=>c.basis==='sec').map(c=>c.food), cup={id:'cup',n:1,name:'Verre doseur, 1 L',why:dryN.length?'l\'eau de cuisson, au bon volume : '+dryN.map(id=>sn(id).toLowerCase()).join(', '):'mesurer un liquide, sans calcul',eur:5};
  if(dryN.length) L.push(cup); else cup.conf=1;
  L.push({id:'scale',n:1,name:'Balance de cuisine au gramme',why:'tout le système repose sur la pesée',eur:12});
  const PP=prepPlan(B), potWhy=k=>PP.rows.filter(r=>r.dev==='pot'+k).map(r=>{ const c=B.cook.find(x=>x.food===r.id); return sn(r.id).toLowerCase()+' ('+nf(g10(c.raw))+' g sec'+(r.id==='lentils'?' dans '+vol(Math.round(c.raw*3.1/50)*50)+' d\'eau':'')+')'; }).join(', puis ');
  const pk=PP.pots.map((x,k)=>x?k:-1).filter(k=>k>=0);
  if(pk.length===2&&PP.pots[0][1]===PP.pots[1][1]) L.push({id:'pot',n:2,name:PP.pots[0][1]+', avec couvercle',why:'une par plaque : '+potWhy(0)+' ; '+potWhy(1)+' · tout tient d\'un coup, sans débordement',eur:2*(PP.pots[0][0]>4?30:20)});
  else pk.forEach(k=>{ const x=PP.pots[k]; L.push({id:k?'pot2':'pot',n:1,name:x[1]+', avec couvercle',why:'plaque '+(k+1)+' : '+potWhy(k)+' · tout tient d\'un coup, sans débordement',eur:x[0]>4?30:20}); });
  if(lunch) L.push({id:'sieve',n:1,name:'Passoire fine',why:'rincer le quinoa, égoutter les lentilles',eur:8});
  if(PP.SP.f.length){ const nf_=PP.SP.f.length; L.push({id:'steam',n:1,name:'Cuit-vapeur électrique 3 paniers, 9 L',why:PP.SP.items.map(x=>nf(x.g)+' g de '+sn(x.id).toLowerCase()).join(', ')+' : '+(nf_===1?'tout passe en une fournée':nf_+' fournées aux temps fixés')+'. Par exemple Russell Hobbs 19270-56, Cecotec Vapovita 3000 ou Aigostar 9 L. Un panier à poser sur une casserole est trop petit',eur:35}); }
  if(PP.MU) L.push({id:'muffin',n:PP.MU.moulds,name:'Moule à muffins en silicone, 12 empreintes',why:'petit-déjeuner de ce batch : '+PP.MU.n+' muffins d\'œufs, 1 œuf par empreinte'+(PP.MU.fo>1?', en '+PP.MU.fo+' fournées':', en une fournée')+' au four pendant la séance',eur:10});
  L.push({id:'pan',n:1,name:'Poêle antiadhésive de 24 à 28 cm',why:'la protéine, cuite à la minute',eur:20});
  L.push({id:'knife',n:1,name:'Planche, couteau et économe',why:'éplucher et couper les légumes du batch',eur:15});
  if(lunch) L.push({id:'grater',n:1,name:'Râpe à gros trous',why:'carottes râpées du midi, à la minute',eur:6});
  if(p.breakfast==='ks'&&!K.has(p,'egg')) L.push({id:'blender',n:1,name:'Blender ou mixeur plongeant',why:'le smoothie du matin, avec les myrtilles encore surgelées',eur:30});
  /* confort */
  L.push({id:'label',n:1,name:'Étiquettes ou marqueur effaçable',why:'DEJ-LUN, DIN-MAR… pour ne jamais réfléchir',eur:4,conf:1});
  if(!dryN.length) L.push(cup);
  if(lunch) L.push({id:'egrater',n:1,name:'Râpe et éminceur électrique',why:'carottes râpées et concombre en rondelles en 30 secondes au lieu de 3 minutes · se rince sous l\'eau',eur:45,conf:1});
  L.push({id:'zip',n:1,name:'Sacs de congélation à zip',why:'les protéines crues, portionnées par jour',eur:4,conf:1});
  if(frzOf(p)==='small') L.push({id:'bags',n:1,name:'Sachets congélation à zip, 1 L (lot)',why:'à plat, ils prennent moitié moins de place que les boîtes dans un petit compartiment',eur:4,conf:1});
  if(lunch) L.push({id:'jar',n:1,name:'Petit bocal à vinaigrette',why:'si tu emportes ton déjeuner : la sauce voyage à part',eur:3,conf:1});
  return L;
}
function startCard(C){
  if(S.start.hide) return '';
  const st=S.start, T=S.day.T, steps=[['gear','Ton équipement','Les bonnes boîtes, une balance.','batch'],['shop','Tes courses','La liste est prête, au gramme.','batch'],['cook','Ton premier batch','Lentilles et quinoa ont chacun leur cuisson : suis le déroulé à la lettre.','batch'],['meal','Ton premier repas','Appuie sur « Je commence » à table.','']];
  if(T.pd!=null||T.dej!=null||T.din!=null) st.meal=1;
  const done=steps.filter(s=>st[s[0]]).length;
  if(done===steps.length) return '';
  return '<div class="card tight"><div class="row between" style="align-items:baseline"><h2 style="margin:0">Ta première semaine</h2><span class="sm muted">'+done+' / '+steps.length+'</span></div><div class="bar" style="margin:12px 0 4px"><i style="width:'+(done/steps.length*100)+'%"></i></div>'+
    steps.map(s=>'<label class="check'+(st[s[0]]?' on':'')+'"><input type="checkbox" data-a="start|'+s[0]+'" '+(st[s[0]]?'checked':'')+(s[0]==='meal'?' disabled':'')+'><span><b style="font-weight:600">'+s[1]+'</b><br><small>'+s[2]+'</small></span>'+(s[3]&&!st[s[0]]?'<a href="#" class="sm" style="margin-left:auto;white-space:nowrap" data-a="tab|'+s[3]+'|'+s[0]+'">Ouvrir</a>':'')+'</label>').join('')+
    (function(){ const fb=Math.round(K.total(C.base).f); return fb>=35?'<p class="sm" style="margin:10px 0 6px"><b>Fibres.</b> Ce plan en apporte environ '+fb+' g par jour, souvent le double de l\'habitude. Si ton ventre proteste, prends une demi-portion de lentilles la première semaine, puis la portion entière. Bois de l\'eau.</p>':''; })()+
    '<p class="sm muted" style="margin-bottom:0">Coche au fur et à mesure. <a href="#" data-a="start|hide">Masquer ce guide</a></p></div>';
}
const vol=ml=>ml>=1000?(Math.round(ml/50)*50/1000).toLocaleString('fr-FR')+' L':ml+' ml';
const COOK={
  lentils:(g)=>'<b>Lentilles vertes, en grande eau.</b> Rince '+nf(g)+' g sec, mets-les dans '+vol(Math.round(g*3.1/50)*50)+' d\'eau <b>froide</b>, sans sel. Porte à ébullition, puis feu moyen, <b>sans couvercle, 25 min à partir de l\'ébullition</b> (goûte dès 22 min, jamais plus de 30). Elles doivent céder sous le doigt sans s\'écraser. Égoutte <b>2 min complètes</b>.',
  quinoa:(g)=>'<b>Quinoa, par absorption.</b> Rince '+nf(g)+' g sec dans la passoire fine (1 à 2 min). Dans la casserole : le quinoa + <b>2 fois son volume d\'eau froide</b>, soit environ '+vol(Math.round(g*2.35/10)*10)+' (le plus fiable : remplis deux fois le verre jusqu\'au niveau atteint par le quinoa). Ne remplis pas la casserole. Ébullition, puis <b>feu doux, à couvert, 12 min</b>. Coupe le feu, 5 min à couvert : toute l\'eau doit être bue. S\'il en reste, égoutte 1 à 2 min, jamais plus. Égraine à la fourchette.',
  brownrice:(g)=>'<b>Riz complet</b> : '+g+' g sec dans une grande casserole d\'eau bouillante, <b>temps du paquet</b> (souvent 20 à 25 min). Égoutte.',
  basmati:(g)=>'<b>Riz basmati</b> : rince-le. '+nf(g)+' g sec + '+vol(Math.round(g*1.5/10)*10)+' d\'eau, ébullition, feu doux à couvert <b>10 à 12 min</b>, 5 min de repos.',
  wwpasta:(g)=>'<b>Pâtes complètes</b> : '+g+' g sec, eau bouillante salée, <b>1 min de moins que le paquet</b> (elles finiront au réchauffage). Égoutte, 1 c.c. d\'huile pour qu\'elles ne collent pas.',
  bulgur:(g)=>'<b>Boulgour</b> : '+nf(g)+' g sec + '+vol(g*2)+' d\'eau bouillante, feu doux à couvert <b>10 à 12 min</b>.',
  sweetpotato:(g)=>'<b>Patate douce</b> : '+nf(g)+' g à l\'achat. Épluche, cubes de 2 cm, vapeur <b>15 à 18 min</b> : tendre mais ferme.',
  potato:(g)=>'<b>Pommes de terre</b> : '+nf(g)+' g à l\'achat. Épluche, cubes de 2 à 3 cm, vapeur <b>18 à 22 min</b>.',
  zucchini:(g)=>'<b>Courgettes</b> : '+nf(g)+' g, demi-rondelles de 1 cm, vapeur <b>6 à 8 min</b>. Encore fermes : elles finiront au réchauffage.',
  broccoli:(g)=>'<b>Brocoli</b> : '+nf(g)+' g en fleurettes, vapeur <b>5 à 6 min</b>, encore vert vif.',
  greenbeans:(g)=>'<b>Haricots verts</b> : '+nf(g)+' g surgelés, vapeur <b>8 à 10 min</b>.'
};
/* partage d'un aliment du batch (v2.13 ; légumes vapeur aussi depuis la v2.18 : ils perdent de l'eau, le poids cuit n'est jamais garanti) : total cuit ÷ nombre de boîtes de CE batch, jamais un poids fixe.
   Parts différentes (boîtes BOOST, dîners au féculent plus ou moins grand) : un pourcentage du total d'abord, puis le reste en parts égales. */
function shareOf(B,id){
  const c=B.cook.find(x=>x.food===id); if(!c) return null;
  const pct=g=>Math.round(g/c.raw*100), L=[];
  B.boxes.forEach(b=>b.content.forEach(x=>{ if(x.food===id) L.push({label:b.label,meal:b.meal,g:x.g,cooked:x.cooked}); }));
  const gs=[...new Set(L.map(x=>x.g))].map(g=>L.filter(x=>x.g===g)).sort((a,b)=>b.length-a.length);
  for(let i=gs.length-1;i>0;i--) if(Math.abs(gs[i][0].g/gs[0][0].g-1)<=0.05) gs[0]=gs[0].concat(gs.splice(i,1)[0]).sort((a,b)=>L.indexOf(a)-L.indexOf(b));   // écart de 5 % au plus : parts égales, inutile de compliquer
  const names=a=>{ const m=a[0].meal, all=B.boxes.filter(b=>b.meal===m).length, same=a.every(x=>x.meal===m), n=a.length;
    if(same&&n===all) return n>1?'tes '+n+' boîtes '+(m==='dej'?'du midi':'du soir'):'ta boîte '+(m==='dej'?'du midi':'du soir');
    return (n>1?'les '+n+' boîtes ':'la boîte ')+a.map(x=>x.label).join(', '); };
  const bo=B.boost.filter(b=>b.food===id), first=[];
  if(bo.length) first.push((bo.length>1?'les '+bo.length+' boîtes BOOST':'la boîte BOOST')+' ('+pct(bo[0].g)+' % du total'+(bo.length>1?' chacune':'')+')');
  gs.slice(1).forEach(a=>first.push(names(a)+' ('+pct(a[0].g)+' % du total'+(a.length>1?' chacune':'')+')'));
  const parts=(bo.length?[{who:bo.length>1?'chacune des '+bo.length+' boîtes BOOST':'la boîte BOOST',n:bo.length,g:bo[0].g}]:[]).concat(gs.slice(1).map(a=>({who:names(a),n:a.length,g:a[0].g})));   // servies avant le partage du reste, en grammes secs
  return {n:gs.length?gs[0].length:0,first,parts,raw:c.raw,main:gs.length?names(gs[0]):'',cooked:gs.length?gs[0][0].cooked:0};
}
const isSteam=id=>F[id].b==='cru';
/* poids d'une part dans une boîte : dose crue pour les légumes sans rendement connu, repère cuit sinon */
const partG=(id,g,cooked)=>isSteam(id)&&(F[id].y||1)===1?g+' g cru':cooked+' g';
function shareTxt(B,id,many){
  const s=shareOf(B,id); if(!s||!s.n) return '';
  const one=s.n===1, st=isSteam(id), all=many?', toutes fournées réunies':'', P='<br><b>Partage'+(st?', '+sn(id).toLowerCase():'')+' : ',
    ref=st?' Le poids cuit est plus bas que le poids cru, c\'est normal : de l\'eau part à la cuisson, pas la dose.':' Repère : environ '+nf(s.cooked)+' g'+(one?'':' par boîte')+'. Un peu plus ou un peu moins, c\'est normal : l\'eau absorbée varie, pas la dose.';
  if(!s.first.length) return P+(one?'tout va dans '+s.main+'.</b>':'pèse le total cuit'+all+' (récipient taré) et divise-le par '+s.n+'</b>, pour '+s.main+' sur ce batch.')+ref;
  return P+'pèse le total cuit'+all+' (récipient taré).</b> Sers d\'abord '+s.first.join(', puis ')+'. '+(one?'Le reste va dans '+s.main+'.':'<b>Divise le reste par '+s.n+'</b>, pour '+s.main+'.')+ref;
}
/* légumes dont la dernière fournée est celle-ci : c'est là qu'on les pèse */
function steamShare(B,SP,i){
  const has=(fo,id)=>fo.main===id||fo.top===id;
  return SP.items.filter(x=>has(SP.f[i],x.id)&&!SP.f.slice(i+1).some(fo=>has(fo,x.id))).map(x=>shareTxt(B,x.id,SP.f.filter(fo=>has(fo,x.id)).length>1)).join('');
}
/* calculateur de partage (v2.15) : le poids cuit saisi donne le poids à mettre dans chaque boîte. Saisie gardée pour la journée. */
const weighed=id=>S.weigh&&S.weigh.d===today()?S.weigh[id]||'':'';
function weighNum(v){ const t=String(v||'').replace(/[\s\u00a0\u202f]/g,'').replace(',','.').replace(/[^0-9.]/g,''), x=parseFloat(t); return isNaN(x)?0:(x<10&&t.indexOf('.')>0?x*1000:x); }   // « 1,44 » lu en kilos
function splitOut(B,id,v){
  const s=shareOf(B,id), tot=weighNum(v), y=F[id].y||2.5; if(!s||!s.n) return '';
  if(!tot) return '<span class="muted">Pèse le total cuit, récipient taré, et saisis-le.</span>';
  const st=isSteam(id);
  if(st&&tot>s.raw*1.05) return '<span class="muted">Le poids cuit ne dépasse pas le poids cru ('+nf(s.raw)+' g ici). Récipient taré ?</span>';
  if(!st&&tot<=s.raw) return '<span class="muted">Le poids cuit dépasse toujours le poids sec ('+nf(s.raw)+' g ici).</span>';
  const first=s.parts.map(p=>Object.assign({},p,{w:Math.round(tot*p.g/s.raw)})), left=tot-first.reduce((a,p)=>a+p.w*p.n,0), each=Math.floor(left/s.n+1e-6), k=tot/(s.raw*y);
  const line=(w,who)=>'<span class="wl"><b>'+nf(w)+' g</b><i>'+who+'</i></span>';
  return first.map(p=>line(p.w,(p.n>1&&p.who.indexOf('chacune')<0?'dans chacune : ':'dans ')+p.who+', à servir d\'abord')).join('')+line(each,s.n>1?(s.main.indexOf('tes ')===0?'dans chacune de '+s.main:'dans chacune : '+s.main):'dans '+s.main)+
    (st?(tot<s.raw*0.5?'<span class="wn">Poids inhabituel : moins de la moitié du poids cru ('+nf(s.raw)+' g). Vérifie que toutes les fournées sont sur la balance.</span>':''):k<0.7||k>1.5?'<span class="wn">Poids inhabituel : on attend plutôt autour de '+nf(Math.round(s.raw*y/10)*10)+' g. Vérifie que le récipient est taré et que tout est sur la balance.</span>':'');
}
function weighCard(B){
  const ids=B.cook.map(c=>c.food).sort((a,b)=>COOK_ORDER.indexOf(a)-COOK_ORDER.indexOf(b)).filter(id=>{ const s=shareOf(B,id); return s&&(s.n>1||s.parts.length); });
  if(!ids.length) return '';
  return '<div class="wcalc" id="sec-weigh"><h3>Combien dans chaque boîte ?</h3><p class="sm muted">Batch de '+B.n+' jours. Saisis le poids cuit total : la division se fait toute seule.</p>'+ids.map(id=>'<div class="wr"><label for="w-'+id+'">'+esc(sn(id))+', total cuit</label>'+unit('<input type="text" id="w-'+id+'" data-w="'+id+'" inputmode="decimal" autocomplete="off" maxlength="8" value="'+esc(weighed(id))+'">','g')+'<div class="wo" id="wo-'+id+'" aria-live="polite">'+splitOut(B,id,weighed(id))+'</div></div>').join('')+'</div>';
}
/* rappel court, à l'étape « Portionne » */
function shareShort(B){
  return B.cook.map(c=>c.food).sort((a,b)=>COOK_ORDER.indexOf(a)-COOK_ORDER.indexOf(b)).map(id=>{ const s=shareOf(B,id); if(!s||!s.n) return '';
    return '<span class="ln"><b>'+sn(id)+'</b> : '+(s.first.length?'d\'abord '+s.first.join(', puis ')+', le reste ':'total cuit ')+(s.n===1?'dans '+s.main:'÷ '+s.n+', pour '+s.main)+'.</span>'; }).filter(Boolean).join('');
}
const COOK_ORDER=['lentils','brownrice','quinoa','bulgur','basmati','wwpasta','sweetpotato','potato','broccoli','greenbeans','zucchini'];
/* conservation : dépend du jour où la portion est mangée (courses et cuisine la veille du premier jour couvert) */
/* répartition frigo / congélateur : chaque boîte suit son aliment le plus fragile (lentilles, quinoa 4 j · riz 1 j · le reste 3 j) */
function storeTxt(B){
  const one=(k,lab)=>{ const a=B.boxes.filter(b=>b.meal===k); if(!a.length) return ''; const jr=a.filter(b=>b.store==='jour').length, fr=a.filter(b=>b.store==='frigo').length, fz=a.length-fr-jr; return lab+' : '+(jr?jr+' le jour même'+(fr||fz?' + ':''):'')+(fr?fr+' au frigo':'')+(fr&&fz?' + ':'')+(fz?fz+' au congélateur':''); };
  return 'Pour '+B.n+' jours, '+[one('dej','boîtes du midi'),one('din','boîtes du soir')].filter(Boolean).join(' ; ')+'.';
}
function storeRule(B){
  const rice=B.boxes.some(b=>b.content.some(c=>c.food==='basmati'||c.food==='brownrice'));
  return 'Tout ce qui est cuit se garde <b>3 jours</b> au frigo'+(rice?', sauf le riz : <b>1 jour</b>':'')+'. Le reste part au congélateur le jour de cuisine. Dans tous les cas : boîtes fermées et au frais <b>dans les 2 heures</b> qui suivent la cuisson.'+
    (rice?'<br><b>Riz : le cas sensible.</b> Étale-le pour qu\'il refroidisse vite et mets-le au frais <b>dans l\'heure</b>. Un seul jour au frigo, le reste au congélateur. Réchauffe-le une seule fois, bien chaud à cœur.':'');
}
/* ---------- place au congélateur : ordres de grandeur (boîte en verre = contenance × 1,5, sachet à plat = volume du contenu, portion de protéine ≈ 0,3 L) ---------- */
const FRZ={full:{n:'Un vrai congélateur',d:'Tiroirs ou coffre. Tu as la place pour un batch de 5 à 7 jours.',cap:999,days:5},
  small:{n:'Un petit compartiment',d:'Le compartiment de congélation intégré au frigo. Il tient souvent 6 jours de batch, à condition de le réserver aux boîtes et aux protéines.',cap:12,days:5},
  none:{n:'Pas de congélateur',d:'Tout reste au frigo : batch de 3 jours, donc deux sessions courtes par semaine.',cap:0,days:3}};
const frzOf=p=>FRZ[p.freezer]?p.freezer:'full';
/* petit compartiment : plus longue durée qui rentre, en boîtes puis en sachets à plat */
function frzMax(p,opt){ const cap=FRZ.small.cap; let box=3,bag=3;
  for(let n=3;n<=7;n++){ try{ const x=freezerNeed(K.batch(p,Object.assign({},opt,{days:n,sessions:Math.min(opt.sessions||0,n)}))); if(x.L<=cap*0.85) box=n; if(x.Lbag<=cap) bag=n; }catch(e){} }
  return {box,bag:Math.max(box,bag)}; }
/* plus longue durée de batch que le congélateur de ce profil accepte, en boîtes */
function batchMax(p,opt){ const f=frzOf(p); if(f==='none') return 3; if(f==='full') return 7; try{ return frzMax(p,opt||{days:5,start:1,sessions:0,checked:{}}).box; }catch(e){ return 5; } }
const dSince=d=>d?Math.round((new Date(today()+'T12:00')-new Date(d+'T12:00'))/86400000):-1;
/* après le premier batch : proposer directement la durée maximale */
/* ---------- pistes à l'étude : mêmes interrupteurs dans Profil et, une fois, sur l'écran Maintenant ---------- */
function ideasHTML(){ return [['coach','Coach en langage naturel','« J\'ai mangé un bo bun ce midi, ça change mon dîner ? » Tu écris, il ajuste ton plan.'],['kit','Le kit Keystone','Tes bases déjà prêtes (bocaux, crudités, sauces) et tes protéines fraîches, livrées chez toi. Il ne te resterait qu\'à cuire la protéine, 5 minutes.'],['week','Plats du week-end','Un vrai plat de restaurant le samedi, calculé pour qu\'il reste dans ton plan.'],['ring','La bague Keystone','Notre propre bague, ou un autre accessoire discret, pour suivre ton sommeil : ta nuit réelle arriverait toute seule, sans rien saisir, et tes repas du jour s\'y caleraient.']].filter(x=>x[0]!=='coach'||!coachUrl()).map(x=>'<div class="toggle" style="border-top:1px solid var(--line)"><div><b style="font-size:14px">'+x[1]+'</b><div class="muted sm">'+x[2]+'</div></div><label class="switch"><input type="checkbox" data-b="interest.'+x[0]+'" '+(S.interest[x[0]]?'checked':'')+'><i></i></label></div>').join(''); }
function ideasCard(){
  if(S.ideasSeen||!S.profile) return ''; const from=S.since||S.first; if(!from||dSince(from)<7) return '';
  return '<div class="card tight"><h2 style="margin-bottom:4px">Une semaine avec Keystone : ton avis oriente la suite</h2><p class="sm muted" style="margin:0 0 6px">Deux pistes que nous étudions, sans date ni promesse de sortie. Coche ce qui t\'intéresserait. Ton choix reste noté sur cet appareil, rien n\'est envoyé.</p>'+ideasHTML()+
    '<div class="row" style="gap:8px;margin-top:12px"><button class="btn sm" data-a="ideas">C\'est noté</button><button class="btn sm ghost" data-a="ideas">Pas maintenant</button></div><p class="sm muted" style="margin:8px 0 0">Tu retrouves ces choix à tout moment dans ton profil, carte « À l\'étude ».</p></div>';
}
function lenCard(){
  const p=S.profile; if(!p) return '';
  const from=S.start.cookAt||S.since; if(!from||dSince(from)<S.batch.days-(S.start.cookAt?1:0)) return '';
  if(S.lenNudge&&dSince(S.lenNudge)<14) return '';
  const mx=batchMax(p,S.batch); if(mx<=S.batch.days) return '';
  return '<div class="card tight"><h2 style="margin-bottom:4px">Premier batch bouclé : vois plus grand</h2><p class="sm" style="margin:0 0 8px">Tu connais maintenant le déroulé. Ton '+(frzOf(p)==='small'?'compartiment':'congélateur')+' tient <b>'+mx+' jours</b> : en passant de '+S.batch.days+' à '+mx+', tu cuisines moins souvent pour le même résultat.</p>'+
    '<p class="sm muted" style="margin:0 0 10px">Compte environ '+gap(Math.round((40+16*mx)/5)*5)+' de cuisine par session. Quantités, boîtes et liste de courses se recalculent tout de suite. Tu peux revenir en arrière à tout moment, dans <a href="#" data-a="tab|batch">l\'onglet Batch</a>, ligne « Jours couverts ».</p>'+
    '<div class="row" style="gap:8px"><button class="btn sm" data-a="lennudge|go">Passer à '+mx+' jours</button><button class="btn sm ghost" data-a="lennudge|later">Pas maintenant</button></div></div>';
}
function freezerNeed(B){
  const fz=B.boxes.filter(b=>b.store==='congélo').map(b=>volOf(b.content)).concat(B.boost.map(b=>volOf([b]))), boxes=fz.length;
  const Lbox=fz.reduce((s,ml)=>s+BOX_L[boxSize(ml)]*1.5,0), Lb=fz.reduce((s,ml)=>s+ml/1000,0);   // boîte en verre : contenance × 1,5 (parois, couvercle, vides) ; sachet à plat : le volume du contenu
  let prot=0; B.prot.forEach(x=>{ const k=K.PROT[x.food].keep; if(k==='congélateur') prot+=x.n; else if(k.indexOf('frais')>=0||k.indexOf('fraîche')>=0) prot+=x.lateN||0; });
  return {boxes,prot,L:Math.round(Lbox+prot*0.3),Lbag:Math.round(Lb+prot*0.3)};
}
function freezerMsg(p,B,opt){
  const f=frzOf(p), F=FRZ[f], nd=freezerNeed(B), what=(nd.boxes?nd.boxes+' boîte'+(nd.boxes>1?'s':''):'')+(nd.boxes&&nd.prot?' et ':'')+(nd.prot?nd.prot+' portion'+(nd.prot>1?'s':'')+' de protéines':'');
  const fits=n=>{ try{ const b=K.batch(p,Object.assign({},opt,{days:n,sessions:Math.min(opt.sessions||0,n)})), x=freezerNeed(b); return f==='none'?x.boxes===0:x.Lbag<=F.cap; }catch(e){ return false; } };
  const maxDays=()=>{ for(let n=B.n-1;n>=3;n--) if(fits(n)) return n; return 3; };
  const ban=(warn,t)=>'<div class="banner'+(warn?' warn':'')+'"><span></span><div>'+t+'</div></div>';
  if(f==='full') return (nd.boxes+nd.prot)?'<p class="sm muted" style="margin:8px 0 0">Au congélateur : '+what+', environ '+nd.L+' L.</p>':'';
  if(f==='none'){
    if(!nd.boxes&&!nd.prot) return ban(false,'<b>Sans congélateur, ce batch tient entièrement au frigo.</b> Achète viande et poisson frais, pour 2 jours au plus.');
    if(!nd.boxes) return ban(false,'<b>Sans congélateur, tes boîtes tiennent au frigo sur ce batch.</b> Protéines : achète-les fraîches en deux fois, elles se gardent 2 jours, et évite le poisson et la viande vendus surgelés.');
    return ban(true,'<b>Sans congélateur, ce batch ne tient pas.</b> '+(nd.boxes?nd.boxes+' boîte'+(nd.boxes>1?'s':'')+' dépasse'+(nd.boxes>1?'nt':'')+' la durée au frigo : limite-toi à <b>'+maxDays()+' jours</b> et cuisine deux fois par semaine. ':'')+(nd.prot?'Protéines : '+nd.prot+' portion'+(nd.prot>1?'s':'')+' devrai'+(nd.prot>1?'ent':'t')+' être congelée'+(nd.prot>1?'s':'')+'. Achète-les fraîches la veille ou le jour même, et évite le poisson et la viande vendus surgelés.':''));
  }
  const rule='<b>Petit compartiment : réserve-le entièrement au batch</b>, boîtes et protéines. Sors-en tout le reste (glaces, pain, surgelés) avant ta session.';
  if(!nd.boxes&&!nd.prot) return ban(false,rule+' Ce batch n\'a rien à congeler.');
  if(nd.L<=F.cap*0.85) return ban(false,rule+' À congeler : '+what+', environ '+nd.L+' L sur les '+F.cap+' L utiles d\'un compartiment courant : ça rentre.');
  if(nd.Lbag<=F.cap) return ban(true,rule+' À congeler : '+what+'. <b>En boîtes, c\'est trop juste</b> (environ '+nd.L+' L pour '+F.cap+' L utiles). <b>En sachets à plat, oui</b> (environ '+nd.Lbag+' L) : congèle ces portions en sachets, et transvase dans une boîte la veille, au frigo.');
  return ban(true,rule+' À congeler : '+what+', environ '+nd.Lbag+' L même en sachets à plat, pour '+F.cap+' L utiles. <b>Ça ne rentre pas : passe à '+maxDays()+' jours.</b>');
}
function keepTxt(x,B){
  const k=K.PROT[x.food].keep;
  if(k.indexOf('frais')<0&&k.indexOf('fraîche')<0) return k;
  const late={length:x.lateN||0};
  if(!late.length) return 'au frigo, mangé dans les 2 jours';
  if(late.length===x.days.length) return 'à congeler le jour de l\'achat, ou à acheter la veille du repas';
  return (B.same?'au frigo jusqu\'au surlendemain de la cuisine':'au frigo pour les 2 premiers jours')+' · congèle les '+late.length+' autre'+(late.length>1?'s':'')+' portion'+(late.length>1?'s':'')+' le jour de l\'achat';
}
/* ============================================================
   CONFIGURATEUR DE LA SEMAINE (v1.82) : voir tout le batch d'un coup d'œil, échanger un aliment, changer de système avec aperçu
============================================================ */
const VEG_NOTE={zucchini:'Le plus léger et le plus digeste le soir. Goût neutre, se marie avec tout.',broccoli:'Fibres, vitamine C et folates. Goût plus marqué, très rassasiant.',greenbeans:'Surgelés : aucun épluchage, se gardent des mois. Croquants, fibres.'};
const CAT_C={prot:'var(--primary)',starch:'var(--adjust)',legume:'var(--sleep)',veg:'var(--go)'};
let _cfg=null, _cfgPrev=null, _cfgUndo=null;
/* les choix du configurateur valent pour le prochain batch : la semaine en cours ne bouge pas (zéro décision au quotidien) */
/* ---------- quand on cuisine (v2.16, v2.17) : le rythme habituel (S.batch : start = premier jour couvert, days, same), et des batchs datés à part (S.batch.mv) ----------
   same : 0 = cuisine la veille du premier jour ; 1 = premier jour mangé le jour de la cuisine ; 2 = pareil, mais seulement à partir du dîner.
   mv = {list:[{start,days,wk,same,fix}], then, once, moved, undo, app} : batchs datés, dans l'ordre, puis retour au rythme habituel à partir de then.
   fix : déjà cuisiné ou en cours de cuisine, ses jours ne changent plus. undo : état d'avant le déplacement, tant qu'il n'a pas commencé. */
function isoD(x){ const a=x.split('-'); return new Date(+a[0],a[1]-1,+a[2]); }
function addD(d,n){ return new Date(d.getFullYear(),d.getMonth(),d.getDate()+n); }
function daysTo(a,b){ return Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/864e5); }
function usualAfter(d,w,min){ let x=addD(d,min||1); while(x.getDay()!==w) x=addD(x,1); return x; }
function cookDay(start,same){ return addD(start,same?0:-1); }
/* cur : le batch qu'on mange ; next : le prochain à cuisiner, celui d'aujourd'hui compris (le même que cur si on mange le premier jour le jour de la cuisine) */
function batchSpan(){
  const b=S.batch, m=b.mv, t=today(), use=d=>({start:d,days:b.days,same:b.same||0,wk:wkN(d)}); let E;
  if(m&&t<m.then){ const th=isoD(m.then); E=m.list.map(e=>({start:isoD(e.start),days:e.fix?e.days:b.days,same:e.same||0,wk:e.wk,fix:e.fix})).concat([use(th),use(addD(th,7))]); }
  else { const n=usualAfter(logicalDate(),b.start); E=[-14,-7,0,7].map(k=>use(addD(n,k))); }
  E.forEach((e,i)=>{ if(E[i+1]&&!e.fix) e.days=Math.min(e.days,daysTo(e.start,E[i+1].start)); });
  return {cur:E.filter(e=>iso(e.start)<=t).pop()||E[0],next:E.find(e=>iso(cookDay(e.start,e.same))>=t)||E[E.length-1]};
}
function nextStart(){ return batchSpan().next.start; }
function curStart(){ return batchSpan().cur.start; }
/* réglages passés au moteur pour le batch en cours ('now') ou le prochain ('next') */
function bOpt(w){ const x=batchSpan()[w==='now'?'cur':'next']; return Object.assign({},S.batch,{days:x.days,start:x.start.getDay(),same:x.same}); }
const fixE=e=>({start:iso(e.start),days:e.days,wk:e.wk,same:e.same,fix:1}), prevE=e=>({start:iso(addD(e.start,-7)),days:e.days,wk:e.wk-1,same:e.same,fix:1});
/* déplacement encore annulable, et le rythme d'avant ce déplacement */
function mvOpen(){ const m=S.batch.mv; if(!m||!m.undo||m.app||!m.moved) return null; const e=m.list.find(x=>x.start===m.moved); return e&&iso(cookDay(isoD(e.start),e.same))>=today()?m:null; }
function baseState(){ const m=mvOpen(); return m?{start:m.undo.start,mv:m.undo.mv||null}:{start:S.batch.start,mv:S.batch.mv||null}; }
/* effet d'un nouveau jour de cuisine, sans rien appliquer : sert à l'aperçu et à la validation */
function movePlan(cook,once){
  const b=S.batch, keep={start:b.start,mv:b.mv}, st=baseState(), same=b.same||0; let sp;
  b.start=st.start; b.mv=st.mv; try{ sp=batchSpan(); } finally { b.start=keep.start; b.mv=keep.mv; }
  const X=addD(isoD(cook),same?0:1), t=today(), one=sp.cur.start.getTime()===sp.next.start.getTime(), d=daysTo(sp.cur.start,X);
  const late=!one&&d>=0&&d<=3&&d<sp.cur.days;   // le batch censé avoir commencé n'a pas été cuisiné : c'est lui qu'on décale
  const kept=iso(cookDay(sp.next.start,sp.next.same))===t&&daysTo(sp.next.start,X)>3;   // cuisiné aujourd'hui : il reste, on déplace le suivant
  const list=late||(one&&!kept)?[prevE(sp.cur)]:(kept&&!one?[fixE(sp.cur),fixE(sp.next)]:[fixE(sp.cur)]), last=list[list.length-1];
  const start=once?st.start:X.getDay(), then=once?usualAfter(X,start,3):addD(X,7);   // une seule fois : raccourci au besoin pour finir avant le batch habituel, jamais sous 3 jours
  const undo={start:st.start}; if(st.mv){ undo.mv=Object.assign({},st.mv); delete undo.mv.undo; }
  let mv={list:list.concat([{start:iso(X),wk:last.wk+1,same}]),then:iso(then),once:once?1:0,moved:iso(X),undo};
  if(once&&!late&&!kept){ if(!st.mv&&iso(sp.next.start)===iso(X)) mv=null; else if(st.mv&&st.mv.then===iso(X)&&iso(sp.next.start)===iso(X)) mv=undo.mv; }   // retour au jour habituel : rien à déplacer
  const over=mv?daysTo(X,addD(isoD(last.start),last.days)):0;
  return {start,X,then,days:Math.min(b.days,daysTo(X,then)),over:Math.max(0,over),mv};
}
/* les choix du configurateur suivent le prochain batch ; tout de suite si ce batch commence aujourd'hui ou hier */
function nextSync(at){ if(!S.next) return;
  if(at&&at<=today()){ Object.assign(S.profile,S.next); S.next=null; S.nextFrom=null; if(S.batch.mv) S.batch.mv.app=1; }
  else S.nextFrom=iso(nextStart()); }
function moveBatch(cook,once){
  const m=movePlan(cook,once); S.batch.start=m.start; if(m.mv) S.batch.mv=m.mv; else delete S.batch.mv;
  _cfgUndo=null; _mvD=null; _rview=null; _fview='next'; nextSync(iso(m.X));
}
/* jour habituel changé dans le profil : le batch en cours, ou cuisiné aujourd'hui, ne bouge pas */
function setUsual(w){ if(w===S.batch.start) return; const n=batchSpan().next, tod=iso(cookDay(n.start,n.same))===today();
  const X=tod?usualAfter(n.start,w,4):usualAfter(logicalDate(),w); moveBatch(iso(cookDay(X,S.batch.same)),false); }
/* premier jour mangé le lendemain ou le jour même : vaut à partir de la prochaine cuisine, jamais pour un batch en cours ou cuisiné aujourd'hui */
function setSame(v,days){
  const b=S.batch, sp=batchSpan(), t=today(), tod=iso(cookDay(sp.next.start,sp.next.same))===t, one=sp.cur.start.getTime()===sp.next.start.getTime(), m=b.mv;
  if(m){ const E=m.list.map(e=>({e,d:sp.cur.start.getTime()===isoD(e.start).getTime()?sp.cur.days:(sp.next.start.getTime()===isoD(e.start).getTime()?sp.next.days:e.days||b.days)}));
    m.list=E.map(({e,d})=>e.fix?e:(iso(cookDay(isoD(e.start),e.same))>t?Object.assign({},e,{same:v}):Object.assign({},e,{days:d,fix:1}))); delete m.undo; }
  if(!m||(tod&&iso(sp.next.start)===m.then)) b.mv={list:(one?[fixE(sp.cur)]:[fixE(sp.cur)].concat(tod?[fixE(sp.next)]:[])),then:iso(tod?addD(sp.next.start,7):sp.next.start)};
  b.same=v; if(days) b.days=days; b.sessions=Math.min(b.sessions||0,b.days);
  _cfgUndo=null; _mvD=null; nextSync();
}
/* nombre de jours couverts (v2.18) : vaut aussi pour le batch à cuisiner, celui d'aujourd'hui compris, même déplacé ou figé.
   S'il dépasse alors le début du suivant, le suivant commence juste après lui, raccourci pour retomber sur le jour habituel. */
function setDays(v){
  const b=S.batch, list=()=>{ const o={}; try{ const p=nextProf(); shopOf(p,K.batch(p,bOpt('next'))).forEach(a=>a.items.forEach(i=>o[i.id]={g:i.g,q:i.qty})); }catch(e){} return o; }, had=list();
  b.days=v; b.sessions=Math.min(b.sessions||0,v);
  const sp=batchSpan(), n=sp.next, m=b.mv;
  if(n.days!==v&&m){
    const X=n.start, end=addD(X,v), use=usualAfter(X,b.start,3), over=end>use, one=sp.cur.start.getTime()===X.getTime();
    const L=[one?prevE(n):fixE(sp.cur),{start:iso(X),days:v,wk:n.wk,same:n.same,fix:1}];
    if(over) L.push({start:iso(end),wk:n.wk+1,same:b.same||0});
    b.mv=Object.assign({},m,{list:L,then:iso(over?usualAfter(end,b.start,3):use)}); nextSync();
  }
  /* courses déjà cochées : la coche reste, avec ce qui était prévu quand elle a été mise */
  const now=list(), more=b.more||{}; b.more={};
  Object.keys(b.checked).forEach(id=>{ const from=more[id]||had[id]; if(from&&now[id]&&now[id].g>from.g&&now[id].q!==from.q) b.more[id]=from; });
}
/* le batch cuisiné aujourd'hui passe lui aussi au premier jour mangé ce soir */
function sameNow(){
  const b=S.batch, sp=batchSpan(), t=addD(logicalDate(),0);
  b.mv={list:[iso(sp.cur.start)===iso(t)?prevE(sp.cur):fixE(sp.cur),{start:iso(t),wk:sp.next.wk,same:b.same||0}],then:iso(addD(t,7))}; b.start=t.getDay();
  _cfgUndo=null; _mvD=null; nextSync(iso(t));
}
/* petit compartiment : manger le premier jour le jour de la cuisine fait gagner un jour de batch, sans place en plus */
function sameGain(p,opt){ if(frzOf(p)!=='small') return null; const o=Object.assign({},opt,{same:0}), e=batchMax(p,o), s=batchMax(p,Object.assign({},o,{same:1})); return s>e?{e,s}:null; }
const SAME_SEG=[[0,'Le lendemain'],[1,'Le jour de la cuisine']], NOON_SEG=[[1,'Avant le déjeuner'],[2,'Après le déjeuner']];
function sameHint(v,n,cov){
  if(!v) return 'Tu cuisines la veille, tout se range au frigo et au congélateur.';
  if(cov==='midi'||v===1) return 'Tu manges les boîtes du premier jour le jour même : il reste <b>'+(n-1)+' jours à stocker</b> pour '+n+' jours couverts.';
  return 'Tu manges la première boîte du soir le jour même. '+(cov==='soir'?'Il reste <b>'+(n-1)+' dîners à stocker</b>.':(n===7?'La boîte du midi attend au congélateur le jour de ta cuisine suivante : il reste <b>6 dîners et 7 déjeuners à stocker</b>. La toute première fois, prévois ce déjeuner à part.':'Le déjeuner du jour de cuisine n\'est pas dans le batch : prévois-le à part. Il reste <b>'+(n-1)+' jours à stocker</b>.'));
}
function sameField(p){
  const b=S.batch, v=b.same||0, cov=p.coverage, g=v?null:sameGain(p,{days:b.days,start:b.start,sessions:b.sessions||0}), sp=batchSpan(), n=sp.next, tod=iso(cookDay(n.start,n.same))===today();
  const wait=n.same!==v, from=wait?isoD((b.mv.list.find(e=>e.start>iso(n.start)&&(e.same||0)===v)||{start:b.mv.then}).start):n.start;
  return '<div class="field"><label>Premier jour mangé</label>'+seg('v',SAME_SEG,v?1:0,'same')+(v&&cov==='both'?'<div class="lab" style="margin-top:14px">Cuisine finie</div>'+seg('v',NOON_SEG,v,'same'):'')+
    '<span class="hint">'+sameHint(v,b.days,cov)+(wait?' <b>À partir de ta cuisine du '+dLong(cookDay(from,v))+'</b> : ton batch '+(tod?'d\'aujourd\'hui':'en cours')+' ne bouge pas.'+(tod&&v?' <a href="#" data-a="samenow">Commencer dès aujourd\'hui</a>':''):'')+'</span>'+
    (g?'<div class="banner"><span></span><div><b>Conseillé pour ton petit compartiment : '+g.s+' jours, sans place en plus.</b> Tu manges le premier jour le jour de la cuisine, il reste '+(g.s-1)+' jours à stocker, comme pour un batch de '+(g.s-1)+' jours.<br><button class="btn sm" style="margin-top:10px" data-a="samego|'+g.s+'">'+(b.days===g.s?'Manger le 1er jour le jour même':'Passer à '+g.s+' jours')+'</button></div></div>':'')+'</div>';
}
const dLong=d=>K.DOW_FR[d.getDay()]+' '+dShort(d).replace(/\.$/,'');
const spanTxt=(d,n)=>n+' jours, du '+dLong(d)+' au '+dLong(addD(d,n-1));
let _mvD=null;   // brouillon du formulaire « Changer le jour » : {cook,once}
function lateBatch(){ const c=batchSpan().cur, d=daysTo(c.start,logicalDate()); return !S.batch.mv&&c.start.getTime()!==nextStart().getTime()&&d>=0&&d<=2&&d+1<c.days&&!(S.since&&S.since>iso(c.start))?c:null; }
function moveCard(){
  const sp=batchSpan(), ns=sp.next.start, t=addD(logicalDate(),0), b=S.batch, m=mvOpen(), ph1=!!m, sm=b.same||0, me=m&&m.list.find(e=>e.start===m.moved), ne=m&&(m.list[m.list.indexOf(me)+1]||{start:m.then,same:sm}), st=baseState(), uc=cookDay(isoD('2026-01-04'),sm).getDay()+st.start, UC=uc%7, late=lateBatch();
  if(!_mvD) return (ph1?'<p class="sm" style="margin:0 0 10px"><b>'+(m.once?'Batch déplacé, cette fois seulement.':'Nouveau jour de cuisine : le '+K.DOW_FR[(b.start+(sm?0:6))%7]+'.')+'</b> Il couvre '+spanTxt(isoD(m.moved),Math.min(me.fix?me.days:b.days,daysTo(isoD(m.moved),isoD(ne.start))))+'. Cuisine suivante : '+dLong(cookDay(isoD(ne.start),ne.same||0))+'.</p>':'')+'<div class="mvb"><button class="btn sm" data-a="mvopen">Changer le jour</button>'+(ph1?'<button class="btn sm ghost" data-a="mvundo">Revenir au '+K.DOW_FR[UC]+'</button>':'')+'</div>'+
    (late&&!ph1?'<p class="sm muted mvl">Le batch prévu à partir du '+dLong(late.start)+' n\'est pas encore cuisiné ? <a href="#" data-a="mvnow">Je le cuisine aujourd\'hui</a></p>':'');
  const opts=[], y=addD(t,-1), dc=daysTo(sp.cur.start,addD(y,sm?0:1));
  if(!m&&sp.cur!==sp.next&&dc>0&&dc<=3&&dc<sp.cur.days) opts.push([y,'Hier, ']);
  const last=Math.max(6,daysTo(t,ns)+2); for(let i=0;i<=last;i++) opts.push([addD(t,i),i===0?'Aujourd\'hui, ':(i===1?'Demain, ':'')]);
  const P=movePlan(_mvD.cook,_mvD.once), cut=b.days-P.days, nc=cookDay(P.then,sm);
  return '<div class="mvf"><div class="field"><label for="mvSel">Je cuisine</label><select id="mvSel" data-mv="1">'+opts.map(o=>{ const v=iso(o[0]), l=o[1]+dLong(o[0]); return '<option value="'+v+'"'+(v===_mvD.cook?' selected':'')+'>'+l[0].toUpperCase()+l.slice(1)+(o[0].getDay()===UC?' · jour habituel':'')+'</option>'; }).join('')+'</select></div>'+
    '<div class="field"><label>Pour</label><div class="seg"><button data-a="mvonce|1" class="'+(_mvD.once?'on':'')+'">Cette fois</button><button data-a="mvonce|0" class="'+(_mvD.once?'':'on')+'">Toutes les semaines</button></div><span class="hint">'+(_mvD.once?'<b>Conseillé pour un imprévu.</b> Ton jour habituel reste le '+K.DOW_FR[UC]+'.':'Ton jour de cuisine devient le <b>'+K.DOW_FR[isoD(_mvD.cook).getDay()]+'</b>.')+'</span></div>'+
    '<p class="sm" style="margin:0 0 12px"><b>Ce batch couvre '+spanTxt(P.X,P.days)+'.</b> '+(cut>0?'Il compte '+cut+' jour'+(cut>1?'s':'')+' de moins que d\'habitude, pour finir avant le suivant. ':'')+(P.over>0?'Ton batch précédent couvre encore '+(P.over>1?P.over+' de ces jours':'le premier jour')+' : tu auras des boîtes en double. ':'')+'Cuisine suivante : '+dLong(nc)+'. Quantités, courses et boîtes suivent.</p>'+
    '<div class="row" style="gap:8px"><button class="btn sm pri" data-a="mvgo">Valider</button><button class="btn sm ghost" data-a="mvclose">Annuler</button></div></div>';
}
/* petit-déjeuner du batch (v1.96) : la formule tourne une fois par batch selon le système ; numéro de batch tiré de sa date de début */
const wkN=d=>Math.floor((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(2026,0,4))/864e5/7);
function pdSync(){ if(S.profile&&S.batch){ const c=batchSpan().cur; S.profile.pdF=K.pdRot(S.profile,c.wk); S.profile.pdS=c.start.getDay(); S.profile.pdSame=c.same?1:0; } }
function nextProf(){ const o=Object.assign({},S.profile,S.next||{},{lrot:2}); if(S.batch){ const n=batchSpan().next; o.pdF=K.pdRot(o,n.wk); o.pdS=n.start.getDay(); o.pdSame=n.same?1:0; } return o; }
function setNext(f,v){ _fview='next'; const cur=S.profile[f], same=f==='rot'?JSON.stringify(v||{})===JSON.stringify(cur||{}):v===cur;
  S.next=Object.assign({},S.next); if(same) delete S.next[f]; else S.next[f]=v;
  if(S.next.rot&&!Object.keys(S.next.rot).some(k=>Object.keys(S.next.rot[k]||{}).length)&&!Object.keys(S.profile.rot||{}).some(k=>Object.keys(S.profile.rot[k]||{}).length)) delete S.next.rot;
  if(!Object.keys(S.next).length){ S.next=null; S.nextFrom=null; } else S.nextFrom=iso(nextStart()); }
const dShort=d=>d.getDate()+' '+FR_MON[d.getMonth()];   // _cfg : pastille ouverte ; _cfgPrev : système en aperçu ; _cfgUndo : dernier échange, annulable
function cfgKpi(p){ const B=K.batch(p,bOpt('next')); return {box:B.boxes.length+B.boost.length,min:Math.round(B.minutes/5)*5,eur:B.cost}; }
function cfgDelta(a,b){ const t=[]; const de=b.eur-a.eur, dm=b.min-a.min;
  t.push(Math.abs(de)<1?'même budget':(de>0?'+':'−')+Math.abs(de)+' €'); t.push(Math.abs(dm)<5?'même temps de cuisine':(dm>0?'+':'−')+gap(Math.abs(dm))+' de cuisine'); return t.join(' · '); }
function cfgQ(it){ const f=F[it.food]; if(it.food==='egg') return Math.round(it.g/55)+' œufs';
  if(f.b==='sec') return Math.round(it.g*f.y/5)*5+' g cuit'; if(f.b==='cru'&&(it.role==='starch'||it.role==='veg')) return f.y===1?it.g+' g cru':Math.round(it.g*f.y/10)*10+' g cuit'; return it.g+' g'; }
/* l'assiette dessinée : un anneau, une part par famille, au poids servi */
function plateSVG(m,size){
  const r=15.9155, parts={prot:0,starch:0,legume:0,veg:0};
  m.items.forEach(it=>{ const f=F[it.food]; const c=f.b==='sec'?it.g*f.y:(f.b==='cru'&&it.role!=='prot'?it.g*(f.y||1):it.g); if(it.role==='prot') parts.prot+=c; else if(it.role==='starch') parts.starch+=c; else if(it.role==='legume') parts.legume+=c; else if(it.role==='veg') parts.veg+=c; });
  const tot=parts.prot+parts.starch+parts.legume+parts.veg||1; let off=25, segs='';
  ['prot','legume','starch','veg'].forEach(k=>{ const v=parts[k]/tot*100; if(v<=0) return; segs+='<circle cx="21" cy="21" r="'+r+'" fill="none" stroke="'+CAT_C[k]+'" stroke-width="5.2" stroke-dasharray="'+Math.max(0,v-1.2).toFixed(2)+' '+(100-Math.max(0,v-1.2)).toFixed(2)+'" stroke-dashoffset="'+off.toFixed(2)+'"/>'; off-=v; });
  return '<svg class="plate" viewBox="0 0 42 42" width="'+size+'" height="'+size+'" aria-hidden="true"><circle cx="21" cy="21" r="20.2" fill="var(--surface)" stroke="var(--line2)" stroke-width=".5"/><circle cx="21" cy="21" r="'+r+'" fill="none" stroke="var(--surface2)" stroke-width="5.2"/>'+segs+
    '<text x="21" y="21.2" text-anchor="middle" class="pk">'+nf(m.mac.kcal)+'</text><text x="21" y="26" text-anchor="middle" class="pu">kcal</text></svg>';
}
function cfgChip(key,label,q,cat,sel,changed){ return '<button class="pchip'+(sel?' sel':'')+(changed?' chg':'')+'" data-a="cfg|'+key+'"><i style="background:'+CAT_C[cat]+'"></i><span>'+esc(label)+'</span><b>'+q+'</b></button>'; }
/* une case = un repas du batch ; old = semaine d'avant (aperçu) pour marquer ce qui change */
/* petit-déjeuner du jour dans la mosaïque : la formule, ses aliments principaux et ses kcal ; toucher ouvre le détail et l'échange (v1.99) */
function cfgBk(p,m,dow,old,i){
  if(!m||m.type!=='ks'||p.breakfast==='none'||p.breakfast==='own') return '';
  const f=K.pdForm(p,dow), main=m.items.filter(i=>i.role==='prot'||i.role==='starch'||i.food==='avocado'||i.food==='apple'||i.food==='mveg');
  return '<button class="pbk'+(old&&old!==f?' chg':'')+'" data-a="cfg|PD.'+dow+'" aria-label="Petit-déjeuner de '+K.DOW_FR[dow]+' : '+esc(K.PD_FORMS[f].n)+'. Voir le détail ou échanger"><span class="pml">Matin</span>'+plateSVG(m,44)+'<span class="pbt"><b>'+esc(K.PD_FORMS[f].n)+'</b><span>'+main.map(i=>i.food==='egg'?cfgQ(i):esc(({bread:'Pain au levain',breadgf:'Pain sans gluten',rye:'Pain de seigle',whey:'Whey',pea:'Protéine de pois',mveg:'Légumes',oats:'Avoine',cottage:'Cottage'})[i.food]||sn(i.food))+' '+cfgQ(i)).join(' · ')+'</span><span class="pbs">'+(m.kind==='muffins'?'Muffins du batch · '+((i<(S.batch&&batchSpan().next.same?4:3))?'frigo':'congélo'):m.kind==='bol'?'Bocal préparé la veille · frigo':m.kind==='skyr'||m.kind==='porridge'?'Bol préparé la veille · frigo':'Préparé le matin même')+'</span></span></button>';
}
/* échange de petit-déjeuner : pour un matin, ou pour tous les matins du batch ; 'auto' = la rotation du système */
let _pdAll=false;
/* la formule Keystone sans œufs (allergie) est un bol : la décrire comme tel */
const pdDesc=(f,p)=>f==='A'&&K.has(p,'egg')?'Bol d\'avoine, fruits, lin et oléagineux':K.PD_FORMS[f].d;
const PD_RANK=['A','C','D','B'];
function pdOptions(p,dow,all){
  const P=(p.rot&&p.rot.P)||{}, days=K.batch(p,bOpt('next')).days, base=K.pdBase(p,dow), seq=[...new Set(days.map(d=>K.pdBase(p,d)))];
  const withP=N=>{ const R=JSON.parse(JSON.stringify(p.rot||{})); if(Object.keys(N).length) R.P=N; else delete R.P; return Object.assign({},p,{rot:R}); };
  const forms=PD_RANK.filter(f=>K.pdFormOK(f,p));
  if(!all) return {cur:K.pdForm(p,dow),list:[base].concat(forms.filter(f=>f!==base)).map(f=>{ const N=Object.assign({},P); if(f===base) delete N[dow]; else N[dow]=f; return {id:f,rec:f===base,p:withP(N)}; })};
  const now=[...new Set(days.map(d=>K.pdForm(p,d)))], same=days.every(d=>K.pdForm(p,d)===K.pdBase(p,d));
  return {cur:same?'auto':now.length===1?now[0]:'',list:[{id:'auto',rec:true,seq,p:withP({})}].concat(forms.filter(f=>!(seq.length===1&&seq[0]===f)).map(f=>{ const N={}; for(let d=0;d<7;d++) N[d]=f; return {id:f,p:withP(N)}; }))};
}
const pdLab=(p,o)=>o.id==='auto'?(o.seq.length>1?'Alterner, comme prévu en '+K.SYSTEMS[p.system].n:K.PD_FORMS[o.seq[0]].n):K.PD_FORMS[o.id].n;
function pdSheet(p,dow){
  const m=K.basePlan(p,dow).pd; if(!m||m.type!=='ks') return '';
  const f=K.pdForm(p,dow), k0=cfgKpi(p), O=pdOptions(p,dow,_pdAll), day=K.DOW_FR[dow], alone=PD_RANK.filter(x=>K.pdFormOK(x,p)).length<2;
  const rows=O.list.map(o=>{ const on=o.id===O.cur, id=o.id==='auto'?o.seq[0]:o.id, F0=K.PD_FORMS[id], pl=K.basePlan(o.p,dow).pd;
    const d=o.id==='auto'&&o.seq.length>1?o.seq.map(x=>K.PD_FORMS[x].n).join(', ')+' : un jour chacun, à tour de rôle.':pdDesc(id,p)+'.';
    const inf=[o.id==='auto'&&o.seq.length>1?'':F0.min+' min le matin',id==='C'&&!(o.id==='auto'&&o.seq.length>1)?'au four pendant ta séance':'',on?'':cfgDelta(k0,cfgKpi(o.p)).split(' · ')[0]].filter(Boolean).join(' · ');
    return '<button class="opt sw'+(on?' on':'')+'" data-a="cfgpick|PD.'+dow+'|'+o.id+'">'+(o.rec?'<span class="tag">Conseillé</span>':'')+'<b>'+esc(pdLab(p,o))+(o.id==='auto'&&o.seq.length>1?'':' <em>'+nf(pl.mac.kcal)+' kcal</em>')+'</b><span>'+esc(d)+'</span>'+(inf?'<span class="swd">'+inf+'</span>':'')+'</button>'; }).join('');
  return '<div class="sheet-bg" data-a="cfgclose"></div><div class="sheet" role="dialog" aria-label="Petit-déjeuner de '+day+'"><div class="sheet-h"><div><div class="over">Petit-déjeuner · '+day+' de ton prochain batch</div><h2 style="margin:4px 0 0">'+esc(K.PD_FORMS[f].n)+'</h2></div><button class="sheet-x" data-a="cfgclose" aria-label="Fermer">'+IC('<path d="M6 6l12 12M18 6L6 18"/>')+'</button></div>'+
    groupedHTML('pd',m)+macroHTML(m.mac)+'<details class="pdhow"><summary>Comment le préparer</summary>'+pdRecipe(m.kind,p)+'</details>'+
    '<div class="over" style="margin:20px 0 8px">Échanger</div>'+(alone?'<p class="sm muted" style="margin:0">C\'est la seule formule compatible avec ton allergie au lait.</p>':
    '<div class="seg" style="margin-bottom:4px"><button data-a="pdall|" class="'+(_pdAll?'':'on')+'">'+day.charAt(0).toUpperCase()+day.slice(1)+' seulement</button><button data-a="pdall|1" class="'+(_pdAll?'on':'')+'">Tous les matins</button></div>'+pvNote()+rows)+'</div>';
}
/* depuis l'aperçu d'un système, choisir une option adopte aussi ce système : le dire avant */
function pvNote(){ return _cfgPrev&&_cfgPrev!==nextProf().system?'<p class="sm muted" style="margin:8px 0 4px">Tu regardes un aperçu : choisir une option ici adopte aussi le système <b>'+K.SYSTEMS[_cfgPrev].n+'</b> pour ton prochain batch.</p>':''; }
function cfgMeal(p,s,k,m,old,store){
  const lbl=k==='dej'?'Midi':'Soir';
  if(!m) return '';
  if(m.type!=='ks') return '<div class="pmeal free"><div class="pml">'+lbl+'</div><div class="pfree">'+(s.free?'Repas libre':'Hors système')+'<small>≈ '+nf(m.target.kcal)+' kcal</small></div></div>';
  const prot=m.items.find(i=>i.role==='prot'), st=m.items.find(i=>i.role==='starch'), leg=m.items.find(i=>i.role==='legume'), veg=k==='din'?m.items.find(i=>i.role==='veg'):null;
  const pk=k==='dej'?'L.'+s.lunchOrig:'D.'+s.dinOrig, sk=k==='dej'?'SL':'SD', vk='V.'+s.vegOrig;
  const ch=(a,b)=>!!old&&a!==b;
  let c='';
  if(prot) c+=cfgChip(pk,sn(prot.food).replace(' %','\u00a0%'),cfgQ(prot),'prot',_cfg===pk,old&&ch(k==='dej'?old.lunchProt:old.dinProt,prot.food));
  if(store) c+='<div class="pbox"><div class="pst">'+({jour:'Boîte du jour même',wait:'Au congélo, pour la cuisine suivante',none:'Hors batch, à prévoir à part'}[store]||'Boîte au '+store)+'</div>';
  if(leg) c+='<div class="pchip fix"><i style="background:'+CAT_C.legume+'"></i><span>'+sn(leg.food)+'</span><b>'+cfgQ(leg)+'</b></div>';
  if(st) c+=cfgChip(sk,sn(st.food),cfgQ(st),'starch',_cfg===sk,old&&ch(k==='dej'?old.lunchStarch:old.dinStarch,st.food));
  if(veg) c+=cfgChip(vk,sn(veg.food),cfgQ(veg),'veg',_cfg===vk,old&&ch(old.veg,veg.food));
  if(store) c+='</div>';
  if(k==='dej') c+='<div class="pchip fix"><i style="background:'+CAT_C.veg+'"></i><span>Crudités</span><b>à la minute</b></div>';
  return '<div class="pmeal"><div class="pml">'+lbl+'</div>'+plateSVG(m,62)+'<div class="pchips">'+c+'</div></div>';
}
/* rappel des systèmes (v1.92) : compté sur une semaine de 7 jours, avec tes régime et allergies, sans tes échanges */
function cfgCompare(p,q){
  const ks=Object.keys(K.SYSTEMS), C={};
  ks.forEach(x=>{ const W=K.week(Object.assign({},p,{system:x,rot:null})), u=f=>new Set(W.filter(s=>f(s)!=null).map(f)).size;
    C[x]={L:u(s=>s.lunchProt),D:u(s=>s.free?null:s.dinProt),SL:u(s=>s.lunchStarch),SD:u(s=>s.free?null:s.dinStarch),V:u(s=>s.free?null:s.veg),F:W.filter(s=>s.free).length}; });
  const PR={}; ks.forEach(x=>{ const r=(K.PD_ROT[x]||['A']).filter(f=>K.pdFormOK(f,p)); PR[x]=r.length; });
  const rows=[['Petit-déjeuner','P'],['Protéines du midi','L'],['Protéines du soir','D'],[p.coverage==='both'?'Féculents midi + soir':'Féculents','S'],['Légumes du soir','V'],['Repas libre','F']].filter(r=>!(r[1]==='P'&&(p.breakfast==='none'||p.breakfast==='own'))&&!(p.coverage==='soir'&&r[1]==='L')&&!(p.coverage==='midi'&&(r[1]==='D'||r[1]==='V')));
  const val=(c,k,x)=>k==='P'?(PR[x]>1?PR[x]+' en '+(x==='vari'?'cycle':'alternance'):'1 formule'):k==='S'?(p.coverage==='soir'?c.SD:p.coverage==='midi'?c.SL:c.SL+' + '+c.SD):k==='F'?(c.F?c.F+' par sem.':'aucun'):c[k];
  return '<div class="syscmp"><div class="sch"><span></span>'+ks.map(x=>'<b class="'+(q.system===x?'on':'')+'">'+K.SYSTEMS[x].n+'</b>').join('')+'</div>'+
    rows.map(r=>'<div><span>'+r[0]+'</span>'+ks.map(x=>'<i class="'+(q.system===x?'on':'')+'">'+val(C[x],r[1],x)+'</i>').join('')+'</div>').join('')+
    '<p>'+esc(K.SYSTEMS[q.system].d)+'</p></div>';
}
function cfgVariety(p,W,days){
  const L={}, D={}, V={}; days.forEach(d=>{ const s=W[d]; if(p.coverage!=='soir'&&s.lunchProt) L[s.lunchProt]=(L[s.lunchProt]||0)+1; if(p.coverage!=='midi'&&!s.free&&s.dinProt){ D[s.dinProt]=1; V[s.veg]=1; } });
  const n=days.length, top=Object.keys(L).sort((a,b)=>L[b]-L[a])[0], t=[];
  if(p.coverage!=='soir') t.push('<b>'+Object.keys(L).length+'</b> protéine'+(Object.keys(L).length>1?'s':'')+' le midi');
  if(p.coverage!=='midi') t.push('<b>'+Object.keys(D).length+'</b> le soir', '<b>'+Object.keys(V).length+'</b> légume'+(Object.keys(V).length>1?'s':''));
  const mono=top&&L[top]===n&&n>=3?'<p class="sm muted" style="margin:6px 0 0">'+sn(top)+' tous les midis : c\'est voulu, zéro décision. Le goût tourne chaque jour avec les épices. Lassé ? Touche-le pour l\'échanger, ou passe en Équilibre.</p>':'';
  return '<p class="sm" style="margin:0">'+t.join(' · ')+' sur '+n+' jours.</p>'+mono;
}
/* les choix d'une pastille, du conseillé au moins adapté */
/* repères de santé sur la semaine entière (v1.91) : un échange peut éloigner des recommandations ; on prévient, on ne bloque pas.
   Sources : PNNS / Santé publique France (viande hors volaille ≤ 500 g par semaine) ; ANSES (poisson 2 fois par semaine dont 1 gras, en variant espèces et lieux d'approvisionnement). */
function weekGuide(p,base){
  /* compté sur les jours de ton batch, ceux que tu vois dans la mosaïque ; avec base (le batch avant le changement), on sépare ce qui était déjà prévu de ce que le changement ajoute */
  const days=(S.batch?K.batch(p,bOpt('next')).days:[0,1,2,3,4,5,6]), W=K.week(p), W0=base?K.week(base):null, N=days.length, cnt={}, where={}, red={g:0,d:[]}, out=[];
  const dn=d=>K.DOW[d].toLowerCase(), lst=a=>a.length>1?a.slice(0,-1).join(', ')+' et '+a[a.length-1]:a[0]||'';
  const dl=(id,ms)=>{ if(!W0) return ' ('+ms.map(x=>dn(x.d)).join(', ')+')'; const a=ms.filter(x=>has0(x.d,id,x.m)).map(x=>dn(x.d)), b=ms.filter(x=>!has0(x.d,id,x.m)).map(x=>dn(x.d));
    return ' : '+[a.length?lst(a)+' (déjà prévu'+(a.length>1?'s':'')+')':'',b.length?lst(b)+' (ce changement)':''].filter(Boolean).join(', ')+'.'; };
  /* la protéine comptée est celle de l'assiette affichée (basePlan), exactement comme dans la mosaïque */
  const pid=(q,d,m)=>{ let pl=null; try{ pl=K.basePlan(q,d); }catch(e){} const ml=pl&&pl[m]; if(!ml||ml.type!=='ks'||!ml.items) return null; const it=ml.items.find(i=>i.role==='prot'); return it?it.food:null; };
  const has0=(d,id,m)=>!!base&&pid(base,d,m)===id;
  days.forEach(dw=>{ const s=W[dw]; let pl=null; try{ pl=K.basePlan(p,s.dow); }catch(e){}
    [[pid(p,dw,'dej'),'dej'],[pid(p,dw,'din'),'din']].forEach(([id,m])=>{ if(!id||(m==='dej'&&p.coverage==='soir')||(m==='din'&&p.coverage==='midi')) return; cnt[id]=(cnt[id]||0)+1; (where[id]=where[id]||[]).push({d:s.dow,m});
      if(id==='beef'||id==='pork'){ const it=pl&&pl[m]&&pl[m].items&&pl[m].items.find(i=>i.food===id); red.g+=it?it.g:150; red.d.push({d:s.dow,m,id}); } }); });
  const lim=Math.round(500*N/7);
  if(red.g>lim){ const rd=red.d.map(x=>dn(x.d)); out.push({k:'red',t:'Avec ce choix, ton batch aurait environ '+nf(g10(red.g))+' g de viande rouge en '+N+' jours ('+rd.join(', ')+'). Le repère : 500 g par semaine au plus, soit environ '+nf(g10(lim))+' g sur '+N+' jours.'}); }
  const fish=Object.keys(cnt).filter(id=>K.PROT[id]&&K.PROT[id].t.indexOf('fish')>=0&&id!=='tuna');
  fish.forEach(id=>{ if(cnt[id]>=3) out.push({k:'fish-'+id,t:'Avec ce choix, ton batch aurait '+sn(id).toLowerCase()+' '+cnt[id]+' fois en '+N+' jours'+dl(id,where[id])+(W0?'':'.')+' Le repère : du poisson 2 fois par semaine, dont 1 gras, en variant les espèces.'}); });
  const fatIds=fish.filter(id=>K.PROT[id].t.indexOf('fatty')>=0), fat=fatIds.reduce((a,id)=>a+cnt[id],0);
  if(fat>=3&&!fatIds.some(id=>cnt[id]>=3)) out.push({k:'fatty',t:'Avec ce choix, ton batch aurait du poisson gras '+fat+' fois en '+N+' jours. Le repère : 1 fois par semaine suffit, en variant les espèces.'});
  Object.keys(cnt).forEach(id=>{ const dd=days.filter(d=>pid(p,d,'din')===id); if(p.coverage!=='midi'&&dd.length>=4&&K.PROT[id].t.indexOf('fish')<0) out.push({k:'var-'+id,t:'Avec ce choix, ton batch aurait '+sn(id).toLowerCase()+' '+dd.length+' soirs sur '+N+dl(id,dd.map(d=>({d,m:'din'})))+(W0?'':'.')+' Varier les protéines du soir aide à couvrir tous les micronutriments et évite la lassitude.'}); });
  /* petits-déjeuners (v2.00) : trop de sel, trop de muffins, ou des œufs deux fois dans la journée */
  if(p.breakfast!=='none'&&p.breakfast!=='own'){
    const fd=(q,f)=>days.filter(d=>K.pdForm(q,d)===f), say=f=>{ const a=fd(p,f); if(!base) return ' ('+a.map(dn).join(', ')+').'; const o=a.filter(d=>K.pdForm(base,d)===f), b=a.filter(d=>K.pdForm(base,d)!==f); return ' : '+[o.length?lst(o.map(dn))+' (déjà prévu'+(o.length>1?'s':'')+')':'',b.length?lst(b.map(dn))+' (ce changement)':''].filter(Boolean).join(', ')+'.'; };
    const nD=fd(p,'D').length, nC=fd(p,'C').length;
    if(nD>=4) out.push({k:'pd-D',t:'Avec ce choix, ton batch aurait le petit-déjeuner salé nordique '+nD+' matins sur '+N+say('D')+' C\'est la formule la plus salée (cottage, pain de seigle) : 3 matins au plus. Le repère de l\'OMS : moins de 5 g de sel par jour.'});
    if(nC>=5) out.push({k:'pd-C',t:'Avec ce choix, ton batch aurait des muffins d\'œufs '+nC+' matins sur '+N+say('C')+' C\'est la formule la plus riche en œufs, sans lin ni fruits rouges : 4 matins au plus, pour garder tes oméga-3 végétaux et de la variété.'});
    const eg=days.filter(d=>{ let pl=null; try{ pl=K.basePlan(p,d); }catch(e){} return pl&&pl.pd&&pl.pd.items&&pl.pd.items.some(x=>x.food==='egg')&&(pid(p,d,'dej')==='egg'||pid(p,d,'din')==='egg'); });
    eg.forEach(d=>out.push({k:'pd-egg-'+d,t:'Avec ce choix, ton batch aurait des œufs deux fois '+K.DOW_FR[d]+' : au petit-déjeuner et au '+(pid(p,d,'din')==='egg'?'dîner':'déjeuner')+'. Une fois par jour suffit : change de formule le matin, ou de protéine à l\'autre repas.'})); }
  return out;
}
function swapGuide(p){ const g0=weekGuide(Object.assign({},p,{rot:null})); return weekGuide(p).filter(w=>!g0.some(x=>x.k===w.k)); }
/* protéines d'un jour telles que la mosaïque les affiche */
function plateProt(p,d){ let pl=null; try{ pl=K.basePlan(p,d); }catch(e){} const f=m=>{ const ml=pl&&pl[m], it=ml&&ml.type==='ks'&&ml.items&&ml.items.find(i=>i.role==='prot'); return it?it.food:null; }; return {dej:p.coverage==='soir'?null:f('dej'),din:p.coverage==='midi'?null:f('din')}; }
const batchDays=(p,w)=>S.batch?K.batch(p,bOpt(w||'next')).days:[1,2,3,4,5,6,0], dayList=a=>{ const n=a.map(d=>K.DOW_FR[d]); return n.length>1?n.slice(0,-1).join(', ')+' et '+n[n.length-1]:n[0]||''; };
/* protéine déjà prévue à d'autres midis : on dit lesquels, et s'ils tombent hors du batch affiché */
function lunchTaken(W,id,orig){ const a=[1,2,3,4,5,6,0].filter(d=>W[d].lunchProt===id&&W[d].lunchOrig!==orig); if(!a.length) return ''; const b=batchDays(nextProf()), inB=a.filter(d=>b.indexOf(d)>=0); return inB.length?'déjà au déjeuner '+dayList(inB):'déjà prévu '+dayList(a)+', hors de ce batch'; }
/* v2.00 : ce que l'échange donne vraiment, lu sur les assiettes du batch APRÈS le changement (et non sur le batch actuel) */
function swapEffects(p,q,kind,orig,id){
  const days=batchDays(q), W=K.week(p), low=x=>sn(x).toLowerCase(), out={clash:'',side:'',split:''}, A={}, B={}; days.forEach(d=>{ A[d]=plateProt(p,d); B[d]=plateProt(q,d); });
  const same=days.filter(d=>B[d].dej&&B[d].dej===B[d].din); if(same.length) out.clash='même protéine midi et soir '+dayList(same);
  if(kind==='L'||kind==='D'){ const g={}; days.forEach(d=>['dej','din'].forEach(m=>{ const a=A[d][m], b=B[d][m]; if(!a||!b||a===b) return;
      const target=m===(kind==='L'?'dej':'din')&&(kind==='L'?W[d].lunchOrig:W[d].dinOrig)===orig; if(target) return; const k=m+'|'+b; (g[k]=g[k]||[]).push(d); }));
    out.side=Object.keys(g).map(k=>{ const [m,b]=k.split('|'); return low(b)+' au '+(m==='dej'?'déjeuner':'dîner')+' '+dayList(g[k]); }).join(', ');
    if(kind==='L'&&id==='tuna'){ const t={}; days.forEach(d=>{ if(W[d].lunchOrig===orig&&B[d].dej) (t[B[d].dej]=t[B[d].dej]||[]).push(d); }); if(Object.keys(t).length>1) out.split=Object.keys(t).map(x=>low(x)+' '+dayList(t[x])).join(' ; '); } }
  return out;
}
function cfgOptions(p,key){
  const [kind,orig]=key.split('.'), rot=p.rot||{}, W=K.week(p);
  const set=(over)=>Object.assign({},p,over);
  if(kind==='L'||kind==='D'){
    const slot=kind==='L'?'lunch':'dinner', cur=(rot[kind]||{})[orig]||orig, t=K.PROT[orig].t;
    let ids=K.allowed(p,slot);
    if(kind==='D'){ const same=x=>(t.indexOf('fatty')>=0&&K.PROT[x].t.indexOf('fatty')>=0)||(t.indexOf('fish')>=0&&t.indexOf('fatty')<0&&K.PROT[x].t.indexOf('fish')>=0&&K.PROT[x].t.indexOf('fatty')<0); ids=ids.filter(same).concat(ids.filter(x=>!same(x))); }
    ids=[orig].concat(ids.filter(x=>x!==orig));
    return {title:sn(cur), scope:(kind==='L'?'Protéine du midi':'Protéine du soir'), cur, list:ids.map(id=>{ const R=JSON.parse(JSON.stringify(rot)); R[kind]=R[kind]||{}; if(id===orig) delete R[kind][orig]; else R[kind][orig]=id; return {id,name:sn(id),note:K.PROT_NOTE[id]||'',rec:id===orig,off:kind==='L'&&id!==orig&&id!==cur?lunchTaken(W,id,orig):'',p:set({rot:R})}; })};
  }
  if(kind==='V'){ const cur=(rot.V||{})[orig]||orig; return {title:sn(cur),scope:'Légume du soir',cur,list:[orig].concat(K.VEGS.filter(x=>x!==orig)).map(id=>{ const R=JSON.parse(JSON.stringify(rot)); R.V=R.V||{}; if(id===orig) delete R.V[orig]; else R.V[orig]=id; return {id,name:sn(id),note:VEG_NOTE[id],rec:id===orig,p:set({rot:R})}; })}; }
  if(kind==='SL'){ const cur=p.starchL||'quinoa'; return {title:sn(cur),scope:'Féculent du midi, toute la semaine',cur,list:K.STARCH_L.filter(s=>K.starchOK(s,p)).map((id,i)=>({id,name:sn(id),note:STARCH_NOTE_L[id],rec:i===0,off:p.coverage==='both'&&id===K.mainStarch(p,'din')?'déjà ton féculent du soir':'',p:set({starchL:id})}))}; }
  if(kind==='SD'){ const cur=K.mainStarch(p,'din'); return {title:sn(cur),scope:'Féculent du soir, toute la semaine',cur,list:K.STARCH_D.map((id,i)=>({id,name:sn(id),note:STARCH_NOTE_D[id],rec:i===0,off:p.coverage==='both'&&id===(p.starchL||'quinoa')?'déjà ton féculent du midi':'',p:set({starchD:id})}))}; }
  return null;
}
function cfgSheet(p){
  if(!_cfg) return '';
  if(_cfg.slice(0,3)==='PD.') return pdSheet(p,+_cfg.slice(3));
  const O=cfgOptions(p,_cfg); if(!O) return '';
  const k0=cfgKpi(p), days=S.batch?K.batch(p,bOpt('next')).days:[];
  const W=K.week(p), [kind,orig]=_cfg.split('.');
  const where=days.filter(d=>{ const s=W[d]; return kind==='L'?s.lunchOrig===orig:kind==='D'?(!s.free&&s.dinOrig===orig):kind==='V'?(!s.free&&s.vegOrig===orig):true; });
  const firstD=where[0], meal=(kind==='L'||kind==='SL')?'dej':'din';
  const scope=kind==='SL'||kind==='SD'?O.scope:O.scope+' · '+where.length+' repas de ton batch ('+where.map(d=>K.DOW[d].toLowerCase()).join(', ')+')';
  const G0=weekGuide(p);
  const rows=O.list.map(o=>{
    let q=''; try{ const m=K.basePlan(o.p,firstD)[meal]; const it=m&&m.items&&m.items.find(i=>i.food===o.id); if(it) q=cfgQ(it)+' par repas'; }catch(e){}
    const kd=o.id===O.cur?'':cfgDelta(k0,cfgKpi(o.p));
    const fx=(kind==='L'||kind==='D')&&!o.off?swapEffects(p,o.p,kind,orig,o.id):{clash:'',side:'',split:''};
    if(fx.split) o.note='Aucune cuisson. 3 midis par semaine au plus, c\'est un poisson prédateur (mercure). Dans ton batch : '+fx.split+'.';
    const nw=o.id===O.cur?[]:weekGuide(o.p,p).filter(w=>!G0.some(x=>x.k===w.k));
    const blk=!o.off&&nw.length;
    const warn=o.off||fx.clash;
    return '<button class="opt sw'+(o.id===O.cur?' on':'')+(o.off?' dis':'')+'" '+(o.off?'disabled':blk?'data-a="cfgblock|'+_cfg+'|'+o.id+'"':'data-a="cfgpick|'+_cfg+'|'+o.id+'"')+'>'+(o.rec?'<span class="tag">Conseillé</span>':'')+'<b>'+esc(o.name)+(q?' <em>'+q+'</em>':'')+'</b><span>'+esc(o.note||'')+'</span>'+(warn||kd?'<span class="swd">'+(warn?'<i class="w">'+warn+'</i>':'')+(kd&&!o.off&&!blk?kd:'')+'</span>':'')+(fx.side&&!blk?'<span class="swx">Change aussi : '+fx.side+'.</span>':'')+'</button>';
  }).join('');
  return '<div class="sheet-bg" data-a="cfgclose"></div><div class="sheet" role="dialog" aria-label="Remplacer '+esc(O.title)+'"><div class="sheet-h"><div><div class="over">'+esc(scope)+'</div><h2 style="margin:4px 0 0">Remplacer : '+esc(O.title)+'</h2></div><button class="sheet-x" data-a="cfgclose" aria-label="Fermer">'+IC('<path d="M6 6l12 12M18 6L6 18"/>')+'</button></div>'+
    '<p class="sm muted" style="margin:0 0 4px">Classés du plus au moins adapté à une énergie stable. Les quantités se recalculent pour garder la même énergie et tes protéines.</p>'+pvNote()+rows+'</div>';
}
function cfgCard(){
  const p=nextProf(), prev=_cfgPrev&&_cfgPrev!==p.system?shownNext():null, q=prev||p;
  const B=K.batch(q,bOpt('next')), days=B.days, W=K.week(q), W0=prev?K.week(p):null;
  const k=cfgKpi(q), k0=prev?cfgKpi(p):(_cfgUndo?_cfgUndo.k:null);
  let nChg=0; if(prev) days.forEach(d=>{ const a=W[d], b=W0[d]; ['lunchProt','lunchStarch','dinProt','dinStarch','veg','free'].forEach(f=>{ if(a[f]!==b[f]&&!(f==='veg'&&a.free)) nChg++; }); if(p.breakfast!=='none'&&p.breakfast!=='own'&&K.pdForm(q,d)!==K.pdForm(p,d)) nChg++; });
  const sys='<div class="sysw">'+Object.keys(K.SYSTEMS).map(x=>{ const s=K.SYSTEMS[x]; return '<button data-a="cfgsys|'+x+'" class="'+(q.system===x?'on':'')+(p.system===x?' cur':'')+'"><b>'+s.n+'</b><span>'+(p.system===x?(S.next&&S.next.system===x?'prochain batch':'ton système'):s.tag.replace('Conseillé · ',''))+'</span></button>'; }).join('')+'</div>';
  const ns=nextStart(), cook=cookDay(ns,batchSpan().next.same), dOf=i=>new Date(ns.getFullYear(),ns.getMonth(),ns.getDate()+i);
  const rotDiff=ks=>!!(S.next&&S.next.rot)&&ks.some(k=>JSON.stringify((S.next.rot||{})[k]||{})!==JSON.stringify((S.profile.rot||{})[k]||{}));
  const nCh=S.next?[S.next.system,rotDiff(['L','D','V'])||S.next.starchL||S.next.starchD,rotDiff(['P'])].filter(Boolean).length||1:0;
  const when='<div class="cfgwhen"><div><b>Pour ton prochain batch</b>, à cuisiner '+K.DOW_FR[cook.getDay()]+' '+dShort(cook).replace(/\.$/,'')+'. Ta semaine en cours ne bouge pas : on décide une fois par batch, pas chaque jour.'+(nCh?'<br><span>Changement'+(nCh>1?'s':'')+' prévu'+(nCh>1?'s':'')+' : '+[S.next.system?'système '+K.SYSTEMS[S.next.system].n:'',rotDiff(['L','D','V'])||S.next.starchL||S.next.starchD?'aliments':'',rotDiff(['P'])?'petit-déjeuner':''].filter(Boolean).join(', ')+'.</span>':'')+'</div>'+(nCh?'<button class="btn sm" data-a="cfgreset">Tout annuler</button>':'')+'</div>'+moveCard();
  /* frigo ou congélo : dit sur les aliments de la boîte, jamais sur le jour entier (le petit-déjeuner, la protéine et les crudités n'en font pas partie) */
  const stOf=(d,k)=>{ const x=B.boxes.find(x=>x.dow===d&&x.meal===k); return x?(x.wait?'wait':x.store):(B.same===2&&d===days[0]&&k==='dej'?'none':''); };
  const cells=days.map((d,i)=>{ const pl=K.basePlan(q,d), s=W[d], o=W0?W0[d]:null; return '<div class="pday"><div class="pdh"><b>'+K.DOW_FR[d][0].toUpperCase()+K.DOW_FR[d].slice(1,3)+'. '+dOf(i).getDate()+'</b>'+(B.same&&i===0?'<span>jour de cuisine</span>':'')+'</div>'+cfgBk(q,pl.pd,d,prev?K.pdForm(p,d):null,i)+(p.coverage!=='soir'?cfgMeal(q,s,'dej',pl.dej,o,stOf(d,'dej')):'')+(p.coverage!=='midi'?cfgMeal(q,s,'din',pl.din,o,stOf(d,'din')):'')+'</div>'; }).join('');
  const kpi='<div class="cfgk"><div><b>'+k.box+'</b><span>boîtes</span></div><div><b>≈ '+gap(k.min)+'</b><span>de cuisine</span></div><div><b>≈ '+k.eur+' €</b><span>de courses</span></div></div>';
  const bar=prev?'<div class="cfgbar"><div><b>Aperçu : '+K.SYSTEMS[_cfgPrev].n+'</b><span>'+nChg+' changement'+(nChg>1?'s':'')+' dans ton batch · '+cfgDelta(k0,k)+'</span></div><div class="row"><button class="btn sm" data-a="cfgsys|'+p.system+'">Garder '+K.SYSTEMS[p.system].n+'</button><button class="btn sm pri" data-a="cfgadopt">Adopter</button></div></div>'
    :(_cfgUndo?'<div class="cfgbar soft"><div><b>'+esc(_cfgUndo.msg)+'</b><span>'+cfgDelta(_cfgUndo.k,k)+'. Courses et boîtes du prochain batch à jour.</span></div><button class="btn sm" data-a="cfgundo">Annuler</button></div>':'');
  return '<div class="card cfg" id="sec-cfg"><div class="over">Composer</div><h2 style="margin-top:4px">Ton prochain batch en un coup d\'œil</h2>'+when+sys+cfgCompare(p,q)+(q.breakfast!=='none'&&q.breakfast!=='own'?(fs=>'<p class="sm" style="margin:0 0 12px"><b>Petit-déjeuner de ce batch :</b> '+(fs.length>1?(a=>a.slice(0,-1).join(', ')+' et '+a[a.length-1])(fs.map(f=>esc(K.PD_FORMS[f].n)))+(days.every(d=>K.pdForm(q,d)===K.pdBase(q,d))?', en alternance jour après jour':'')+'. Touche une ligne Matin pour voir le détail ou l\'échanger.':esc(K.PD_FORMS[fs[0]].n)+' · '+esc(pdDesc(fs[0],q).toLowerCase())+'. Touche une ligne Matin pour voir le détail ou l\'échanger.')+'</p>')([...new Set(days.map(d=>K.pdForm(q,d)))]):'')+kpi+cfgVariety(q,W,days)+
    '<div class="legend"><span><i style="background:'+CAT_C.prot+'"></i>Protéine</span><span><i style="background:'+CAT_C.legume+'"></i>Légumineuse</span><span><i style="background:'+CAT_C.starch+'"></i>Féculent</span><span><i style="background:'+CAT_C.veg+'"></i>Légumes</span></div>'+
    bar+(G=>G.length?'<div class="banner stop cfgguide"><span></span><div><b>À corriger avant ton prochain batch</b>'+G.map(w=>'<br>'+esc(w.t.replace('Avec ce choix, ton batch aurait','Ton batch a'))).join('')+'<br><button class="btn sm pri" style="margin-top:10px" data-a="cfgfix">Corriger pour moi</button></div></div>':'')(swapGuide(q))+'<div class="pgrid n'+days.length+(p.coverage!=='both'?' one':'')+(prev?' prev':'')+'">'+cells+'</div>'+
    '<p class="sm muted" style="margin:12px 0 0">'+(prev?'Les éléments entourés changent avec ce système. Rien n\'est modifié tant que tu n\'as pas adopté, et seulement à partir du prochain batch.':'Touche un aliment ou un petit-déjeuner pour l\'échanger : le meilleur choix est en tête, et tout se recalcule (quantités, boîtes, courses du prochain batch).')+' Poids cuits, protéines en poids cru.</p></div>'+cfgSheet(q)+cfgBlockPop();
}
let _cfgBlock=null;
function cfgBlockPop(){
  if(!_cfgBlock) return '';
  return '<div class="sheet-bg pop-bg" data-a="cfgblockx"></div><div class="pop" role="alertdialog" aria-modal="true" aria-label="Combinaison non retenue"><div class="over">Combinaison non retenue</div><h2 style="margin:6px 0 10px">'+esc(_cfgBlock.name)+' : pas cette fois</h2>'+
    _cfgBlock.w.map(w=>'<p class="sm" style="margin:0 0 8px">'+esc(w.t)+'</p>').join('')+
    '<p class="sm muted" style="margin:0 0 14px">Keystone ne propose que des semaines qui tiennent les repères de santé. Choisis une autre option : elles sont classées, la meilleure en tête.</p><button class="btn pri" style="width:100%" data-a="cfgblockx">Compris</button></div>';
}
/* un batch déjà composé avant la v1.93 peut dépasser un repère : on retire les échanges fautifs, un par un */
function cfgFix(){
  const p=nextProf(); if(!p.rot) return; let R=JSON.parse(JSON.stringify(p.rot));
  const n=r=>swapGuide(Object.assign({},p,{rot:r})).length;
  for(let guard=0; n(R)>0&&guard<20; guard++){
    let best=null; ['D','L','V','P'].forEach(k=>Object.keys(R[k]||{}).forEach(f=>{ const T=JSON.parse(JSON.stringify(R)); delete T[k][f]; const v=n(T); if(!best||v<best.v) best={T,v}; }));
    if(!best) break; R=best.T; }
  setNext('rot',R);
}
function cfgPick(key,id){
  const p0=nextProf(), pv=_cfgPrev&&_cfgPrev!==p0.system?_cfgPrev:null, p=pv?shownNext():p0, pd=key.slice(0,3)==='PD.', dw=+key.slice(3);
  const O=pd?pdOptions(p,dw,_pdAll):cfgOptions(p,key), o=O&&O.list.find(x=>x.id===id); if(!o||o.off) return;
  if(id===O.cur){ _cfg=null; return; }
  const g0=weekGuide(p), nw=weekGuide(o.p,p).filter(w=>!g0.some(x=>x.k===w.k)); if(nw.length){ _cfgBlock={name:pd?pdLab(p,o):sn(id),w:nw}; return; }
  const msg=pd?(_pdAll?'Petits-déjeuners : ':'Petit-déjeuner de '+K.DOW_FR[dw]+' : ')+pdLab(p,o)+(_pdAll?'':', au lieu de '+K.PD_FORMS[O.cur].n):'Nouveau choix : '+sn(id).toLowerCase()+', au lieu de '+sn(O.cur).toLowerCase();
  _cfgUndo={k:cfgKpi(p0),next:S.next?JSON.parse(JSON.stringify(S.next)):null,from:S.nextFrom,msg:(pv?'Système '+K.SYSTEMS[pv].n+' adopté. ':'')+msg};
  if(pv){ setNext('system',pv); _cfgPrev=null; }
  ['rot','starchL','starchD'].forEach(f=>{ if(o.p[f]!==undefined&&JSON.stringify(o.p[f])!==JSON.stringify(p[f])) setNext(f,o.p[f]); });
  _cfg=null;
}
/* ============================================================
   FRIGO EN 3D (v1.83) : les boîtes du batch, en verre, avec leurs couches d'aliments. CSS 3D pur, aucune bibliothèque
============================================================ */
let _fbox=null, _fry=-24;
const FTEX={lentils:'f-len',quinoa:'f-qui',bulgur:'f-bul',wwpasta:'f-pas',brownrice:'f-ric',basmati:'f-bas',sweetpotato:'f-spt',potato:'f-pot',zucchini:'f-zuc',broccoli:'f-bro',greenbeans:'f-gbn'};
/* un pavé : 6 faces, centré sur son origine */
function cub(w,h,d,cls,x,y,z,extra,front){
  const f=(c,W,H,t,inner)=>'<i class="fc '+c+'" style="width:'+W+'px;height:'+H+'px;margin:'+(-H/2)+'px 0 0 '+(-W/2)+'px;transform:'+t+'">'+(inner||'')+'</i>';
  return '<b class="cub '+cls+'" style="transform:translate3d('+x+'px,'+y+'px,'+z+'px)"'+(extra||'')+'>'+
    f('ft',w,h,'translateZ('+d/2+'px)',front)+f('bk',w,h,'rotateY(180deg) translateZ('+d/2+'px)')+
    f('lf',d,h,'rotateY(-90deg) translateZ('+w/2+'px)')+f('rt',d,h,'rotateY(90deg) translateZ('+w/2+'px)')+
    f('tp',w,d,'rotateX(90deg) translateZ('+h/2+'px)')+f('bt',w,d,'rotateX(-90deg) translateZ('+h/2+'px)')+'</b>';
}
const BW=66, BH=32, BD=46;
function box3d(b,x,y,z,today,nw){
  /* couches : volume cuit de chaque aliment, la plus lourde au fond */
  const c=b.content||[{food:b.food,cooked:b.cooked}], tot=c.reduce((s,i)=>s+(i.cooked||0),0)||1, fill=Math.min(BH-6,8+tot/22);
  let layers='', yb=BH/2-1;
  c.slice().sort((a,b2)=>(F[b2.food].b==='sec'?1:0)-(F[a.food].b==='sec'?1:0)).forEach(i=>{ const h=Math.max(3,fill*(i.cooked||0)/tot); layers+=cub(BW-6,h,BD-6,'food '+(FTEX[i.food]||'f-gen'),0,yb-h/2,0); yb-=h; });
  const lab=b.boostLabel||((b.meal==='dej'?'Midi':'Soir')+' · '+K.DOW[b.dow].charAt(0)+K.DOW[b.dow].slice(1).toLowerCase());
  return '<b class="bx3'+(_fbox===b.label?' on':'')+(today?' today':'')+(nw?' nw':'')+'" data-a="fbox|'+b.label+'" style="transform:translate3d('+x+'px,'+y+'px,'+z+'px)">'+layers+
    cub(BW,BH,BD,'glass',0,0,0,'','<span class="lbl">'+esc(lab)+'</span>')+cub(BW+2,5,BD+2,'lid',0,-BH/2-2.5,0)+'</b>';
}
let _fview='next';   /* v1.98 : frigo et placard montrent d'abord le prochain batch, celui que le configurateur compose */
function fTog(view){ return '<div class="seg fseg"><button data-a="fview|now" class="'+(view==='now'?'on':'')+'">Cette semaine</button><button data-a="fview|next" class="'+(view==='next'?'on':'')+'">Prochain batch</button></div>'; }
function prevTxt(view){ const p=nextProf(); return view==='next'&&_cfgPrev&&_cfgPrev!==p.system&&K.SYSTEMS[_cfgPrev]?'<b>Aperçu du système '+K.SYSTEMS[_cfgPrev].n+'</b>, pas encore adopté. ':''; }
function shownNext(){ const p=nextProf(); if(!_cfgPrev||_cfgPrev===p.system||!K.SYSTEMS[_cfgPrev]) return p; const o=Object.assign({},p,{system:_cfgPrev}); if(S.batch) o.pdF=K.pdRot(o,batchSpan().next.wk); return o; }
/* le frais du batch, à sa vraie place : porte, bac à légumes, étagère du bas, congélateur ; l'épicerie et les fruits restent au placard */
const FRESH_SPOT=id=>{ const r=F[id].r; if(id==='egg'||id==='skyr'||id==='soyyog'||id==='cottage') return 'door'; if(id==='greens'||id==='cucumber'||id==='carrot') return 'crisp'; if(r==='surgele') return 'frz'; if(r==='viande'||(r==='frais'&&K.PROT[id])) return 'shelf'; return null; };
/* étiquettes courtes : elles doivent tenir sur l'emballage ; le nom complet est dans la légende et la fiche */
const FR_LAB={cod:'Colin',beef:'Bœuf',pork:'Porc',mveg:'Épinards',greenbeans:'Haricots',berries:'Myrtilles',sardine:'Sardines',mackerel:'Maquereau'};
const frLab=id=>FR_LAB[id]||sn(id).split(' ')[0];
/* légende sous une vue 3D : tous les noms, lisibles quel que soit l'angle ; toucher une étiquette ouvre la fiche */
const legend3=(it,nw)=>it.length?'<div class="leg3">'+it.map(x=>'<button data-a="fbox|'+x.label+'" class="'+(_fbox===x.label?'on':'')+(nw&&nw(x)?' nw':'')+'">'+esc(sn(x.id))+'</button>').join('')+'</div>':'';
const PK_COL={chicken:'#efc3b0',turkey:'#ebcab6',salmon:'#f09a76',beef:'#a8443b',pork:'#e8ae9f',shrimp:'#f3a985',cod:'#f4efe6',tofu:'#f4eedb',tempeh:'#cfa970',seitan:'#bf9162',berries:'#3f4270',greenbeans:'#4f8c3d',mackerel:'#8d9aa3',sardine:'#9aa6ad',tuna:'#c9b8a6'};
function freshOf(B){ const o=[]; B.shop.forEach(s=>s.items.forEach(i=>{ const sp=FRESH_SPOT(i.id); if(sp) o.push({label:'F:'+i.id,id:i.id,qty:i.qty,spot:sp}); })); return o; }
function fridgeScene(p,B,mark,td){
  const fr=B.boxes.filter(b=>b.store==='frigo'), fresh=freshOf(B);
  const fz=B.boxes.filter(b=>b.store==='congélo').concat(B.boost.map(b=>Object.assign({},b,{boostLabel:'Boost',content:[{food:b.food,cooked:b.cooked}]}))).concat(fresh.filter(x=>x.spot==='frz'));
  const W=300, H=420, D=170, X=[-111,-37,37,111];
  const nw=x=>mark&&mark.indexOf(x.label+'|'+(x.content?x.content.map(c=>c.food).join('+'):x.qty))<0;
  const pl=(cls,w,h,t,inner)=>'<i class="pl '+cls+'" style="width:'+w+'px;height:'+h+'px;margin:'+(-h/2)+'px 0 0 '+(-w/2)+'px;transform:'+t+'">'+(inner||'')+'</i>';
  const item=(x,html,pos)=>'<b class="bx3 it3'+(_fbox===x.label?' on':'')+(nw(x)?' nw':'')+'" data-a="fbox|'+x.label+'" style="transform:translate3d('+pos+')">'+html+'</b>';
  const lab=t=>'<span class="lbl">'+esc(t)+'</span>';
  /* un aliment frais, en volume simple : barquette, bloc, sachet, pot, boîte d'œufs, légumes */
  const shape=x=>{ const c=PK_COL[x.id]||'#d8cbb8', st=' style="--c:'+c+'"';
    if(x.id==='egg') return cub(46,14,30,'egg',0,0,0,'',lab('Œufs '+x.qty.replace(' œufs','')));
    if(x.id==='cottage') return cub(30,20,30,'pot',0,0,0,'',lab('Cottage'));
    if(x.id==='skyr'||x.id==='soyyog') return cub(42,28,26,'pot',0,0,0,'',lab(x.id==='skyr'?'Skyr':'Soja'));
    if(x.spot==='frz') return '<b class="cub"'+st+'>'+cub(56,12,40,'bag',0,0,0,'',lab(frLab(x.id)))+'</b>';
    if(x.id==='greens') return cub(58,22,40,'leaf',0,0,0,'',lab('Salade'));
    if(x.id==='cucumber') return cub(64,12,12,'cuc',0,0,0,'',lab('Concombre'));
    if(x.id==='carrot') return cub(60,9,22,'car',0,0,0,'',lab('Carottes'));
    if(K.PROT[x.id]&&F[x.id].r==='frais') return '<b class="cub"'+st+'>'+cub(42,16,32,'pk',0,0,0,'',lab(frLab(x.id)))+'</b>';
    return '<b class="cub"'+st+'>'+cub(46,7,38,'tray',0,0,0,'',lab(frLab(x.id)))+cub(38,6,30,'pk',0,-6,0)+'</b>'; };
  let s=pl('wall',W,H,'translateZ('+(-D/2)+'px)');
  [-1,1].forEach(sd=>{ s+=pl('side',D,H,'translateX('+(sd*W/2)+'px) rotateY('+(sd*90)+'deg)'); });
  s+=pl('ceil',W,D,'translateY('+(-H/2)+'px) rotateX(-90deg)','<em class="lamp"></em>');
  const top=frzOf(p)==='small'&&fz.length>0;
  /* surfaces : 2 étagères pour les boîtes, la dernière pour le frais (protéines à gauche, bac à légumes à droite) */
  const SH=top?[0,84]:[-128,-48], SF=top?209:92;
  SH.forEach(y=>{ s+=pl('shelf',W,D,'translateY('+y+'px) rotateX(90deg)'); }); if(!top) s+=pl('shelf',W,D,'translateY('+SF+'px) rotateX(90deg)');
  s+=pl('shelf solid',W,D,'translateY('+(H/2)+'px) rotateX(90deg)');
  fr.forEach((b,i)=>{ const sh=Math.floor(i/4)%2, row=Math.floor(i/8), col=i%4; if(row>1) return; s+=box3d(b,X[col],SH[sh]-BH/2-1,row?-34:38,b.dow===td,nw(b)); });
  const onSkyr=fresh.some(x=>x.id==='skyr'), sf=fresh.filter(x=>x.spot==='shelf').concat(fresh.filter(x=>x.spot==='door'&&!(x.id==='cottage'&&onSkyr))), cr=fresh.filter(x=>x.spot==='crisp');
  /* rayon du frais en gradins : chaque rangée est surélevée, son étiquette passe au-dessus de celle de devant */
  const UP=17, rows=Math.ceil(Math.min(sf.length,9)/3); for(let r=1;r<rows;r++) s+=cub(152,UP*r-1,42,'riser',-72,SF-(UP*r)/2,48-r*44);
  sf.forEach((x,i)=>{ if(i>=9) return; const col=i%3, row=Math.floor(i/3), SR=SF-row*UP; s+=item(x,shape(x),(-122+col*50)+'px,'+(SR-(x.id==='egg'?8:x.id==='skyr'||x.id==='soyyog'?15:x.id==='cottage'?11:K.PROT[x.id]&&F[x.id].r==='frais'?9:8))+'px,'+(48-row*44)+'px');
    /* le cottage se pose sur les pots de skyr */
    if(x.id==='skyr'){ const ct=fresh.find(y=>y.id==='cottage'); if(ct) s+=item(ct,shape(ct),(-122+col*50)+'px,'+(SR-39)+'px,'+(48-row*44)+'px'); } });
  if(cr.length){ s+='<b class="drawer" style="transform:translate3d(72px,'+(SF-17)+'px,10px)">'+cub(140,32,130,'crisp',0,0,0,'')+'</b>';
    cr.forEach(x=>{ const z={greens:-14,carrot:46,cucumber:46}[x.id]||0; s+=item(x,shape(x),(x.id==='greens'?72:x.id==='carrot'?108:38)+'px,'+(SF-(x.id==='greens'?22:x.id==='cucumber'?8:7))+'px,'+z+'px'); }); }
  const slot=(x,i,yb,dz)=>{ const lv=Math.floor(i/8)%2, r=i%8, row=Math.floor(r/4), col=r%4; if(i>=16) return '';
    const y=yb-lv*(BH+6)-(x.content&&row?BH+18:0); /* 2e rang de boîtes : surélevé, son étiquette passe au-dessus des sachets */ return x.content?box3d(x,X[col]*0.97,y-BH/2,dz+(row?-30:32),false,nw(x)):item(x,shape(x),(X[col]*0.97)+'px,'+(y-7)+'px,'+(dz+(row?-30:32))+'px'); };
  const nbx=fz.filter(x=>x.content).length; fz.forEach((x,i)=>{ x._i=x.content?i:Math.max(nbx,8)+(i-nbx); });   // sachets surgelés posés sur les boîtes, bien visibles
  if(top){ s+='<b class="drawer" style="transform:translate3d(0,-149px,6px)">'+cub(W-10,118,D-14,'drw cmp',0,0,0,'','<span class="dl">Congélateur</span>')+'</b>'; fz.forEach(x=>{ s+=slot(x,x._i,-93,0); }); }
  else if(fz.length){ const dz=40; s+='<b class="drawer" style="transform:translate3d(0,'+(H/2-42)+'px,'+dz+'px)">'+cub(W-14,84,D-20,'drw',0,0,0,'','<span class="dl">Congélateur</span>')+'</b>'; fz.forEach(x=>{ s+=slot(x,x._i,H/2-6,dz); }); }
  return {s,fr,fz,fresh,top};
}
function fridgeCard(){
  const p0=S.profile, p1=shownNext(), view=_fview==='next'?'next':'now', p=view==='next'?p1:p0, td=new Date().getDay();
  const B=K.batch(p,bOpt(view)), B0=K.batch(p0,bOpt(view));
  const keys=b=>b.boxes.concat(b.boost.map(x=>Object.assign({},x,{content:[{food:x.food}]}))).map(x=>x.label+'|'+x.content.map(c=>c.food).join('+')).concat(freshOf(b).map(x=>x.label+'|'+x.qty));
  const mark=view==='next'?keys(B0):null, sc=fridgeScene(p,B,mark,view==='now'?td:-1);
  const nNew=mark?keys(B).filter(k=>mark.indexOf(k)<0).length:0;
  const all=B.boxes.concat(B.boost).concat(sc.fresh), sel=all.find(b=>b.label===_fbox);
  let det='<p class="sm muted" style="margin:10px 0 0;text-align:center">Fais glisser pour tourner. Touche une boîte ou un aliment pour voir ce qu\'il contient.</p>';
  const x0='<button class="sheet-x" data-a="fbox|" aria-label="Fermer">'+IC('<path d="M6 6l12 12M18 6L6 18"/>')+'</button>';
  if(sel&&sel.spot){ const where={door:'Au frigo, sur l\'étagère du frais.',crisp:'Dans le bac à légumes. Les crudités se coupent à la minute, au moment du midi.',frz:'Au congélateur.',shelf:'Sur l\'étagère du bas, la plus froide.'}[sel.spot], kp=K.PROT[sel.id]&&['frigo','congélateur'].indexOf(K.PROT[sel.id].keep)<0?' '+K.PROT[sel.id].keep.charAt(0).toUpperCase()+K.PROT[sel.id].keep.slice(1)+'.':'';
    det='<div class="fdet"><div><div class="over">'+(mark&&mark.indexOf(sel.label+'|'+sel.qty)<0?'Nouveau dans ton prochain batch · ':'')+'À acheter pour le batch</div><b>'+esc(fname(sel.id))+' · '+sel.qty+'</b>'+infoHTML(sel.id,p)+'<span>'+where+kp+'</span></div>'+x0+'</div>'; }
  else if(sel){ const c=sel.content||[{food:sel.food,g:sel.g,cooked:sel.cooked}], fz1=sel.store!=='frigo'||!sel.content, dn=sel.dow!=null?K.DOW_FR[sel.dow]:'';
    det='<div class="fdet"><div><div class="over">'+(sel.content?(sel.meal==='dej'?'Boîte du midi':'Boîte du soir')+' · '+dn:'Boîte BOOST')+'</div><b>'+c.map(i=>sn(i.food)+' '+partG(i.food,i.g,i.cooked)).join(' · ')+'</b><span>'+(fz1?'Au congélateur'+(sc.top?', le compartiment du haut':'')+'. Sors-la la veille au soir et mets-la au frigo, jamais à température ambiante.':'Au frigo, sur l\'étagère '+(sc.top?['du milieu','du bas']:['du haut','du milieu'])[Math.floor(sc.fr.indexOf(sel)/4)%2]+'. À manger '+(sel.dow===td&&view==='now'?'aujourd\'hui':dn)+'.')+' Poids cuits.</span></div>'+x0+'</div>'; }
  const tog=fTog(view);
  const note=view==='next'?'<p class="sm" style="margin:8px 0 0">'+prevTxt(view)+(B.boxes.some(b=>b.store==='jour')?'Les boîtes du premier jour se mangent le jour de la cuisine : elles ne prennent pas de place ici. ':'')+(nNew?'<b>'+nNew+' nouveauté'+(nNew>1?'s':'')+'</b>, entourée'+(nNew>1?'s':'')+' en bordeaux, par rapport à cette semaine.':'Aucun changement prévu : ton prochain batch sera identique. Change un aliment dans le configurateur, juste au-dessus, pour le voir ici.')+'</p>':'';
  return '<div class="card cfg fcard" id="sec-fridge">'+SIG()+'<div class="over">Ton frigo</div><h2 style="margin-top:4px">'+sc.fr.length+' boîte'+(sc.fr.length>1?'s':'')+' au frigo, '+(sc.fz.length-sc.fresh.filter(x=>x.spot==='frz').length)+' au congélateur, et tout le frais</h2>'+tog+note+
    '<div class="fr3" id="fr3" aria-label="Vue 3D du frigo, du congélateur et des produits frais"><div class="frw" id="frw" style="--ry:'+_fry+'deg">'+sc.s+'</div></div>'+legend3(sc.fresh,x=>mark&&mark.indexOf(x.label+'|'+x.qty)<0)+det+'</div>';
}
/* ============================================================
   PLACARD EN 3D (v1.88) : l'épicerie du batch, en bocaux, paquets et flacons ; fruits en corbeille, tubercules en cagette
============================================================ */
const PANTRY_SKIP={zucchini:1,broccoli:1,greenbeans:1,greens:1,cucumber:1,carrot:1};
const PL_COL={oats:'#e8dcc2',bread:'#9a6a3a',breadgf:'#b08758',whey:'#2a2b30',pea:'#5f7a4a',pmilk:'#f2efe8',almonds:'#b58457',pumpkin:'#5b7a3c',flax:'#8a5a32',tahini:'#d8bf94',olives:'#7f8a3a',chickpeas:'#e2c48c',mackerel:'#7f8d96',sardine:'#8b97a0',tuna:'#c9b8a6'};
function pantryOf(B){ const o=[]; B.shop.forEach(s=>s.items.forEach(i=>{ const f=F[i.id]; if(!f||PANTRY_SKIP[i.id]) return; if(f.r==='epicerie') o.push({label:'P:'+i.id,id:i.id,qty:i.qty,spot:f.b==='sec'||i.id==='chickpeas'?'jar':'shelf'}); else if(f.r==='fruits') o.push({label:'P:'+i.id,id:i.id,qty:i.qty,spot:(i.id==='sweetpotato'||i.id==='potato')?'crate':'basket'}); })); return o; }
/* les épices dont ce batch a besoin, avec les repas où elles servent */
const SP_INF={'paprika fumé':['Paprika fumé','#a8392a'],'ail en poudre':['Ail','#e3d8bd'],'curry doux':['Curry','#d9a21e'],curcuma:['Curcuma','#df8f1a'],'herbes de Provence':['Herbes','#6b7a3a'],cumin:['Cumin','#8a5a32'],'coriandre moulue':['Coriandre','#b08a52'],'paprika doux':['Paprika doux','#c8502e'],thym:['Thym','#73805a'],'za\'atar':['Za\'atar','#7f8442'],sumac:['Sumac','#7a2433'],origan:['Origan','#66784a']};
function spicesOf(p,B){ const W=K.week(p), o={};
  const add=(d,m,x)=>x.buy.forEach(b=>{ const I=SP_INF[b]||[b,'#8a5a32'], e=o[b]=o[b]||{label:'S:'+b,n:b.charAt(0).toUpperCase()+b.slice(1),s:I[0],c:I[1],use:[]}; let u=e.use.find(y=>y.mix===x.mix); if(!u) e.use.push(u={mix:x.mix,w:[]}); u.w.push(K.DOW_FR[d]+' '+m); });
  B.days.forEach(d=>{ const s=W[d]; if(p.coverage!=='soir'&&s.lunchProt) add(d,'midi',spiceOf(d)); if(p.coverage!=='midi'&&!s.free&&dinRub(s.dinProt)) add(d,'soir',spiceDin(d)); });
  return Object.keys(o).map(k=>o[k]); }
function pantryCard(){
  const p0=S.profile, p1=shownNext(), view=_fview==='next'?'next':'now', p=view==='next'?p1:p0;
  const B=K.batch(p,bOpt(view)), B0=K.batch(p0,bOpt(view)), it=pantryOf(B), mk=b=>pantryOf(b).map(x=>x.label+'|'+x.qty), mark=view==='next'?mk(B0):null;
  const nw=x=>mark&&mark.indexOf(x.label+'|'+x.qty)<0, nNew=mark?it.filter(nw).length:0;
  const W=320, H=336, D=130;
  const pl=(cls,w,h,t)=>'<i class="pl '+cls+'" style="width:'+w+'px;height:'+h+'px;margin:'+(-h/2)+'px 0 0 '+(-w/2)+'px;transform:'+t+'"></i>';
  const lab=t=>'<span class="lbl">'+esc(t)+'</span>';
  const put=(x,html,px,py,pz)=>'<b class="bx3 it3'+(_fbox===x.label?' on':'')+(nw(x)?' nw':'')+'" data-a="fbox|'+x.label+'" style="transform:translate3d('+px+'px,'+py+'px,'+pz+'px)">'+html+'</b>';
  const shape=x=>{ const c=PL_COL[x.id]||'#d9c7a4', st=' style="--c:'+c+'"', nm=({potato:'P. de terre',sweetpotato:'Patate douce',walnuts:'Noix',oats:'Avoine'})[x.id]||sn(x.id).split(' ')[0];
    if(x.spot==='jar') return cub(34,40,34,'food '+(FTEX[x.id]||'f-gen'),0,4,0)+cub(38,50,38,'glass jar',0,0,0,'',lab(nm))+cub(40,6,40,'jlid',0,-28,0);
    if(x.id==='oil') return cub(16,64,16,'btl',0,0,0,'',lab('Huile'));
    if(x.id==='pmilk') return '<b class="cub"'+st+'>'+cub(22,46,14,'brk',0,0,0,'',lab('Lait'))+'</b>';
    if(x.id==='whey'||x.id==='pea') return '<b class="cub"'+st+'>'+cub(34,40,34,'tub',0,0,0,'',lab(x.id==='whey'?'Whey':'Pois'))+'</b>';
    if(x.id==='rye') return '<b class="cub"'+st+'>'+cub(54,22,30,'brd',0,0,0,'',lab('Seigle'))+'</b>';
    if(x.id==='bread'||x.id==='breadgf') return '<b class="cub"'+st+'>'+cub(58,24,30,'brd',0,0,0,'',lab(x.id==='bread'?'Levain':'Sans gluten'))+'</b>';
    if(x.spot==='crate') return cub(76,22,52,'crate',0,0,0,'',lab(nm))+cub(66,10,42,'food '+(x.id==='potato'?'f-pot':'f-spt'),0,-14,0);
    if(x.spot==='basket') return '<b class="cub"'+st+'>'+cub(30,14,30,'frt f-'+x.id,0,0,0)+'</b><i class="ftag" style="transform:translate3d(0,17px,33px)">'+lab(nm)+'</i>';
    return '<b class="cub"'+st+'>'+cub(30,40,20,'pkt',0,0,0,'',lab(nm))+'</b>'; };
  let s=pl('wood wall',W,H,'translateZ('+(-D/2)+'px)');
  [-1,1].forEach(sd=>{ s+=pl('wood side',D,H,'translateX('+(sd*W/2)+'px) rotateY('+(sd*90)+'deg)'); });
  const SY=[-90,82,H/2], SE=-12;   // quatre niveaux : bocaux, épices (SE), paquets, cagettes et pain
  SY.concat(SE).forEach(y=>{ s+=pl('wood shelf',W,D,'translateY('+y+'px) rotateX(90deg)'); }); s+=pl('wood shelf',W,D,'translateY('+(-H/2)+'px) rotateX(90deg)');
  const jars=it.filter(x=>x.spot==='jar'), isBr=x=>x.id==='bread'||x.id==='breadgf'||x.id==='rye', mid0=it.filter(x=>x.spot==='shelf'&&!isBr(x)), mid=mid0.slice(0,7), low=it.filter(x=>x.spot==='crate').concat(it.filter(isBr)).concat(mid0.slice(7)), bas=it.filter(x=>x.spot==='basket');
  jars.forEach((x,i)=>{ s+=put(x,shape(x),-120+i*48,SY[0]-25,20); });
  /* épices du batch : un rayon à elles, sur deux gradins, chacune avec son nom et sa fiche */
  const sp=spicesOf(p,B); if(sp.length>6) s+=cub(300,29,30,'riser',0,SE-15,-14);
  sp.forEach((x,i)=>{ const bk=i>=6, n=bk?sp.length-6:Math.min(6,sp.length), c=bk?i-6:i; s+='<b class="bx3 it3'+(_fbox===x.label?' on':'')+'" data-a="fbox|'+esc(x.label)+'" style="transform:translate3d('+(-122+c*49)+'px,'+(SE-14-(bk?30:0))+'px,'+(bk?-14:34)+'px)"><b class="cub" style="--c:'+x.c+'">'+cub(30,26,22,'spj',0,0,0,'',lab(x.s))+'</b></b>'; });
  mid.forEach((x,i)=>{ const h=x.id==='oil'?64:x.id==='pmilk'?46:40; s+=put(x,shape(x),-122+i*42,SY[1]-h/2-1,18); });
  /* rayon du bas : cagettes, pains empilés, puis ce qui ne tient pas au rayon du milieu (7 places) */
  let lx=-150, br=0; low.forEach(x=>{ const w=x.spot==='crate'?76:isBr(x)?58:34; if(isBr(x)&&br++){ s+=put(x,shape(x),lx-7-29,SY[2]-36,14); return; } s+=put(x,shape(x),lx+w/2,SY[2]-(x.spot==='crate'?11:isBr(x)?12:21),14); lx+=w+7; });
  /* corbeille de fruits posée sur le placard */
  if(bas.length){ s+='<b class="cub" style="transform:translate3d(0,'+(-H/2-9)+'px,10px)">'+cub(130,18,64,'bskt',0,0,0)+'</b>'; bas.forEach((x,i)=>{ s+=put(x,shape(x),-40+i*40,-H/2-25,10); }); }
  const sel=it.find(x=>x.label===_fbox), ssel=sp.find(x=>x.label===_fbox);
  const WHERE={jar:'Dans un bocal fermé, au placard. Le reste du paquet se garde pour le batch suivant.',crate:'Dans une cagette, au frais et à l\'abri de la lumière. Jamais au frigo : la patate douce y durcit.',basket:'Dans la corbeille, à température ambiante.',shelf:'Au placard.'};
  const det=sel?'<div class="fdet"><div><div class="over">'+(nw(sel)?'Nouveau dans ton prochain batch · ':'')+'À avoir pour le batch</div><b>'+esc(fname(sel.id))+' · '+sel.qty+'</b>'+infoHTML(sel.id,p)+'<span>'+(sel.id==='potato'?'Dans une cagette, au frais et à l\'abri de la lumière.':WHERE[sel.spot])+(PACK_TIP[sel.id]&&sel.spot!=='jar'?' '+PACK_TIP[sel.id]:'')+'</span></div><button class="sheet-x" data-a="fbox|" aria-label="Fermer">'+IC('<path d="M6 6l12 12M18 6L6 18"/>')+'</button></div>'
    :ssel?'<div class="fdet"><div><div class="over">Épice · un flacon dure plusieurs batchs</div><b>'+esc(ssel.n)+'</b>'+infoHTML(ssel.label,p)+'<div class="over" style="margin-top:12px">Dans ce batch</div>'+ssel.use.map(u=>'<span style="display:block;margin-top:4px">'+(w=>w.charAt(0).toUpperCase()+w.slice(1))(u.w.join(', '))+' : '+esc(u.mix)+'.</span>').join('')+'</div><button class="sheet-x" data-a="fbox|" aria-label="Fermer">'+IC('<path d="M6 6l12 12M18 6L6 18"/>')+'</button></div>'
    :'<p class="sm muted" style="margin:10px 0 0;text-align:center">Fais glisser pour tourner. Touche un aliment ou une épice pour voir à quoi il sert.</p>';
  const note=view==='next'?'<p class="sm" style="margin:8px 0 0">'+prevTxt(view)+(nNew?'<b>'+nNew+' nouveauté'+(nNew>1?'s':'')+'</b>, entourée'+(nNew>1?'s':'')+' en bordeaux, par rapport à cette semaine.':'Aucun changement au placard par rapport à cette semaine.')+'</p>':'';
  return '<div class="card cfg fcard" id="sec-pantry">'+SIG()+'<div class="over">Ton placard</div><h2 style="margin-top:4px">L\'épicerie du batch, rangée</h2>'+fTog(view)+note+
    '<div class="fr3 pan3" id="pan3"><div class="frw" style="--ry:'+_fry+'deg">'+s+'</div></div>'+legend3(it,nw)+(sp.length?'<div class="over" style="margin:14px 0 0">Épices de ce batch</div><div class="leg3">'+sp.map(x=>'<button data-a="fbox|'+esc(x.label)+'" class="'+(_fbox===x.label?'on':'')+'">'+esc(x.n)+'</button>').join('')+'</div>':'')+det+'</div>';
}
/* ============================================================
   PRÉPARATION EN 3D (v1.88) : le plan de travail du jour de batch, les bons appareils, et la frise de cuisson minute par minute
============================================================ */
let _pstep=null;
const CMIN={lentils:[8,25,2],quinoa:[6,12,5],brownrice:[8,22,0],basmati:[5,11,5],wwpasta:[8,10,0],bulgur:[5,11,3],sweetpotato:[5,16,0],potato:[5,20,0],zucchini:[0,7,0],broccoli:[0,6,0],greenbeans:[0,9,0]};   // mise à température, cuisson, repos (min), d'après les modes de cuisson de l'app
/* Appareils du commerce et fournées (v1.89) : tout doit tenir sans improviser.
   Cuit-vapeur électrique 3 paniers, 9 L (Russell Hobbs 19270-56, Cecotec Vapovita 3000, Aigostar 9 L : ≈ 3 L par panier).
   Un panier se remplit aux deux tiers au plus, pour que la vapeur passe : capacité exprimée en poids à peser (estimation du fil, à confirmer au premier batch). */
const STEAM_CAP={sweetpotato:1200,potato:1200,zucchini:900,broccoli:450,greenbeans:700};
const STEAM_MIN={sweetpotato:16,potato:20,zucchini:7,broccoli:6,greenbeans:9};   // un panier seul, minuteur lancé quand la vapeur sort
const STEAM_UP=3;   // un panier qui n'est pas seul (étage du dessus) : 3 min de plus
const STEAM_CUT={sweetpotato:'épluchée, en cubes de 2 cm',potato:'épluchées, en cubes de 2 à 3 cm',zucchini:'en demi-rondelles de 1 cm',broccoli:'en fleurettes',greenbeans:'surgelés, sans décongeler'};
/* casseroles vendues partout (diamètre, contenance utile) */
const POTS=[[1.5,'Casserole de 16 cm (≈ 1,5 L)'],[2.2,'Casserole de 18 cm (≈ 2 L)'],[3,'Casserole de 20 cm (≈ 3 L)'],[4.8,'Faitout de 24 cm (≈ 5 L)'],[7.5,'Faitout de 28 cm (≈ 7,5 L)']];
/* volume à prévoir dans la casserole (L) : eau + grain, plus la marge pour que ça ne déborde pas à l'ébullition */
function potNeed(id,g){
  const k={lentils:[3.1,1.25,1.35],quinoa:[2.35,1.35,1.3],basmati:[1.5,1.2,1.3],bulgur:[2,1.35,1.3],brownrice:[6,1.2,1.2],wwpasta:[10,1.6,1.2]}[id]||[3,1.3,1.3];
  const cooked=g*(F[id].y||3)*1.15/1000;
  return Math.max((g*k[0]+g*k[1])/1000*k[2], cooked*1.3);
}
function potFor(need){ return POTS.find(x=>x[0]>=need)||POTS[POTS.length-1]; }
const g10=x=>Math.round(x/10)*10;
function steamPlan(B){
  /* chaque aliment en paniers égaux ; une fournée = jusqu'à 2 paniers d'un même aliment en bas, plus 1 panier d'un aliment plus rapide posé en haut au bon moment */
  const items=B.cook.filter(c=>F[c.food].b==='cru'&&STEAM_CAP[c.food]).map(c=>{ const g=g10(c.raw), n=Math.ceil(g/STEAM_CAP[c.food]); return {id:c.food,g,n,per:g10(g/n),left:n}; });
  items.sort((a,b)=>STEAM_MIN[b.id]-STEAM_MIN[a.id]);
  const F_=[];
  while(items.some(x=>x.left)){
    const m=items.find(x=>x.left), k=Math.min(2,m.left); m.left-=k;
    const D=STEAM_MIN[m.id]+(k>1?STEAM_UP:0), fo={main:m.id,k,per:m.per,D,ev:[]};
    const t=items.find(x=>x.left&&x!==m&&STEAM_MIN[x.id]+STEAM_UP<=D);
    if(t){ const tk=Math.min(3-k,t.left); t.left-=tk; fo.top=t.id; fo.tk=tk; fo.tper=t.per; fo.add=D-(STEAM_MIN[t.id]+STEAM_UP); }
    F_.push(fo);
  }
  return {items,f:F_};
}
const steamTxt=(fo,i,n)=>{
  const b=(id,k,per)=>k+' panier'+(k>1?'s':'')+' de '+sn(id).toLowerCase()+' ('+nf(per)+' g'+(k>1?' chacun':'')+')';
  const ev=['<b>0 min</b>, quand la vapeur sort : '+b(fo.main,fo.k,fo.per)+(fo.top&&fo.add===0?', et par-dessus '+b(fo.top,fo.tk,fo.tper):'')+'. Couvercle.'];
  if(fo.top&&fo.add>0) ev.push('<b>'+fo.add+' min</b> : pose par-dessus '+b(fo.top,fo.tk,fo.tper)+', couvercle aussitôt.');
  ev.push('<b>'+fo.D+' min</b> : coupe, sors tous les paniers, étale sur un plat pour stopper la cuisson.');
  return '<b>Fournée '+(i+1)+(n>1?' sur '+n:'')+'.</b> '+ev.join(' ')+(i<n-1?' Puis complète le réservoir jusqu\'au repère et charge la fournée '+(i+2)+' : minuteur lancé de la même façon, quand la vapeur sort.':'');
};
/* muffins d'œufs du petit-déjeuner C : cuits au four pendant la séance de batch */
function muffinInfo(B){
  const p=shownNext(); if(p.breakfast==='none'||p.breakfast==='own'||!B.days.some(d=>K.pdForm(p,d)==='C')) return null;
  let eggs=0, veg=0; B.days.forEach(d=>{ if(K.pdForm(p,d)!=='C') return; const pd=K.basePlan(p,d).pd; if(!pd||!pd.items) return; pd.items.forEach(i=>{ if(i.food==='egg') eggs+=i.g; if(i.food==='mveg') veg+=i.g; }); });
  const n=Math.round(eggs/55); if(!n) return null;
  /* 1 œuf par empreinte ; 2 moules de 12 au plus, sur deux grilles en chaleur tournante ; au-delà de 24, une 2e fournée */
  return {n,veg:g10(veg),cups:n,moulds:Math.min(2,Math.ceil(n/12)),fo:Math.ceil(n/24)};
}
function prepPlan(B){
  const ids=B.cook.map(c=>c.food).sort((a,b)=>COOK_ORDER.indexOf(a)-COOK_ORDER.indexOf(b));
  const dry=ids.filter(id=>F[id].b==='sec'), stm=ids.filter(id=>F[id].b==='cru');
  const rows=[], burners=[0,0], need=[0,0];
  dry.forEach((id,i)=>{ const k=burners[0]<=burners[1]?0:1, st=burners[k]+(i===1&&k===1?3:0), t=CMIN[id]||[5,15,0], en=st+t[0]+t[1]+t[2], c=B.cook.find(x=>x.food===id); need[k]=Math.max(need[k],potNeed(id,c.raw)); rows.push({id,dev:'pot'+k,lane:'Plaque '+(k+1),st,en,cook:st+t[0]}); burners[k]=en; });
  const SP=steamPlan(B); let sv=0;
  SP.f.forEach((fo,i)=>{ const st=sv, pre=i===0?3:2, en=st+pre+fo.D; rows.push({id:'f'+(i+1),fo,i,dev:'steam',lane:'Vapeur',st,en,cook:st+pre}); sv=en; });
  const MU=muffinInfo(B); if(MU){ let t=0; for(let k=0;k<MU.fo;k++){ const d=k?22:32; rows.push({id:'muffins'+(k?k+1:''),mu:MU,k,dev:'oven',lane:'Four',st:t,en:t+d}); t+=d; } }
  const end=Math.max(10,...rows.map(r=>r.en));
  rows.push({id:'portion',dev:'scale',lane:'Plan de travail',st:end,en:end+12});
  return {rows,end:end+12,dry,stm,SP,MU,pots:need.map(n=>n?potFor(n):null)};
}
const muffinTxt=(M,k)=>{ const n1=Math.min(24,M.n), n2=M.n-n1;
  if(k) return '<b>Muffins, fournée 2.</b> Les '+n2+' derniers, dans un moule, four déjà chaud : 20 min à 180 °C, minuteur lancé à l\'enfournement.';
  return '<b>Muffins d\'œufs du petit-déjeuner.</b> Four à 180 °C, chaleur tournante (10 min pour chauffer). Bats '+M.n+' œufs avec '+nf(M.veg)+' g d\'épinards et poivron surgelés, poivre et herbes, sans sel. Verse dans '+n1+' empreintes, 1 œuf par empreinte'+(M.moulds>1?', '+M.moulds+' moules de 12 sur deux grilles':'')+'. '+(M.moulds>1?'22':'20')+' min, minuteur lancé à l\'enfournement : le centre ne tremble plus.'+(n2?' Il reste '+n2+' muffins pour une 2e fournée.':'')+' Tiédis, puis répartis par jour : 3 jours au frigo, le reste au congélateur.'; };
function prepCard(){
  const p=shownNext(), B=K.batch(p,bOpt('next')); if(!B.cook.length) return '';
  const P=prepPlan(B), sel=_pstep, devOn=d=>P.rows.some(r=>r.id===sel&&r.dev===d)?' on':'';
  const W=340, D=150, Y=60;
  const pl=(cls,w,h,t,inner)=>'<i class="pl '+cls+'" style="width:'+w+'px;height:'+h+'px;margin:'+(-h/2)+'px 0 0 '+(-w/2)+'px;transform:'+t+'">'+(inner||'')+'</i>';
  const dev=(d,html,x,y,z,id)=>'<b class="bx3 dv'+devOn(d)+'"'+(id?' data-a="pstep|'+id+'"':'')+' style="transform:translate3d('+x+'px,'+y+'px,'+z+'px)">'+html+'</b>';
  let s=pl('wtop',W,D,'translateY('+Y+'px) rotateX(90deg)')+pl('wfront',W,40,'translateY('+(Y+20)+'px) translateZ('+(D/2)+'px)')+pl('splash',W,150,'translateY('+(Y-75)+'px) translateZ('+(-D/2)+'px)');
  /* plaque à deux feux, casseroles avec leur contenu */
  s+=pl('hob',150,92,'translate3d(-82px,'+(Y-1)+'px,6px) rotateX(90deg)','<em class="ring" style="left:12px"></em><em class="ring" style="right:12px"></em>');
  ['pot0','pot1'].map(d=>P.rows.find(r=>r.dev===d&&r.id===sel)||P.rows.find(r=>r.dev===d)).filter(Boolean).forEach(r=>{ const k=+r.dev.slice(3), x=-117+k*70, lid=r.id!=='lentils'&&r.id!=='wwpasta'&&r.id!=='brownrice';
    s+=dev(r.dev,cub(50,26,50,'food '+(FTEX[r.id]||'f-gen'),0,-14,0)+cub(58,40,58,'pot3',0,-20,0,'','<span class="lbl">'+esc(sn(r.id))+'</span>')+(lid?cub(62,3,62,'plid',0,-41,0):'')+cub(34,4,6,'hdl',-44,-30,0),x,Y,6,r.id); });
  if(P.dry.indexOf('lentils')>=0||P.dry.indexOf('quinoa')>=0) s+=dev('sieve',cub(34,14,34,'sieve',0,0,0)+cub(30,3,5,'hdl',-30,-6,0),-30,Y-8,58);
  /* cuit-vapeur : deux étages */
  if(P.SP.f.length){ const r0=P.rows.find(r=>r.dev==='steam'&&r.id===sel)||P.rows.find(r=>r.dev==='steam'), fo=r0.fo, lv=[];
    for(let i=0;i<fo.k;i++) lv.push(fo.main); for(let i=0;i<(fo.tk||0);i++) lv.push(fo.top);
    let h=cub(76,18,76,'stbase',0,-9,0); lv.forEach((id,i)=>{ h+=cub(70,22,70,'stm',0,-29-i*23,0,'',i===0?'<span class="lbl">'+esc(r0.id==='f1'&&P.SP.f.length===1?'Vapeur':'Fournée '+(r0.i+1))+'</span>':'')+cub(66,12,66,'food '+(FTEX[id]||'f-gen'),0,-36-i*23,0); });
    s+=dev('steam',h+cub(74,4,74,'plid',0,-42-lv.length*23,0),58,Y,-4,r0.id); }
  /* balance et boîtes ouvertes, prêtes à remplir */
  s+=dev('scale',cub(54,7,54,'scl',0,-4,0,'','<span class="lcd">'+(sel==='portion'?'250 g':'0 g')+'</span>'),132,Y,36,'portion');
  const nb=Math.min(6,B.boxes.length); for(let i=0;i<nb;i++) s+='<b class="cub" style="transform:translate3d('+(-140+i*40)+'px,'+(Y-12)+'px,-52px)">'+cub(34,22,26,'glass open',0,0,0)+'</b>';
  /* frise de cuisson */
  const T=P.end, pc=m=>(m/T*100).toFixed(2)+'%', lanes=[...new Set(P.rows.map(r=>r.lane))];
  const nm=id=>id==='portion'?'Portionner, étiqueter':/^muffins/.test(id)?'Muffins d\'œufs'+(P.MU.fo>1?' '+(id.slice(7)||'1'):''):(/^f\d/.test(id)?(P.SP.f.length>1?id.slice(1)+' · ':'')+(f=>sn(f.main)+(f.k>1?' ×'+f.k:'')+(f.top?' + '+sn(f.top).toLowerCase()+(f.tk>1?' ×'+f.tk:''):''))(P.rows.find(r=>r.id===id).fo):sn(id));
  const gantt='<div class="gantt">'+lanes.map(l=>'<div class="gl"><span>'+l+'</span><div class="gt">'+P.rows.filter(r=>r.lane===l).map(r=>'<button class="gb'+(sel===r.id?' on':'')+(r.id==='portion'?' end':'')+'" data-a="pstep|'+r.id+'" style="left:'+pc(r.st)+';width:'+pc(r.en-r.st)+'"><b>'+esc(nm(r.id))+'</b><i>'+(r.en-r.st)+' min</i></button>').join('')+'</div></div>').join('')+
    '<div class="gl gx"><span></span><div class="gt">'+[0,15,30,45,60,75,90].filter(m=>m<=T).map(m=>'<em style="left:'+pc(m)+'">'+m+'</em>').join('')+'</div></div></div>';
  const r=P.rows.find(x=>x.id===sel), c=B.cook.find(x=>x.food===sel);
  const det=r?'<div class="fdet pdet"><div><div class="over">'+r.lane+' · de la minute '+r.st+' à '+r.en+'</div><span class="sm" style="color:var(--ink)">'+(sel==='portion'?'<b>Portionne.</b> Pèse chaque total cuit, puis partage.'+shareShort(B)+'<br>Laisse tiédir, ferme, et mets au froid dans les 2 h. Étiquette chaque boîte.':(r.mu?muffinTxt(r.mu,r.k):r.fo?(r.i===0?'Avant d\'allumer, coupe tout : '+P.SP.items.map(x=>sn(x.id).toLowerCase()+' '+STEAM_CUT[x.id]).join(', ')+'. ':'')+steamTxt(r.fo,r.i,P.SP.f.length)+steamShare(B,P.SP,r.i):(COOK[sel]?'<b>'+esc(P.pots[+r.dev.slice(3)][1])+'.</b> '+COOK[sel](Math.round(c.raw/10)*10)+shareTxt(B,sel):'')))+'</span></div><button class="sheet-x" data-a="pstep|" aria-label="Fermer">'+IC('<path d="M6 6l12 12M18 6L6 18"/>')+'</button></div>'
    :'<p class="sm muted" style="margin:10px 0 0;text-align:center">Touche une barre de la frise ou un appareil : il s\'allume et tu vois quoi faire.</p>';
  return '<div class="card cfg fcard" id="sec-prep"><div class="over">Ta séance de batch</div><h2 style="margin-top:4px">≈ '+gap(Math.round(P.end/5)*5)+' de cuisson, '+(P.dry.length?P.dry.length+' casserole'+(P.dry.length>1?'s':''):'')+(P.dry.length&&P.stm.length?' et ':'')+(P.stm.length?'le cuit-vapeur'+(P.SP.f.length>1?' en '+P.SP.f.length+' fournées':''):'')+(P.MU?', et le four':'')+'</h2>'+
    '<div class="fr3 prep3"><div class="frw" style="--ry:'+_fry+'deg">'+s+'</div></div>'+gantt+det+weighCard(B)+
    '<p class="sm muted" style="margin:10px 0 0">Appareils dimensionnés pour ce batch : '+P.pots.filter(Boolean).map(x=>x[1].replace(/ \(.*/,'').toLowerCase()).join(' et ')+(P.SP.f.length?', cuit-vapeur 3 paniers de 9 L':'')+'. Tout tient, temps fixés pour chaque fournée. Eau mise à chauffer comprise. Les protéines ne se cuisent pas au batch : à la minute, le jour même.</p></div>';
}
/* rotation au doigt ou à la souris, bornée pour rester lisible */
(function(){ let x0=null, r0=0, moved=false;
  document.addEventListener('pointerdown',e=>{ const sc=e.target.closest&&e.target.closest('.fr3'); if(!sc) return; x0=e.clientX; r0=_fry; moved=false; },{passive:true});
  document.addEventListener('pointermove',e=>{ if(x0==null) return; const dx=e.clientX-x0; if(Math.abs(dx)>4) moved=true; _fry=Math.max(-60,Math.min(60,r0+dx*0.35)); document.querySelectorAll('.frw').forEach(w=>w.style.setProperty('--ry',_fry+'deg')); },{passive:true});
  document.addEventListener('pointerup',()=>{ x0=null; },{passive:true});
  document.addEventListener('click',e=>{ if(moved&&e.target.closest&&e.target.closest('.fr3')){ e.stopPropagation(); e.preventDefault(); moved=false; } },true);
})();
function renderBatch(){
  const p=nextProf(), o=S.batch, bo=bOpt('next'), B=K.batch(p,bo), ns=nextStart(), cookD=cookDay(ns,bo.same);
  let h=cfgCard()+fridgeCard()+pantryCard()+prepCard()+'<div class="card"><h2>Ton batch</h2>'+
    '<div class="field"><label>Jours couverts</label>'+seg('batch.days',[[3,'3'],[4,'4'],[5,'5'],[6,'6'],[7,'7']],o.days,'setn')+(B.n<o.days?'<div class="banner warn" style="margin-top:10px"><span></span><div><b>Le batch à cuisiner '+dLong(cookD)+' ne couvre que '+B.n+' jours.</b> Les courses et les quantités sont calculées pour '+B.n+'.<br><button class="btn sm" style="margin-top:10px" data-a="setn|batch.days|'+o.days+'">Le passer à '+o.days+' jours</button></div></div>':'<span class="hint">'+spanTxt(ns,B.n)[0].toUpperCase()+spanTxt(ns,B.n).slice(1)+'. Courses et quantités suivent.</span>')+(frzOf(p)!=='full'?freezerMsg(p,B,bo):'')+'</div>'+sameField(p)+
    '<div class="grid2"><div class="field"><label>Jour de cuisine</label><button class="btn block" data-a="mvopen|top">'+dLong(cookD)+'</button></div>'+
    '<div class="field"><label>Séances de sport prévues</label><div class="stepper"><button data-a="step|batch.sessions|-1">−</button><b>'+o.sessions+'</b><button data-a="step|batch.sessions|1">+</button></div></div></div>'+
    (o.sessions>0&&!p.sport?'<div class="banner warn"><span></span><div>Aucun sport principal dans ton profil : je ne peux pas calculer les boîtes BOOST. <a href="#" data-a="edit|activity">Ajouter mon sport</a>.</div></div>':'')+
    '<div class="grid3"><div class="kpi"><b>'+B.boxes.length+(B.boost.length?' + '+B.boost.length:'')+'</b><span>boîtes'+(B.boost.length?' + BOOST':'')+'</span></div><div class="kpi"><b>≈ '+gap(Math.round(B.minutes/5)*5)+'</b><span>de cuisine</span></div><div class="kpi"><b>≈ '+B.cost+' €</b><span>'+B.perDay.toLocaleString('fr-FR')+' € par jour</span></div></div>'+
    '<p class="sm muted" style="margin-bottom:0">Couvre '+spanTxt(ns,B.n)+', '+(B.same?'cuisine le premier jour':'cuisine la veille')+'. Quantités hors booster'+(B.boost.length?', plus '+B.boost.length+' boîte'+(B.boost.length>1?'s':'')+' BOOST pour tes séances':'')+'. Coût : ordre de grandeur en grande surface'+(p.breakfast==='ks'?', petit-déj et snack compris':', snack compris')+', protéines comprises, hors citrons, herbes et épices.</p></div>';
  const G=gearList(B), need=G.filter(g=>!S.gear[g.id]&&!g.conf), gcost=need.reduce((s,g)=>s+g.eur,0);
  h+='<details class="card tight" id="sec-gear" style="scroll-margin-top:72px" '+(S.start.gear?'':'open')+'><summary><span>Ton équipement</span><span class="sm muted" style="font-weight:400;margin-left:auto;margin-right:8px">'+(need.length?'≈ '+Math.round(gcost)+' € à prévoir':'complet')+'</span></summary>'+
    '<p class="sm muted">Coche ce que tu as déjà. Calculé pour '+B.n+' jours et tes portions.</p>'+
    (function(){ const row=g=>'<label class="check'+(S.gear[g.id]?' on':'')+'"><input type="checkbox" data-a="gear|'+g.id+'" '+(S.gear[g.id]?'checked':'')+'><span>'+(g.n>1?g.n+' × ':'')+esc(g.name)+'<br><small>'+g.why+'</small></span><b>≈ '+Math.round(g.eur)+' €</b></label>';
      return '<div class="over" style="margin:12px 0 4px">Indispensable</div>'+G.filter(g=>!g.conf).map(row).join('')+'<div class="over" style="margin:16px 0 4px">Confort</div>'+G.filter(g=>g.conf).map(row).join('')+
      '<p class="sm muted" style="margin-top:10px">Tu en as sans doute déjà une bonne partie : coche-la, le budget se recalcule. La liste suppose un réfrigérateur, un congélateur, une plaque de cuisson et un micro-ondes.</p>'; })()+
    '<div class="sm" style="margin-top:12px"><p><b>Quelles boîtes choisir.</b> En verre borosilicate, rectangulaires, couvercle à clips avec joint : elles passent du congélateur au micro-ondes (sans le couvercle), ne gardent ni odeur ni couleur, et s\'empilent. Vérifie la mention « congélation et micro-ondes » sur l\'emballage.</p><p><b>À éviter.</b> Le plastique souple (il se tache et se déforme), les boîtes rondes (place perdue au frigo), les couvercles sans joint (ça fuit dans un sac).</p><p class="muted">La contenance est calculée d\'après la place réelle de chaque aliment : lentilles et céréales se tassent, les légumes en morceaux en prennent bien plus. Une boîte presque pleine se conserve mieux qu\'une boîte à moitié vide. Les lots de 5 à 10 boîtes reviennent moins cher qu\'à l\'unité. Prix : ordre de grandeur.</p></div></details>';
  /* courses */
  const TS=tasteShop(p,B), SL=shopOf(p,B,TS), all=[].concat.apply([],SL.map(s=>s.items)), done=all.filter(i=>o.checked[i.id]).length;
  h+='<details class="card tight" id="sec-shop" style="scroll-margin-top:72px" open><summary><span>Courses</span><span class="sm muted" style="font-weight:400;margin-left:auto;margin-right:8px">pour '+B.n+' jours · '+done+' / '+all.length+'</span></summary>'+
    (()=>{ const m=URG_STOCK(S.profile).filter(x=>!(S.urg||{})[x[0]]); return m.length&&(S.urg||S.urgOpen)?'<h3 style="margin:14px 0 4px">Placard d\'urgence</h3>'+m.map(x=>'<label class="check"><input type="checkbox" data-a="urg|'+x[0]+'"><span>'+x[1]+'</span><b>'+x[2]+'</b></label>').join(''):''; })()+SL.map(s=>'<h3 style="margin:14px 0 4px">'+s.aisle+'</h3>'+s.items.map(i=>'<label class="check'+(o.checked[i.id]?' on':'')+'"><input type="checkbox" data-a="shop|'+i.id+'" '+(o.checked[i.id]?'checked':'')+'><span>'+(i.note?esc(i.name)+' <small>('+i.note+')</small>':esc(fname(i.id))+(portionTxt(B,i.id,i.basis)||packTxt(i)||(i.basis?' <small>('+i.basis+')</small>':'')))+(o.checked[i.id]&&o.more&&o.more[i.id]?' <small class="more">Coché pour '+o.more[i.id].q+' : à compléter</small>':'')+'</span><b>'+i.qty+'</b></label>').join('')).join('')+
    (TS.spices.length?'<h3 style="margin:14px 0 4px">Épices</h3><p class="sm muted" style="margin:0 0 4px">Un flacon dure plusieurs batchs. Coche celles que tu as déjà : la coche reste d\'un batch à l\'autre.</p>'+TS.spices.map(x=>'<label class="check'+((S.spice||{})[x]?' on':'')+'"><input type="checkbox" data-a="spice|'+esc(x)+'" '+((S.spice||{})[x]?'checked':'')+'><span>'+esc(x)+'</span><b>1 flacon</b></label>').join(''):'')+
    '<p class="sm muted">Épices pures, sans sel ni sucre ajoutés. Sel iodé. Pain au levain : complet, vérifie l\'étiquette.</p><button class="btn sm" data-a="shopreset">Tout décocher</button></details>';
  /* à cuire */
  if(B.cook.length){
    h+='<details class="card tight" open><summary>À cuire : cru et cuit</summary><table style="margin-top:8px"><tr><th>Aliment</th><th class="n">À peser</th><th class="n">≈ Cuit</th><th class="n">Boîtes</th></tr>'+
      B.cook.map(c=>'<tr><td>'+esc(F[c.food].n)+'</td><td class="n"><b>'+nf(Math.round(c.raw/10)*10)+' g</b> '+(c.basis||'')+'</td><td class="n">'+(partG(c.food,1,'').indexOf('cru')>0?'varie':nf(c.cooked)+' g')+'</td><td class="n" style="white-space:normal">'+c.n+(c.bn?' + '+c.bn+' BOOST':'')+'</td></tr>').join('')+'</table>'+
      '<p class="sm muted" style="margin-bottom:0"><b>Divise, ne vise pas.</b> Lentilles et féculents secs gonflent, légumes vapeur perdent de l\'eau : le poids cuit varie d\'une cuisson à l\'autre. La dose est fixée avant cuisson : pèse le total cuit et partage-le entre les boîtes, sans chercher un poids cuit fixe.</p></details>';
    const steps=[];
    const ids=B.cook.map(c=>c.food).sort((a,b)=>COOK_ORDER.indexOf(a)-COOK_ORDER.indexOf(b));
    const dry=B.cook.some(c=>c.basis==='sec'), steam=B.cook.some(c=>c.basis==='cru');
    steps.push('Sors les boîtes ('+(B.boxes.length+B.boost.length)+'), la balance'+(dry?(n=>n>1?', les '+n+' casseroles':', la casserole')(prepPlan(B).pots.filter(Boolean).length)+', la passoire fine':'')+(steam?', le cuit-vapeur':'')+'. Planche et mains propres.');
    const PP=prepPlan(B);
    ids.filter(id=>F[id].b!=='cru').forEach(id=>{ const c=B.cook.find(x=>x.food===id), r=PP.rows.find(x=>x.id===id); if(COOK[id]) steps.push((r&&PP.pots[+r.dev.slice(3)]?'<b>'+esc(PP.pots[+r.dev.slice(3)][1])+', plaque '+(+r.dev.slice(3)+1)+'.</b> ':'')+COOK[id](Math.round(c.raw/10)*10)+shareTxt(B,id)); });
    if(PP.MU) steps.push(muffinTxt(PP.MU,0)+(PP.MU.fo>1?' '+muffinTxt(PP.MU,1):''));
    if(PP.SP.f.length){ steps.push('<b>Vapeur : prépare tout avant d\'allumer.</b> '+PP.SP.items.map(x=>sn(x.id)+' : '+nf(x.g)+' g, '+STEAM_CUT[x.id]+', en '+x.n+' panier'+(x.n>1?'s':'')+' de '+nf(x.per)+' g').join(' · ')+'. Remplis le réservoir jusqu\'au repère. Les paniers restent remplis aux deux tiers au plus : la vapeur doit passer.');
      PP.SP.f.forEach((fo,i)=>steps.push(steamTxt(fo,i,PP.SP.f.length)+steamShare(B,PP.SP,i))); }
    if(B.prot.some(x=>x.food==='egg')) steps.push('<b>Œufs durs</b> du midi : 9 à 10 min dans l\'eau bouillante, eau froide, écale-les le jour même.');
    steps.push('<b>Portionne.</b> Pèse chaque total cuit, puis partage. Le calculateur « Combien dans chaque boîte ? », plus haut, fait la division.'+shareShort(B));
    steps.push('Laisse tiédir boîtes ouvertes, ferme et mets au froid <b>dans les 2 h</b> après la fin de cuisson.');
    steps.push('<b>Étiquette</b> chaque boîte (ex. '+B.boxes[0].label+') et range : '+(B.same?'les boîtes du jour à part, les '+B.fridgeDays+' jours suivants au frigo':B.fridgeDays+' premiers jours au frigo')+', le reste au congélateur.');
    const warnCook=B.cook.some(c=>c.food==='lentils'||c.food==='quinoa');
    h+='<details class="card tight" id="sec-cook" style="scroll-margin-top:72px" '+(S.start.cook?'':'open')+'><summary>Déroulé de cuisine</summary>'+(warnCook?'<div class="banner warn" style="margin-top:10px"><span></span><div><b>Lentilles et quinoa ne se cuisent pas comme des pâtes, et pas de la même façon l\'un et l\'autre.</b> Les lentilles cuisent en grande eau puis s\'égouttent. Le quinoa cuit à couvert dans une quantité d\'eau mesurée, qu\'il boit entièrement : jamais en pleine casserole, jamais oublié dans la passoire. Suis les deux modes ci-dessous à la lettre, minuteur lancé à l\'ébullition.</div></div><div class="banner" style="margin-top:8px"><span></span><div><b>Divise, ne vise pas.</b> Le poids cuit change d\'une cuisson à l\'autre selon l\'eau gardée ou perdue, alors que la dose est fixée avant cuisson : en partageant le total, chaque boîte contient la bonne dose, sans reste. Jamais de poids fixe par boîte, jamais de recuisson pour compléter.</div></div>':'')+'<ol class="steps">'+steps.map(s=>'<li>'+s+'</li>').join('')+'</ol><p class="sm muted" style="margin-bottom:0">'+(warnCook?'Une seule plaque : lentilles d\'abord, quinoa ensuite, pendant que les lentilles tiédissent dans les boîtes. Départ à l\'eau froide pour les deux.':'Lance d\'abord ce qui cuit le plus longtemps.')+' Les protéines ne se cuisent pas au batch : elles se cuisent à la minute, le jour même.</p></details>';
    const bxList=(t,st)=>{ const a=B.boxes.filter(b=>b.store===st); return a.length?'<h3 style="margin:12px 0 0">'+t+'</h3><div class="boxes">'+a.map(b=>'<div class="box"><b>'+b.label+'</b>'+b.content.map(c=>'<span>'+sn(c.food)+' '+partG(c.food,c.g,c.cooked)+'</span>').join('')+'</div>').join('')+'</div>':''; };
    h+='<details class="card tight"><summary>Boîtes et stockage</summary><div class="banner" style="margin-top:10px"><span></span><div><b>'+storeTxt(B)+'</b><br>'+storeRule(B)+'</div></div>'+(frzOf(p)==='full'?freezerMsg(p,B,bo):'')+bxList('À manger le jour de la cuisine','jour')+'<h3 style="margin:12px 0 0">Frigo (4 °C)</h3><div class="boxes">'+B.boxes.filter(b=>b.store==='frigo').map(b=>'<div class="box"><b>'+b.label+'</b>'+b.content.map(c=>'<span>'+sn(c.food)+' '+partG(c.food,c.g,c.cooked)+'</span>').join('')+'</div>').join('')+'</div>'+
      (B.boxes.some(b=>b.store==='congélo')||B.boost.length?'<h3>Congélateur</h3><div class="boxes">'+B.boxes.filter(b=>b.store==='congélo').map(b=>'<div class="box fz"><b>'+b.label+'</b>'+(b.wait?'<span>cuisine suivante</span>':'')+b.content.map(c=>'<span>'+sn(c.food)+' '+partG(c.food,c.g,c.cooked)+'</span>').join('')+'</div>').join('')+B.boost.map(b=>'<div class="box fz"><b>'+b.label+'</b><span>'+sn(b.food)+' '+b.cooked+' g</span></div>').join('')+'</div><div class="banner"><span></span><div><b>Chaque soir</b> : sors du congélateur les boîtes du lendemain et mets-les au frigo. Jamais de décongélation à température ambiante.</div></div>':'')+
      '<p class="sm muted" style="margin-bottom:0">Repères par boîte : c\'est le partage du total cuit qui fait foi. Réchauffage : micro-ondes 2 min à 2 min 30, couvercle retiré (une assiette posée dessus évite les projections), remue à mi-temps, ou poêle à feu doux avec 1 c.s. d\'eau. Un plat décongelé ne se recongèle pas.</p></details>';
  }
  if(B.prot.length){
    h+='<details class="card tight"><summary>Protéines : achat et conservation</summary><table style="margin-top:8px"><tr><th>Protéine</th><th class="n">Total</th><th>Repas</th></tr>'+B.prot.map(x=>'<tr><td>'+K.PROT[x.food].em+' '+esc(F[x.food].n)+'<br><small>'+keepTxt(x,B)+'</small></td><td class="n"><b>'+(x.food==='egg'?(x.g/55)+' œufs':nf(x.g)+' g')+'</b><br><small>'+x.n+' portion'+(x.n>1?'s':'')+'</small></td><td><small>'+x.days.join(', ')+'</small></td></tr>').join('')+'</table>'+
      '<p class="sm muted" style="margin-bottom:0">Viande et poisson frais : 2 jours au frigo au maximum, en bas. Au-delà, congèle le jour de l\'achat, en portions individuelles, et sors la portion la veille au soir.</p></details>';
  }
  $('#app').innerHTML=h+'<p class="foot">Hygiène : planche dédiée au cru, tout cuit à cœur pour la volaille et la viande hachée.</p>';
}

/* ============================================================
   SUIVI
============================================================ */
function spark(vals,color){
  const pts=vals.map((v,i)=>[i,v]).filter(x=>x[1]!=null&&x[1]>0);
  if(pts.length<2) return '<div class="sm muted" style="padding:14px 0">Pas encore assez de données.</div>';
  const xs=vals.length-1, mn=Math.min.apply(null,pts.map(x=>x[1])), mx=Math.max.apply(null,pts.map(x=>x[1])), r=(mx-mn)||1;
  const X=i=>4+i/xs*292, Y=v=>56-(v-mn)/r*46;
  return '<svg class="spark" viewBox="0 0 300 64" preserveAspectRatio="none" role="img"><polyline fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="'+pts.map(x=>X(x[0]).toFixed(1)+','+Y(x[1]).toFixed(1)).join(' ')+'"/>'+pts.map(x=>'<circle cx="'+X(x[0]).toFixed(1)+'" cy="'+Y(x[1]).toFixed(1)+'" r="3" fill="'+color+'"/>').join('')+'</svg>';
}
function lastDays(n){ const out=[]; const d=logicalDate(); for(let i=n-1;i>=0;i--){ const x=new Date(d); x.setDate(d.getDate()-i); out.push(iso(x)); } return out; }
/* ---------- bilan des écarts sur 7 jours : une fourchette, jamais un compteur ---------- */
function weekGap(p){
  const T=K.targets(p), ds=lastDays(7), td=today(); let meals=0, sur=0, unk=0, extras=0;
  ds.forEach(d=>{ const x=S.log[d]||{}; extras+=x.extras||0;
    if(d===td){ if(S.day.ctx&&S.day.ctx.off){ meals++; if(S.day.offSur!=null) sur+=Math.max(0,S.day.offSur); else unk++; } }
    else if(x.off){ meals++; if(x.offSur!=null) sur+=Math.max(0,x.offSur); else unk++; } });
  const r50=v=>Math.round(v/50)*50, lo=r50(sur*0.8), hi=r50(sur*1.25), mid=(lo+hi)/2;
  let h='<div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px"><h3 style="margin:0 0 6px">Tes écarts, 7 derniers jours</h3>';
  if(!meals&&!extras) return h+'<p class="sm" style="margin:0"><b>Aucun écart déclaré.</b> Le plan a été suivi tel quel : ta tendance de poids se lit sans correction.</p></div>';
  const parts=[]; if(meals) parts.push(meals+' repas hors plan'); if(extras) parts.push(extras+' extra'+(extras>1?'s':''));
  h+='<p class="sm" style="margin:0 0 6px"><b>'+parts.join(' et ')+'.</b> ';
  if(meals&&hi>=100){ h+='Surplus estimé : environ <b>'+nf(lo)+' à '+nf(hi)+' kcal</b> au-dessus du plan';
    if(p.goal==='perte'&&T.delta<=-40){ const dj=Math.max(1,Math.round(mid/Math.abs(T.delta))); h+=', soit l\'équivalent d\'environ <b>'+dj+' jour'+(dj>1?'s':'')+'</b> de ton déficit prévu.'; }
    else { const pc=Math.max(1,Math.round(mid/(7*T.kcal)*100)); h+=', soit environ <b>'+pc+' %</b> de ce que ton plan sert sur la semaine.'; } }
  else if(meals) h+='Resté'+(meals>1?'s':'')+' au niveau du plan ou en dessous : pas de surplus notable.';
  h+='</p>'+(unk?'<p class="sm muted" style="margin:0 0 6px">'+unk+' écart'+(unk>1?'s':'')+' plus ancien'+(unk>1?'s':'')+' sans estimation.</p>':'')+
    (extras?'<p class="sm" style="margin:0 0 6px">Les extras ne sont pas chiffrés, et ce sont souvent eux qui pèsent le plus.</p>':'')+
    '<p class="sm muted" style="margin:0">Une fourchette large, bâtie sur ce que tu déclares, pas un compteur. Un écart isolé ne change rien ; ce qui compte, c\'est s\'ils se répètent quand ta tendance ne suit pas.</p></div>';
  return h;
}
function renderTrack(){
  const p=S.profile, t=today(), e=S.log[t]||{}, days=lastDays(14), L=days.map(d=>S.log[d]||{});
  const dots=(key,val)=>'<div class="dots">'+[1,2,3,4,5].map(i=>'<button data-a="log|'+key+'|'+i+'" class="'+(val===i?'on':'')+'">'+i+'</button>').join('')+'</div>';
  let h='<div class="card"><h2>Ce soir, en 20 secondes</h2>'+
    '<div class="field"><label>Énergie aujourd\'hui <span class="muted" style="font-weight:400">1 à plat · 5 au top</span></label>'+dots('energy',e.energy)+'</div>'+
    '<div class="field"><label>Concentration</label>'+dots('focus',e.focus)+'</div>'+
    '<div class="grid2"><div class="field"><label>Sommeil, nuit dernière</label>'+unit('<input type="number" inputmode="decimal" step="0.25" min="0" max="14" data-b="log.sleep" value="'+(e.sleep||'')+'">','h')+'</div><div class="field"><label>Deep work</label>'+unit('<input type="number" inputmode="decimal" step="0.5" min="0" max="16" data-b="log.dw" value="'+(e.dw||'')+'">','h')+'</div></div>'+
    '<div class="grid2"><div class="field"><label>Poids <span class="muted" style="font-weight:400">le matin, à jeun</span></label>'+unit('<input type="number" inputmode="decimal" step="0.1" min="30" max="250" data-b="log.weight" value="'+(e.weight||'')+'">','kg')+'</div><div class="field"><label>Extras hors plan</label><div class="stepper"><button data-a="logstep|extras|-1">−</button><b>'+(e.extras||0)+'</b><button data-a="logstep|extras|1">+</button></div></div></div>'+
    '<span class="hint sm muted">Extras : sucreries, grignotage, alcool, tout ce qui n\'est pas dans le plan. Sois honnête, c\'est le chiffre le plus utile de cette page.</span></div>';
  /* tendance */
  const tr=K.trend(S.log,p), ex7=lastDays(7).reduce((s,d)=>s+((S.log[d]||{}).extras||0)+((S.log[d]||{}).off||0),0);
  h+='<div class="card tight"><h2>Poids : la tendance décide</h2>'+spark(L.map(x=>x.weight),'var(--primary)');
  if(!tr.ok) h+='<p class="sm muted">'+tr.msg+' Pèse-toi 2 à 4 fois par semaine, toujours dans les mêmes conditions.</p>';
  else {
    h+='<p><b>'+(tr.perWeek>0?'+':'')+tr.perWeek.toLocaleString('fr-FR')+' kg par semaine</b> ('+(tr.pct>0?'+':'')+tr.pct.toLocaleString('fr-FR')+' %), sur '+tr.n+' pesées.</p><p class="sm">'+tr.msg+'</p>';
    if(tr.adj!==0){
      if(tr.adj<0&&ex7>=3) h+='<div class="banner warn"><span></span><div><b>'+ex7+' extras sur 7 jours.</b> C\'est très probablement eux qui expliquent la tendance, pas tes portions. Règle ça d\'abord : baisser le plan ne ferait que te donner plus faim. Action concrète : cette semaine, zéro extra du lundi au vendredi, et on relit la tendance.</div></div>';
      else h+='<button class="btn pri block" data-a="adj|'+tr.adj+'">Ajuster mon plan de '+(tr.adj>0?'+':'')+tr.adj+' kcal par jour</button><p class="sm muted">Un seul ajustement à la fois, puis 2 semaines d\'observation.</p>';
    }
  }
  h+=weekGap(p);
  if(p.kcalAdj) h+='<p class="sm muted">Ajustement en cours : '+(p.kcalAdj>0?'+':'')+p.kcalAdj+' kcal par jour. <a href="#" data-a="adj|reset">Annuler</a></p>';
  h+='</div>';
  /* énergie + sommeil */
  const withE=L.filter(x=>x.energy), good=L.filter(x=>x.energy>=4&&x.sleep>0), bad=L.filter(x=>x.energy&&x.energy<=2&&x.sleep>0);
  const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
  h+='<div class="card tight" id="sec-bilan">'+SIG()+'<h2>Énergie et concentration, 14 jours</h2>'+spark(L.map(x=>x.energy),'var(--boost)')+spark(L.map(x=>x.focus),'var(--sleep)')+
    '<div class="grid3"><div class="kpi"><b>'+(withE.length?avg(withE.map(x=>x.energy)).toFixed(1).replace('.',','):'—')+'</b><span>énergie moyenne</span></div><div class="kpi"><b>'+(L.filter(x=>x.dw).length?avg(L.filter(x=>x.dw).map(x=>+x.dw)).toFixed(1).replace('.',','):'—')+' h</b><span>deep work par jour</span></div><div class="kpi"><b>'+(L.filter(x=>x.sleep).length?avg(L.filter(x=>x.sleep).map(x=>+x.sleep)).toFixed(1).replace('.',','):'—')+' h</b><span>sommeil moyen</span></div></div>';
  if(good.length>=3&&bad.length>=2) h+='<div class="banner"><span></span><div>Tes meilleurs jours suivent des nuits de <b>'+avg(good.map(x=>+x.sleep)).toFixed(1).replace('.',',')+' h</b> en moyenne, tes jours à plat des nuits de <b>'+avg(bad.map(x=>+x.sleep)).toFixed(1).replace('.',',')+' h</b>. C\'est une corrélation sur tes données, pas une preuve, mais c\'est ton meilleur repère personnel.</div></div>';
  else h+='<p class="sm muted">Après une dizaine de jours notés, l\'app te dira quelle durée de sommeil précède tes meilleures journées.</p>';
  h+='</div>';
  const md=days.slice(7).map(d=>S.log[d]&&S.log[d].meals!=null?S.log[d].meals:null);
  h+='<div class="card tight"><h2>Régularité, 7 jours</h2><div class="row">'+days.slice(7).map((d,i)=>{ const dd=new Date(d+'T12:00'), isT=d===t, n=isT?['pd','dej','din'].filter(k=>S.day.T[k]!=null).length:md[i]; return '<div class="kpi" style="flex:1;padding:8px 2px"><b style="font-size:16px">'+(n==null?'·':n)+'</b><span>'+K.DOW[dd.getDay()]+'</span></div>'; }).join('')+'</div><p class="sm muted" style="margin-bottom:0">Repas pointés par jour. '+ex7+' extra'+(ex7>1?'s':'')+' sur 7 jours.</p></div>';
  $('#app').innerHTML=h+'<p class="foot">Fatigue persistante malgré 8 h de sommeil, ronflements forts, pauses respiratoires : parles-en à ton médecin.</p>';
}

/* ============================================================
   INSTALLATION SUR L'ÉCRAN D'ACCUEIL + PASSAGE DES DONNÉES (v2.24)
   iPhone, iPad et Safari sur Mac : l'app installée a son propre stockage, vide au départ. Rien ne passe tout seul :
   on copie un code dans Safari, on le colle dans l'app installée. Android et Chrome : même stockage, rien à transférer.
============================================================ */
const STANDALONE=(()=>{ try{ return navigator.standalone===true||matchMedia('(display-mode: standalone)').matches; }catch(e){ return false; } })();
const PLAT=(()=>{ const u=navigator.userAgent||'', ios=/iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1);
  if(ios) return /CriOS|FxiOS|EdgiOS/.test(u)?'iosb':(/Version\/[\d.]+.*Safari\//.test(u)?'ios':'iosapp');   // iosapp : page ouverte dans une autre app (messagerie…), sans menu d'installation
  if(/Android/.test(u)) return 'android';
  return /Macintosh/.test(u)&&/Version\/[\d.]+.*Safari\//.test(u)?'mac':'pc'; })();
const SPLIT=PLAT.indexOf('ios')===0||PLAT==='mac';   // stockage séparé entre le navigateur et l'app installée
let _inst=null, _moved='', _paste='';   // invite d'installation du navigateur ; état de la copie ; message du collage
window.addEventListener('beforeinstallprompt',ev=>{ ev.preventDefault(); _inst=ev; if(S.tab==='profile'&&!document.querySelector('input:focus,select:focus,textarea:focus')) render(); });
window.addEventListener('appinstalled',()=>{ _inst=null; S.instSeen=1; save(); render(); });
const DATA_TAG='KEYSTONE1:';
const packData=()=>DATA_TAG+btoa(unescape(encodeURIComponent(JSON.stringify(S))));
function unpackData(t){ try{ const m=/KEYSTONE1:([A-Za-z0-9+\/=\s]+)/.exec(String(t||'')); if(!m) return null; const s=JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/\s+/g,''))))); return s&&s.profile&&s.profile.height?s:null; }catch(e){ return null; } }
/* remplace tout l'état par des données récupérées (fichier ou code) ; l'état en place est rendu si elles ne passent pas */
function restoreData(s,ask){
  if(!s||!s.profile||!s.profile.height) return false;
  if(ask&&S.profile&&!confirm('Remplacer le profil et le suivi de cet appareil par les données copiées ?')) return true;
  const old=S;
  try{ S=Object.assign(DEF(),s); S.notice=null; S.sim=null; S.tab='now'; localStorage.setItem(KEY,JSON.stringify(S)); S=load(); save(); _paste=''; render(); window.scrollTo(0,0); return true; }
  catch(e){ S=old; save(); render(); return false; }
}
function copyData(){
  const t=packData(), ok=()=>{ _moved='ok'; render(); }, ko=()=>{ _moved='ko'; render(); const e=$('#dataOut'); if(e){ e.focus(); e.select(); } };
  try{ navigator.clipboard.writeText(t).then(ok,ko); }catch(e){ ko(); }
}
function pasteData(){
  const ko=m=>{ _paste=m; render(); const e=$('#dataIn'); if(e) e.focus(); };
  const got=t=>{ if(!restoreData(unpackData(t),true)) ko('Le presse-papiers ne contient pas de données Keystone. Retourne dans ton navigateur, touche « Copier mes données », puis reviens ici.'); };
  try{ navigator.clipboard.readText().then(got,()=>ko('Appuie longuement dans le cadre, puis touche « Coller ».')); }catch(e){ ko('Appuie longuement dans le cadre, puis touche « Coller ».'); }
}
function pasteBox(pri){ return '<button class="btn '+(pri?'pri block':'sm')+'" data-a="datapaste">Coller mes données</button>'+
  (_paste?'<div class="field"><label for="dataIn">'+_paste+'</label><textarea id="dataIn" class="databox" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea></div>':''); }
function exportData(){
  const name='keystone-'+today()+'.json', txt=JSON.stringify(S,null,1);
  if(STANDALONE&&PLAT.indexOf('ios')===0&&navigator.canShare){ try{ const f=new File([txt],name,{type:'application/json'}); if(navigator.canShare({files:[f]})){ navigator.share({files:[f]}).catch(()=>{}); return; } }catch(e){} }   // app installée sur iPhone : feuille de partage, le téléchargement y ouvre un aperçu sans retour
  const b=new Blob([txt],{type:'application/json'}), u=URL.createObjectURL(b), l=document.createElement('a'); l.href=u; l.download=name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(()=>URL.revokeObjectURL(u),2000);
}
/* étapes d'installation ; data : l'utilisateur a déjà un profil à emporter */
function installSteps(data){
  const li=[], tail='<b>Ouvre Keystone par son icône</b> et touche « Coller mes données ». Si l\'iPhone demande l\'autorisation, accepte. Ensuite, n\'utilise plus que l\'icône.';
  if(PLAT==='android'||PLAT==='pc'){
    if(_inst) return '<button class="btn pri block" data-a="install" style="margin-top:12px">Installer Keystone</button><p class="sm muted" style="margin:10px 0 0">'+(data?'Ton profil et ton suivi sont repris tels quels.':'')+'</p>';
    li.push(PLAT==='android'?'<b>Ouvre le menu du navigateur</b> (⋮ ou ☰).':'<b>Ouvre cette page dans Chrome ou Edge</b>, puis son menu.');
    li.push(PLAT==='android'?'<b>Touche « Ajouter à l\'écran d\'accueil »</b> ou « Installer l\'application ».':'<b>Choisis l\'installation de la page</b> comme application.');
    return '<ol class="rec-s">'+li.map(x=>'<li>'+x+'</li>').join('')+'</ol>'+(data?'<p class="sm muted" style="margin:6px 0 0">Fais-le depuis ce navigateur : ton profil et ton suivi y sont, ils suivent.</p>':'');
  }
  if(data) li.push('<b>Copie tes données.</b> L\'app installée démarre vide : c\'est ce qui les fait suivre.<br><button class="btn sm'+(_moved==='ok'?'':' pri')+'" data-a="datacopy" style="margin-top:8px">'+(_moved==='ok'?'Copié · recopier':'Copier mes données')+'</button>'+
    (_moved==='ok'?'<br><span class="sm muted">Ne copie rien d\'autre avant de les avoir collées.</span>':'')+
    (_moved==='ko'?'<br><span class="sm muted">Copie automatique refusée : sélectionne tout ce texte et copie-le.</span><textarea id="dataOut" class="databox" rows="3" readonly>'+packData()+'</textarea>':''));
  if(PLAT==='mac'){ li.push('Dans Safari, <b>menu Fichier, « Ajouter au Dock »</b>.'); }
  else {
    if(PLAT==='iosapp') li.push('<b>Ouvre cette page dans Safari.</b> Elle est ouverte dans une autre app, qui ne permet pas l\'installation.');
    li.push('<b>Touche « Partager »</b>, le carré avec une flèche vers le haut. S\'il n\'est pas visible, il est dans le menu de la page.');
    li.push('<b>Touche « Sur l\'écran d\'accueil »</b> dans la liste, en faisant défiler.');
    li.push('Si « Ouvrir comme app web » est proposé, <b>laisse-le activé</b>, puis touche « Ajouter ».');
  }
  li.push(data?tail:'<b>Ouvre Keystone par son icône</b> et construis ton système là, pas ici : les deux ne partagent pas leurs données.');
  return '<ol class="rec-s">'+li.map(x=>'<li>'+x+'</li>').join('')+'</ol>';
}
function installCard(){
  if(STANDALONE) return '';
  return '<div class="card tight" id="sec-install" style="scroll-margin-top:72px"><h2>Installer Keystone</h2><p class="sm muted" style="margin:-4px 0 0">Son icône sur ton '+(PLAT==='mac'||PLAT==='pc'?'ordinateur':'écran d\'accueil')+', en plein écran, et utilisable sans réseau.'+(PLAT.indexOf('ios')===0?' C\'est aussi plus sûr : Safari peut effacer les données d\'un site que tu n\'ouvres pas pendant plusieurs jours.':'')+'</p>'+installSteps(true)+'</div>';
}
/* rappel unique au bas de Maintenant, sur téléphone */
function installNudge(){
  if(STANDALONE||S.instSeen||PLAT==='pc'||PLAT==='mac') return '';
  return '<div class="card tight"><h2 style="margin-bottom:4px">Mets Keystone sur ton écran d\'accueil</h2><p class="sm muted" style="margin:0 0 10px">Une icône, le plein écran, et ton profil '+(SPLIT?'à emporter en un copier-coller.':'repris tel quel.')+'</p><div class="row" style="gap:8px"><button class="btn sm" data-a="instgo">Voir comment</button><button class="btn sm ghost" data-a="instno">Pas maintenant</button></div></div>';
}
/* écran d'accueil, avant tout profil : installer d'abord, ou récupérer ses données */
function introData(){
  if(STANDALONE) return '<div class="card tight"><h3 style="margin-bottom:4px">Tu utilisais déjà Keystone ?</h3><p class="sm muted" style="margin:0 0 12px">'+(SPLIT?'Cette app démarre vide. Dans Safari, ouvre Keystone, Profil, « Installer Keystone », touche « Copier mes données », puis reviens ici.':'Récupère le profil copié sur ton autre appareil.')+'</p>'+pasteBox(SPLIT)+'</div>';
  return '<details class="card tight"><summary>'+(SPLIT?'Installe-la d\'abord, tu éviteras un transfert':'Installer Keystone sur '+(PLAT==='android'?'ton écran d\'accueil':'ton ordinateur'))+'</summary>'+installSteps(false)+'</details>'+
    '<details class="card tight"'+(_paste?' open':'')+'><summary>J\'ai déjà un profil Keystone ailleurs</summary><p class="sm muted" style="margin:8px 0 12px">Sur l\'autre appareil : Profil, « Tes données », « Copier ». Colle-le ici.</p>'+pasteBox(false)+'</details>';
}
if(STANDALONE){ try{ navigator.storage&&navigator.storage.persist&&navigator.storage.persist().catch(()=>{}); }catch(e){} }   // app installée : demande un stockage que le système n'efface pas tout seul

/* ============================================================
   PROFIL
============================================================ */
function renderProfile(){
  const p=S.profile, T=K.targets(p);
  const cov={both:'Midi + soir',soir:'Soir seulement',midi:'Midi seulement'}, goal={perte:'Perdre du gras',maintien:'Maintenir',prise:'Prendre du muscle'};
  let h=(S.notice?'<div class="banner"><span></span><div>'+S.notice+' <a href="#" data-a="notice">Compris</a></div></div>':'')+'<div class="card"><h2>'+(p.name?esc(p.name):'Ton profil')+'</h2><div class="grid3"><div class="kpi"><b>'+nf(T.kcal)+'</b><span>kcal par jour, hors sport</span></div><div class="kpi"><b>'+T.p+' g</b><span>protéines, au moins</span></div><div class="kpi"><b>'+T.ref+' kg</b><span>poids visé</span></div></div>'+
    '<p class="sm muted" style="margin:14px 0 0">Touche une ligne pour la modifier.</p><table class="tapt" style="margin-top:6px"><tr class="tapr" data-a="edit|goal|one" role="button" tabindex="0" aria-label="Modifier : Objectif"><td>Objectif</td><td class="n"><b>'+goal[p.goal]+'</b>'+(p.goal==='perte'?' · '+K.PACE[p.pace||'mod'].n.toLowerCase():'')+'</td></tr><tr class="tapr" data-a="edit|goal|one" role="button" tabindex="0" aria-label="Modifier : Cible"><td>Cible</td><td class="n" style="white-space:normal">'+T.why+(p.kcalAdj?' · ajustement '+(p.kcalAdj>0?'+':'')+p.kcalAdj+' kcal':'')+'</td></tr><tr class="tapr" data-a="edit|activity|one" role="button" tabindex="0" aria-label="Modifier : Activité"><td>Activité</td><td class="n">'+({assis:'Assise',actif:'Active',physique:'Physique'})[p.activity||'assis']+'</td></tr><tr class="tapr" data-a="edit|body|one" role="button" tabindex="0" aria-label="Modifier : Corps"><td>Corps</td><td class="n">'+p.age+' ans · '+p.height+' cm · '+p.weight+' kg actuels</td></tr><tr class="tapr" data-a="edit|rhythm|one" role="button" tabindex="0" aria-label="Modifier : Horaires"><td>Horaires</td><td class="n">réveil '+p.wake+' · coucher '+p.bed+'<br><span class="sm muted">retour au calme '+windOf(p)+' min avant</span>'+(p.recal?'<br><span class="sm muted">recalage en cours vers '+p.recal.wake+' · '+p.recal.bed+'</span>':'')+'</td></tr><tr class="tapr" data-a="edit|formula|one" role="button" tabindex="0" aria-label="Modifier : Formule"><td>Formule</td><td class="n">'+cov[p.coverage]+'</td></tr><tr class="tapr" data-a="edit|batch|one" role="button" tabindex="0" aria-label="Modifier : Batch"><td>Batch</td><td class="n">'+S.batch.days+' jours'+(S.batch.same?'<br><small>jour de cuisine compris</small>':'')+'</td></tr><tr class="tapr" data-a="edit|batch|one" role="button" tabindex="0" aria-label="Modifier : Congélateur"><td>Congélateur</td><td class="n">'+FRZ[frzOf(p)].n.replace(/^Un /,'').replace(/^Pas de congélateur/,'aucun')+'</td></tr></table>'+
    '<div class="row" style="margin-top:12px"><button class="btn sm" data-a="edit|food|one">Aliments</button><button class="btn sm" data-a="edit|body">Tout revoir</button><button class="btn sm" data-a="weight">Mettre à jour mon poids</button></div></div>';
  h+='<div class="card tight" id="sec-system" style="scroll-margin-top:72px"><h2>Ton système</h2>'+Object.keys(K.SYSTEMS).map(k=>{ const s=K.SYSTEMS[k]; return '<button class="opt'+(p.system===k?' on':'')+'" data-a="set|profile.system|'+k+'"><span class="tag">'+s.tag+'</span><b>'+s.em+' '+s.n+'</b><span>'+s.d+'</span></button>'; }).join('')+'<p class="sm muted" style="margin-bottom:0">Tu peux changer à chaque batch. Si tu te lasses, monte d\'un cran plutôt que d\'abandonner.</p></div>';
  h+='<div class="card tight"><h2>À l\'étude</h2><p class="sm muted" style="margin-top:-4px">Des pistes que nous étudions, sans date ni promesse de sortie. Dis ce qui t\'intéresserait : ton choix reste noté sur cet appareil, rien n\'est envoyé.</p>'+
    ideasHTML()+'</div>';
  h+=installCard();
  h+='<div class="card tight"><h2>Tes données</h2><p class="sm muted" style="margin-top:-4px">'+(coachUrl()?'Ton profil et ton suivi restent dans ce navigateur, sans compte. Seule exception : quand tu écris au coach, ton message et ton plan du jour lui sont envoyés pour qu\'il réponde.':'Tout reste dans ce navigateur. Aucun compte, aucun envoi.')+' Exporte de temps en temps : le fichier se réimporte sur un autre appareil. Plus rapide : copie ici, colle là-bas.</p><div class="row"><button class="btn sm" data-a="datacopy">'+(_moved==='ok'?'Copié':'Copier')+'</button>'+pasteBox(false)+'<button class="btn sm" data-a="export">Exporter</button><label class="btn sm" style="cursor:pointer">Importer<input type="file" accept="application/json,.json" id="impFile" style="display:none"></label><button class="btn sm danger" data-a="reset">Tout effacer</button></div></div>';
  if(CFG.feedbackUrl) h+='<div class="card tight"><h2>Ton avis compte</h2><p class="sm muted" style="margin-top:-4px">Deux minutes pour dire ce qui marche et ce qui coince. C\'est ce qui décide de la suite.</p><a class="btn pri block" href="'+esc(CFG.feedbackUrl)+'" target="_blank" rel="noopener">Donner mon avis</a></div>';
  h+='<details class="card tight"'+(S.sim?' open':'')+'><summary>Voir l\'app à une autre heure</summary><div class="sm" style="margin-top:8px"><p>Pour découvrir ce que l\'app te dira au déjeuner, au goûter ou le soir, sans attendre. Choisis une heure, puis ouvre l\'onglet Maintenant. Tes repas enregistrés ne sont pas modifiés.</p>'+
    '<div class="field"><label>Heure à simuler</label><input type="time" data-b="sim" value="'+(S.sim||'')+'"></div>'+
    '<div class="row" style="margin-top:10px">'+(S.sim?'<button class="btn sm" data-a="tab|now">Voir l\'onglet Maintenant</button><button class="btn sm" data-a="sim">Revenir à l\'heure réelle</button>':'')+'</div>'+
    '<p class="muted">L\'heure simulée s\'annule d\'elle-même le lendemain.</p></div></details>';
  h+='<details class="card tight"><summary>Limites et niveau de preuve</summary><div class="sm" style="margin-top:8px"><p><b>Solide :</b> protéines élevées pour préserver le muscle · déficit modéré plutôt que brutal · fibres et aliments peu transformés · dîner loin du coucher · sommeil suffisant.</p><p><b>Plausible, non démontré :</b> l\'écart exact entre les repas, l\'effet précis d\'un repas sur la concentration de l\'après-midi. Ce sont des conventions raisonnables du système.</p><p><b>Estimations :</b> ta dépense (± 10 %), la dépense d\'une séance de sport (± 20 %), les valeurs des aliments (± 10 à 20 % selon le produit).</p><p class="muted">Keystone est un outil d\'organisation alimentaire pour adultes en bonne santé. Il ne pose pas de diagnostic, ne traite aucune maladie et ne remplace ni un médecin ni un diététicien. Compléments alimentaires : hors périmètre, à voir avec un professionnel.</p></div></details>';
  $('#app').innerHTML=h+'<p class="foot">Keystone · version '+VERSION+'</p>';
}

/* ============================================================
   RENDU + ÉVÉNEMENTS
============================================================ */
const IC=p=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>';
const TABS=[['now',IC('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>'),'Maintenant'],['meals',IC('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>'),'Repas'],['batch',IC('<rect x="4" y="5" width="16" height="6" rx="1"/><rect x="4" y="13" width="16" height="6" rx="1"/><path d="M10 8h4M10 16h4"/>'),'Batch'],['track',IC('<path d="M4 19.5h16M5 15l4-4 3 3 6-7"/>'),'Suivi'],['profile',IC('<circle cx="12" cy="9" r="3.5"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5"/>'),'Profil']];
/* l'arche : six voussoirs au trait, la clé de voûte pleine */
function ARCH(w,sw){
  const cx=100,cy=94,r1=50,r2=82,n=7, pt=(r,a)=>(cx+r*Math.cos(a)).toFixed(1)+' '+(cy-r*Math.sin(a)).toFixed(1);
  let d='';
  for(let i=0;i<n;i++){ if(i===3) continue; const a0=Math.PI-i*Math.PI/n, a1=Math.PI-(i+1)*Math.PI/n; d+='M'+pt(r1,a0)+'L'+pt(r2,a0)+'L'+pt(r2,a1)+'L'+pt(r1,a1)+'Z'; }
  const k0=Math.PI/2+Math.PI/14+0.035, k1=Math.PI/2-Math.PI/14-0.035;
  const key='M'+pt(r1-4,k0+0.03)+'L'+pt(r2+10,k0)+'L'+pt(r2+10,k1)+'L'+pt(r1-4,k1-0.03)+'Z';
  return '<svg viewBox="0 0 200 98" width="'+w+'" height="'+(w*0.49).toFixed(0)+'" fill="none" aria-hidden="true"><path d="'+d+'M'+(cx-r2-16)+' '+cy+'H'+(cx-r1)+'M'+(cx+r1)+' '+cy+'H'+(cx+r2+16)+'" stroke="currentColor" stroke-width="'+sw+'" stroke-linejoin="round" stroke-linecap="round"/><path d="'+key+'" fill="var(--primary)"/></svg>';
}
/* signature discrète (v2.09) : seulement sur les cartes qu'on a envie de montrer (frigo, placard, « Ta rotation », bilan du Suivi), jamais sur Maintenant, Coach ni Profil */
const SIG=()=>'<span class="sig" aria-hidden="true">'+ARCH(30,5)+'<i>Keystone</i></span>';
function locked(){
  if(!CFG.payUrl||S.unlocked||!S.profile) return false;
  if(!S.first){ S.first=today(); save(); }
  return (new Date(today()+'T12:00')-new Date(S.first+'T12:00'))/86400000 >= CFG.trialDays;
}
function renderPay(){
  const p=S.profile, T=K.targets(p);
  $('#tabbar').style.display='none'; $('#top').style.display='none';
  $('#app').innerHTML='<div class="ob"><div class="intro" style="padding-top:20px"><span class="logo">'+ARCH(120,1.2)+'</span><span class="wordmark" style="font-size:28px">Keystone</span></div>'+
    '<h2 style="margin-top:26px">'+(CFG.trialDays?'Ton essai est terminé':'Ton système est prêt')+'</h2><p class="lead">'+(p.name?esc(p.name)+', ton':'Ton')+' plan à '+nf(T.kcal)+' kcal, ta rotation, ton batch et ton suivi t\'attendent.</p>'+
    '<div class="princ" style="margin:18px 0"><div><i>I</i><p style="margin:0"><b>Ton plan au gramme</b><span>Recalculé à chaque changement de poids, d\'objectif ou de séance.</span></p></div><div><i>II</i><p style="margin:0"><b>Ton batch complet</b><span>Courses, cuisson, boîtes, stockage : rien à penser.</span></p></div><div><i>III</i><p style="margin:0"><b>Tes horaires de repas et de sommeil</b><span>Calés chaque jour sur ton réveil et ton coucher.</span></p></div></div>'+
    (CFG.price?'<p class="center" style="font-family:var(--serif);font-size:26px;margin:8px 0 16px">'+esc(CFG.price)+'</p>':'')+
    '<a class="btn pri block" href="'+esc(CFG.payUrl)+'" target="_blank" rel="noopener">Débloquer Keystone</a>'+
    '<div class="field"><label>J\'ai un code d\'accès</label><input type="text" id="codeIn" autocomplete="off" autocapitalize="characters" placeholder="code reçu après paiement"><span class="hint" id="codeMsg"></span></div><button class="btn block" data-a="code">Valider le code</button>'+
    '<p class="foot">Tes données restent sur cet appareil. <a href="#" data-a="export">Exporter mes données</a></p></div>';
}
async function checkCode(v){
  const c=String(v||'').trim().toUpperCase(); if(!c||!window.crypto||!crypto.subtle) return false;
  const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(c));
  const hex=Array.from(new Uint8Array(h)).map(b=>b.toString(16).padStart(2,'0')).join('');
  return CFG.codes.indexOf(hex)>=0;
}
const TAB_COACH=['coach',IC('<path d="M5 6.5h14v9.5h-7.5L7.5 19.5V16H5z"/><path d="M9 10h6M9 12.8h4"/>'),'Coach'];
function render(){
  rollover(S); pdSync();
  if(S.profile&&!S.ob.editing&&locked()){ renderPay(); return; }
  if(!S.profile||S.ob.editing){ renderOB(); return; }
  $('#tabbar').style.display=''; $('#top').style.display='';
  { const w=document.querySelector('.wrap'); if(w) w.classList.toggle('wide',S.tab==='batch'); }
  
  const co=!!coachUrl(), tabs=co?[TABS[0],TABS[1],TAB_COACH,TABS[2],TABS[3]]:TABS, pb=$('#profBtn');
  if(pb){ pb.style.display=co?'':'none'; pb.className='prof'+(S.tab==='profile'?' on':''); pb.innerHTML=TABS[4][1]+'<span>Profil</span>'; }
  $('#tabbar').firstElementChild.innerHTML=tabs.map(t=>'<button data-a="tab|'+t[0]+'" class="'+(S.tab===t[0]?'on':'')+'">'+t[1]+t[2]+'</button>').join('');
  ({now:renderNow,meals:renderMeals,coach:renderCoach,batch:renderBatch,track:renderTrack,profile:renderProfile}[S.tab]||renderNow)();
  if(_jump){ const e=document.getElementById('sec-'+_jump); _jump=null; if(e){ e.open=true; e.scrollIntoView(); } }
}
let _jump=null;   // section à ouvrir à l'arrivée sur un onglet (liens « Ouvrir » du guide de première semaine)
let _lt=null;
function later(){ clearTimeout(_lt); _lt=setTimeout(render,350); }   // laisse passer le clic qui suit une saisie
function gearAll(){ try{ return gearList(K.batch(S.profile,bOpt('next'))).filter(g=>!g.conf).every(g=>S.gear[g.id]); }catch(e){ return false; } }
function setPath(path,val){ const ks=path.split('.'); let o=S; for(let i=0;i<ks.length-1;i++){ if(o[ks[i]]==null) o[ks[i]]={}; o=o[ks[i]]; } o[ks[ks.length-1]]=val; }
function tap(k){
  const T=S.day.T, E=S.day.E, now=nowMin();
  if(k==='snack'){ if(T.snack!=null) delete T.snack; else T.snack=now; return; }
  if(T[k]==null){ T[k]=now; delete E[k]; if(k==='dej') S.day.lb=!!S.day.ctx.sport; }
  else if(E[k]==null){ const hab=mealDur(k)||15; E[k]=(now-T[k]>Math.max(120,hab*2)||now<=T[k])?T[k]+hab:now; }
  else { delete T[k]; delete E[k]; }
}
/* une seule rubrique du profil modifiée : on enregistre et on revient au Profil, sans refaire le parcours */
function finishOne(){
  const old=S.profile, st=OB_STEPS[S.ob.step], p=draftProfile();
  S.profile=p; { const v=+S.ob.d.batchSame||0, w=obStart(S.ob.d); if(v!==(S.batch.same||0)) setSame(v); setUsual(w); const nd=+S.ob.d.batchDays||S.batch.days||5; if(nd!==S.batch.days) setDays(nd); } S.batch.sessions=p.sport?Math.min(+p.sport.n||0,S.batch.days):0;
  if(old.wake!==p.wake&&S.day.ctx.wake===old.wake) S.day.ctx.wake=p.wake; if(old.bed!==p.bed&&S.day.ctx.bed===old.bed) S.day.ctx.bed=p.bed;   // une heure corrigée aujourd'hui reste celle d'aujourd'hui
  if(st==='food'||st==='formula'||st==='system'){ S.day.swap={}; }
  S.ob.editing=false; S.ob.single=false; S.ob.step=0; S.tab='profile'; S.notice='Profil mis à jour. Ton plan est recalculé.';
}
function finishOB(){
  const p=draftProfile(), w=obStart(S.ob.d), v=+S.ob.d.batchSame||0;
  S.profile=p; if(S.since){ if(v!==(S.batch.same||0)) setSame(v); setUsual(w); } else { S.batch.start=w; S.batch.same=v; delete S.batch.mv; } { const nd=+S.ob.d.batchDays||5; if(S.since&&nd!==S.batch.days) setDays(nd); else S.batch.days=nd; } S.batch.sessions=p.sport?Math.min(+p.sport.n||0,S.batch.days):0;
  if(!S.since){ S.since=today(); const t=new Date(); S.sinceT=dayMin(t.getHours()*60+t.getMinutes()); } S.ob.editing=false; S.ob.step=0;
  S.day.ctx.wake=p.wake; S.day.ctx.bed=p.bed; S.day.swap={}; S.tab='now';
}
document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-a]'); if(!el||el.tagName==='INPUT') return;
  const a=el.dataset.a.split('|'), d=S.ob.d;
  if(el.tagName==='A') ev.preventDefault();
  switch(a[0]){
    case 'tab': if(_saying>=0) sayStop(); _cfg=null; _cfgPrev=null; _cfgUndo=null; S.tab=a[1]; _jump=a[2]||null; window.scrollTo(0,0); break;
    case 'start': S.start[a[1]]=1; if(a[1]==='cook'&&!S.start.cookAt) S.start.cookAt=today(); break;
    case 'lennudge': S.lenNudge=today(); if(a[1]==='go'&&S.profile){ const mx=batchMax(S.profile,S.batch); S.batch.checked={}; setDays(mx); S.notice='Ton batch couvre maintenant '+mx+' jours : quantités, boîtes et liste de courses sont à jour.'; } break;
    case 'notice': S.notice=null; break;
    case 'sysnudge': S.sysNudge=today(); if(a[1]==='go'&&S.profile){ S.profile.system='equi'; S.day.swap={}; S.batch.checked={}; S.notice='Tu es passé en Équilibre : repas, batch et liste de courses sont à jour. Tu peux revenir en Focus dans <a href="#" data-a="tab|profile|system">ton profil</a>, carte « Ton système ».'; } break;
    case 'recal': { const q=S.profile, r=q&&q.recal; if(!q) break;
      if(a[1]==='open') S.recalD={wake:r?r.wake:'',every:r?recalEvery(r):1};
      else if(a[1]==='save'&&S.recalD){ const t=recalTarget({age:q.age,wake:q.wake,recalWake:S.recalD.wake}), ev=+S.recalD.every===3?3:1;
        if(r){ r.wake=t.wake; r.bed=t.bed; r.every=ev; delete r.dw; delete r.db; } else q.recal={wake:t.wake,bed:t.bed,step:15,every:ev,since:iso(new Date(logicalDate().getTime()-(ev-1)*86400000))};
        delete S.recalD; recalAdopt(); }
      else if(a[1]==='plan') recalAdopt();
      else { if(a[1]==='stop') q.recal=null; else if(a[1]==='hold'&&r){ r.since=iso(new Date(logicalDate().getTime()+(RECAL_HOLD-recalEvery(r))*86400000)); if(r.plan) r.plan.since=r.since; recalAdopt(); } delete S.recalD; }
      break; }
    case 'recalset': if(S.recalD) S.recalD[a[1]]=+a[2]; break;
    case 'code': checkCode(($('#codeIn')||{}).value).then(ok=>{ if(ok){ S.unlocked=true; save(); render(); } else { const m=$('#codeMsg'); if(m) m.textContent='Code non reconnu. Vérifie la saisie, majuscules et tirets compris.'; } }); return;
    case 'ob': { const bs0=+d.batchSame||0, v=isNaN(+a[2])||a[2]===''?a[2]:+a[2]; if(a[1].indexOf('.')>0){ const k=a[1].split('.'); d[k[0]][k[1]]=v; } else d[a[1]]=v; if(a[1]==='goal') d.ref=''; if(a[1]==='batchSame'&&S.profile&&!!v!==!!bs0) d.batchDay=((+d.batchDay||0)+(v?1:6))%7;   // profil déjà en route : le premier jour couvert ne change pas, c'est la cuisine qui se décale
      if(a[1]==='freezer'||a[1]==='exp'||(a[1]==='batchSame'&&d.exp==='yes')){ let mx=5; try{ const q=draftProfile(), o={days:5,start:1,sessions:0,checked:{}}; if(a[1]!=='batchSame'&&!S.profile) d.batchSame=d.exp==='yes'&&sameGain(q,o)?1:0; mx=batchMax(q,Object.assign(o,{same:+d.batchSame||0})); }catch(e){} d.batchDays=d.exp==='yes'?mx:Math.min(FRZ[frzOf(d)].days,mx); } break; }
    case 'obtog': { const arr=d[a[1]], i=arr.indexOf(a[2]); if(i>=0) arr.splice(i,1); else arr.push(a[2]); break; }
    case 'obnext': if(el.disabled) return; if((OB_STEPS[S.ob.step]==='body'&&!bodyOK(d))||(OB_STEPS[S.ob.step]==='goal'&&!goalOK(d))) break; if(S.ob.single) finishOne(); else if(S.ob.step>=OB_STEPS.length-1) finishOB(); else S.ob.step++; window.scrollTo(0,0); break;
    case 'obprev': if(S.ob.single){ S.ob.editing=false; S.ob.single=false; S.ob.step=0; } else if(S.ob.step===0||(S.ob.editing&&S.ob.step<=OB_STEPS.indexOf('body'))){ if(S.profile){ S.ob.editing=false; S.ob.step=0; } } else S.ob.step--; window.scrollTo(0,0); break;
    case 'obstop': S.ob.stop=a[1]==='2'?'minor':a[1]==='1'; break;
    case 'edit': S.ob.d=Object.assign(obDefaults(),JSON.parse(JSON.stringify(S.profile)),{batchDays:S.batch.days,batchDay:(S.batch.start+(S.batch.same?0:6))%7,batchSame:S.batch.same||0}); if(!S.ob.d.sport) S.ob.d.sport={type:'',dur:60,int:'mod',n:0}; { const r=S.profile.recal; S.ob.d.recalOn=!!r; S.ob.d.recalWake=r?r.wake:''; S.ob.d.recalEvery=r?recalEvery(r):1; delete S.ob.d.recal; } S.ob.editing=true; S.ob.single=a[2]==='one'; S.ob.stop=false; S.ob.step=OB_STEPS.indexOf(a[1]); window.scrollTo(0,0); break;
    case 'coach': if(_listening){ try{ _rec.stop(); }catch(e){} } coachSend(); return;
    case 'coachmic': coachMic(); return;
    case 'ideas': S.ideasSeen=today(); break;
    case 'rhok': S.day.rhOk=1; break;
    case 'waketom': delete S.day.ctx.wakeTom; delete S.day.ctx.tomR; break;
    case 'soiree': S.day.ctx.soiree=a[1]==='1'; break;
    case 'supptense': S.day.suppTense=a[1]==='1'; break;
    case 'cut': _cut=_cut===a[1]?null:a[1]; break;
    case 'cutsave': { const v=Math.round(+(document.getElementById('cutIn')||{}).value||0); if(v>=50&&v<=400){ S.profile.cut=Object.assign({},S.profile.cut,{[a[1]]:v}); S.day.swap=S.day.swap||{}; _cut=null; } else if(!v){ _cut=null; } break; }
    case 'cutdel': S.profile.cut=Object.assign({},S.profile.cut,{[a[1]]:0}); _cut=null; break;
    case 'coachapply': coachApply(+a[1],a[2]==='undo'); break;
    case 'coachview': S.day.coachView=a[1]; break;
    case 'coachq': _coachDraft=COACH_Q[+a[1]]||''; render(); { const t=document.getElementById('coachIn'); if(t){ t.focus(); t.setSelectionRange(t.value.length,t.value.length); } } return;
    case 'coachsay': coachSay(+a[1]); return;
    case 'coachoff': S.tab='coach'; _coachDraft=_coachDraft||(nowMin()<pm(S.profile.dinner||'19:30')-60?'Ce midi, j\'ai mangé ':'Ce soir, j\'ai mangé '); render(); window.scrollTo(0,0); { const t=document.getElementById('coachIn'); if(t){ t.focus(); t.setSelectionRange(t.value.length,t.value.length); } } return;
    case 'tap': tap(a[1]); break;
    case 'mt': _mt=a[1]||null; _mtErr=''; _mtV=null; break;
    case 'mtsave': mtSave(a[1]); break;
    case 'mtdel': delete S.day.T[a[1]]; delete S.day.E[a[1]]; _mt=null; _mtV=null; break;
    case 'sim': S.sim=null; break;
    case 'mvopen': { const t=logicalDate(), n=batchSpan().next; _mvD={cook:iso(iso(cookDay(n.start,n.same))===iso(t)&&!mvOpen()?addD(t,1):t),once:true}; render(); if(a[1]){ const c=$('#sec-cfg'); if(c) c.scrollIntoView(); } return; }
    case 'mvclose': _mvD=null; render(); return;
    case 'mvonce': if(_mvD) _mvD.once=a[1]==='1'; render(); return;
    case 'mvgo': if(_mvD) moveBatch(_mvD.cook,_mvD.once); break;
    case 'mvnow': moveBatch(today(),true); break;
    case 'mvundo': if(mvOpen()){ const x=baseState(); S.batch.start=x.start; if(x.mv) S.batch.mv=x.mv; else delete S.batch.mv; _cfgUndo=null; nextSync(); } break;
    case 'same': { const v=+a[2]; if(!!v===!!S.batch.same&&(!v||v===S.batch.same)) return; setSame(v); break; }
    case 'samego': setSame(1,+a[1]); break;
    case 'samenow': sameNow(); break;
    case 'cfg': _pdAll=false; _cfg=_cfg===a[1]?null:a[1]; render(); return;
    case 'cfgclose': _cfg=null; render(); return;
    case 'pdall': _pdAll=!!a[1]; render(); return;
    case 'pstep': _pstep=a[1]&&_pstep!==a[1]?a[1]:null; render(); return;
    case 'rview': _rview=a[1]; render(); return;
    case 'fview': _fview=a[1]; _fbox=null; render(); return;
    case 'fbox': _fbox=a[1]&&_fbox!==a[1]?a[1]:null; render(); return;
    case 'cfgpick': cfgPick(a[1],a[2]); break;
    case 'cfgblock': cfgPick(a[1],a[2]); render(); return;
    case 'cfgblockx': _cfgBlock=null; render(); return;
    case 'cfgfix': _cfgUndo=null; cfgFix(); break;
    case 'cfgsys': _cfg=null; _cfgUndo=null; _fview='next'; _cfgPrev=a[1]===nextProf().system?null:a[1]; render(); return;
    case 'cfgadopt': if(_cfgPrev&&K.SYSTEMS[_cfgPrev]){ const k=cfgKpi(nextProf()); _cfgUndo={k,next:S.next?JSON.parse(JSON.stringify(S.next)):null,from:S.nextFrom,msg:'Système '+K.SYSTEMS[_cfgPrev].n+' pour ton prochain batch'}; setNext('system',_cfgPrev); } _cfgPrev=null; break;
    case 'cfgundo': if(_cfgUndo){ S.next=_cfgUndo.next; S.nextFrom=_cfgUndo.from; } _cfgUndo=null; break;
    case 'cfgreset': S.next=null; S.nextFrom=null; _cfgUndo=null; _cfgPrev=null; break;
    case 'set': setPath(a[1],a[2]); if(a[1]==='day.ctx.faim'&&S.day.ctx.dinForce==='normal') delete S.day.ctx.dinForce; break;
    case 'setn': if(a[1]==='batch.days') setDays(+a[2]); else setPath(a[1],+a[2]); break;
    case 'off': { const c=S.day.ctx; delete c.dinForce; if(a[1]==='offmeal'){ c.off=a[2]?{meal:a[2],size:(c.off&&c.off.size)||'copieux'}:null; if(a[2]&&S.day.T[a[2]]==null) offStamp(a[2]); } else if(c.off){ c.off.size=a[2]; delete c.off.kcal; } break; }
    case 'step': { const ks=a[1].split('.'); const cur=S[ks[0]][ks[1]]||0; S[ks[0]][ks[1]]=K.clamp(cur+(+a[2]),0,ks[1]==='sessions'?S.batch.days:99); break; }
    case 'mealday': S.mealDay=+a[1]; break;
    case 'shopreset': S.batch.checked={}; break;
    case 'log': { const t=today(); S.log[t]=S.log[t]||{}; S.log[t][a[1]]=S.log[t][a[1]]===+a[2]?null:+a[2]; break; }
    case 'logstep': { const t=today(); S.log[t]=S.log[t]||{}; S.log[t][a[1]]=Math.max(0,(S.log[t][a[1]]||0)+(+a[2])); break; }
    case 'adj': if(a[1]==='reset') S.profile.kcalAdj=0; else S.profile.kcalAdj=(S.profile.kcalAdj||0)+(+a[1]); break;
    case 'weight': { const w=prompt('Ton poids actuel, en kg :',S.profile.weight); const x=parseFloat(String(w||'').replace(',','.')); if(x>=40&&x<=220){ S.profile.weight=x; if(S.profile.goal==='maintien') S.profile.ref=x; const t=today(); S.log[t]=S.log[t]||{}; S.log[t].weight=x; } break; }
    case 'export': exportData(); return;
    case 'datacopy': copyData(); return;
    case 'datapaste': pasteData(); return;
    case 'install': { const x=_inst; _inst=null; if(x){ x.prompt(); x.userChoice.then(()=>render(),()=>render()); } return; }
    case 'instgo': S.instSeen=1; S.tab='profile'; _jump='install'; break;
    case 'instno': S.instSeen=1; break;
    case 'reset': if(confirm('Effacer ton profil et tout ton suivi sur cet appareil ? Cette action est définitive.')){ try{ localStorage.removeItem(KEY); }catch(e){} S=DEF(); } break;
    default: return;
  }
  save(); render();
});
document.addEventListener('change',ev=>{
  const el=ev.target;
  if(el.id==='impFile'){ const f=el.files[0]; if(!f) return; const r=new FileReader(); r.onload=()=>{ try{ const s=JSON.parse(r.result); if(!restoreData(s)) throw 0; }catch(e){ alert('Ce fichier n\'est pas un export Keystone valide.'); } }; r.readAsText(f); return; }
  if(el.dataset.a&&(el.dataset.a.indexOf('gear|')===0||el.dataset.a.indexOf('start|')===0)){ const q=el.dataset.a.split('|'), o=q[0]==='gear'?S.gear:S.start; if(el.checked) o[q[1]]=1; else delete o[q[1]]; if(q[0]==='gear'&&gearAll()) S.start.gear=1; save(); render(); return; }
  if(el.dataset.a&&el.dataset.a.indexOf('supp|')===0){ const id=el.dataset.a.split('|')[1], D=S.day.supp=S.day.supp||{}; if(el.checked) D[id]=nowMin(); else delete D[id]; save(); render(); return; }
  if(el.dataset.a&&el.dataset.a.indexOf('urg|')===0){ const id=el.dataset.a.split('|')[1]; S.urg=S.urg||{}; if(el.checked) S.urg[id]=1; else delete S.urg[id]; save(); render(); return; }
  if(el.dataset.a&&el.dataset.a.indexOf('spice|')===0){ const id=el.dataset.a.slice(6); S.spice=S.spice||{}; if(el.checked) S.spice[id]=1; else delete S.spice[id]; save(); render(); return; }
  if(el.dataset.a&&el.dataset.a.indexOf('shop|')===0){ const id=el.dataset.a.split('|')[1]; if(el.checked) S.batch.checked[id]=1; else delete S.batch.checked[id]; if(S.batch.more) delete S.batch.more[id]; save(); render(); return; }
  if(el.dataset.mv){ if(_mvD) _mvD.cook=el.value; render(); return; }
  if(el.dataset.d){
    const k=el.dataset.d, v=el.type==='checkbox'?el.checked:NUMK[k]?numIn(k,el.value):el.value, d=S.ob.d;
    if(NUMK[k]) el.value=v.replace('.',',');
    if(k.indexOf('.')>0){ const ks=k.split('.'); d[ks[0]][ks[1]]=v; if(k==='sport.type'&&v&&!d.sport.n) d.sport.n=2; } else d[k]=(k==='batchDay')?+v:v;
    if(k==='bed'&&!d.fixedMeals) d.dinner='';
    if(k==='recalOn') d.recalTouched=true;
    if(k==='fixedMeals'&&v){ if(!d.lunch||!S.profile) d.lunch=K.lunchAuto(d.wake,d.bed,d.breakfast==='none'); if(!d.dinner) d.dinner=K.dinnerAuto(d.bed); }
    save(); if(el.tagName==='SELECT'||el.type==='checkbox') render(); else if(OB_STEPS[S.ob.step]!=='body') later(); return;   // « Toi » : bouton et aide déjà à jour, un rendu fermerait le clavier en passant au champ suivant
  }
  if(el.dataset.b){
    const k=el.dataset.b; let v=el.type==='checkbox'?el.checked:el.value;
    if(k==='sim'){ S.sim=v||null; }
    else if(k==='sporttype'){ const hab=S.profile.sport||{}; S.day.ctx.sport=v?{type:v,dur:(S.day.ctx.sport&&S.day.ctx.sport.dur)||hab.dur||60,int:(S.day.ctx.sport&&S.day.ctx.sport.int)||hab.int||'mod',time:(S.day.ctx.sport&&S.day.ctx.sport.time)||'18:00'}:null; }
    else if(k.indexOf('swap.')===0){ S.day.swap[k.slice(5)]=v; }
    else if(k.indexOf('log.')===0){ const t=today(); S.log[t]=S.log[t]||{}; const x=parseFloat(String(v).replace(',','.')); S.log[t][k.slice(4)]=isNaN(x)?null:x; }
    else { if(el.type==='time'&&!v) return; setPath(k,el.dataset.n?+v:v); if(k==='day.ctx.wakeTom') S.day.ctx.tomR=S.profile.recal?1:0; if(k==='day.ctx.wake'||k==='day.ctx.bedPrev'||(k==='day.ctx.bed'&&!S.profile.recal)) S.day.rhOk=1; }
    save(); if(el.tagName==='SELECT'||el.type==='checkbox') render(); else later();
  }
});
document.addEventListener('input',ev=>{
  const el=ev.target; if(el.id==='dataIn'){ const s=unpackData(el.value); if(s) restoreData(s,true); return; } if(el.id==='coachIn'){ _coachDraft=el.value; return; }
  if(el.dataset.w){ if(!S.weigh||S.weigh.d!==today()) S.weigh={d:today()}; S.weigh[el.dataset.w]=el.value; save(); const o=$('#wo-'+el.dataset.w); if(o) o.innerHTML=splitOut(K.batch(shownNext(),bOpt('next')),el.dataset.w,el.value); return; }
  if(!el.dataset.d||el.dataset.r||el.type==='checkbox'||el.tagName==='SELECT') return;
  S.ob.d[el.dataset.d]=NUMK[el.dataset.d]?numIn(el.dataset.d,el.value):el.value; save();
  if(OB_STEPS[S.ob.step]==='body'){ const ok=bodyOK(S.ob.d), b=$('#obNext'); if(b) b.disabled=!ok; const hnt=$('#bodyHint'); if(hnt) hnt.textContent=bodyHint(S.ob.d); }
});
document.addEventListener('toggle',ev=>{ const el=ev.target; if(el.dataset&&el.dataset.keep){ S[el.dataset.keep]=el.open; save(); } },true);
setInterval(()=>{ if(S.profile&&!S.ob.editing&&S.tab==='now'&&!document.querySelector('input:focus,select:focus,textarea:focus')&&!_coachBusy&&!_mt) render(); },30000);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) render(); });
suppImport();
coachSetup();
$('#logoTop').innerHTML=ARCH(66,2.4);
render();
if('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
/* mise à jour : version.json lu sans cache. À l'ouverture, la nouvelle version se charge seule ; en cours d'usage, un bandeau la propose. */
const _t0=Date.now();
function newer(a,b){ const x=String(a).split('.').map(Number), y=String(b).split('.').map(Number); for(let i=0;i<Math.max(x.length,y.length);i++){ const d=(x[i]||0)-(y[i]||0); if(d) return d>0; } return false; }
function applyUpdate(v){
  try{ sessionStorage.setItem('ks_upd',v); }catch(e){}
  const go=()=>location.replace(location.pathname+'?v='+encodeURIComponent(v));
  if(window.caches&&caches.keys) caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k)))).then(go,go); else go();
}
function checkUpdate(){
  if(location.protocol!=='https:') return;
  fetch('version.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{
    const v=j&&String(j.version||''); if(!v||!/^[0-9.]+$/.test(v)||!newer(v,VERSION)) return;
    let tried=null; try{ tried=sessionStorage.getItem('ks_upd'); }catch(e){}
    const typing=document.activeElement&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if(tried!==v && Date.now()-_t0<4000 && !typing){ applyUpdate(v); return; }
    if(!document.getElementById('updbar')){
      const b=document.createElement('div'); b.id='updbar';
      b.innerHTML='<span>Nouvelle version disponible · v'+v+'</span><button type="button">Mettre à jour</button>';
      b.querySelector('button').onclick=()=>applyUpdate(v); document.body.appendChild(b);
    }
  }).catch(()=>{});
}
checkUpdate(); document.addEventListener('visibilitychange',()=>{ if(!document.hidden) checkUpdate(); });
$('#verTop').textContent='v'+VERSION;
window.__KSU={get S(){return S;},render,compute,rollover};
})();

document.addEventListener('keydown',ev=>{ if(ev.key==='Escape'&&_cfgBlock){ _cfgBlock=null; render(); return; } if(ev.key==='Escape'&&_cfg){ _cfg=null; render(); return; } if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches&&ev.target.matches('tr[role=button][data-a]')){ ev.preventDefault(); ev.target.click(); } });
