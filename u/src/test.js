const KS=require('./engine.js');
const base={sex:'h',age:25,height:176,weight:87,goal:'perte',ref:80,pace:'cible',activity:'assis',wake:'08:40',bed:'00:40',lunch:'13:00',
 coverage:'both',breakfast:'ks',system:'focus',diet:'omni',allergies:[],dislikes:[],budget:'std',starchL:'quinoa',starchD:'sweetpotato',sport:{type:'raquette',dur:90,int:'mod'}};
const show=(p,dow)=>{const pl=KS.basePlan(p,dow);const t=KS.total(pl);
 const f=m=>m?(m.type==='ks'?m.items.map(i=>KS.FOODS[i.food].n.slice(0,14)+' '+i.g).join(' | ')+` => ${Math.round(m.mac.kcal)}/${Math.round(m.target.kcal)} kcal P${Math.round(m.mac.p)}/${Math.round(m.target.p)}`:m.type):'-';
 console.log('T',pl.T.kcal,'P',pl.T.p,'| tot',Math.round(t.kcal),'P',Math.round(t.p),'G',Math.round(t.g),'L',Math.round(t.l),'F',Math.round(t.f),'fat%',Math.round(t.l*9/t.kcal*100));
 console.log(' PD ',f(pl.pd));console.log(' DEJ',f(pl.dej));console.log(' DIN',f(pl.din));};
console.log('== JC (référence Gold A 2290)');show(base,3);show(base,0);
console.log(KS.week(base).map(s=>KS.DOW[s.dow]+':'+s.lunchProt+'/'+s.dinProt).join(' '));
let fails=0;const profs=[];
for(const sex of ['h','f'])for(const w of [50,65,87,120])for(const goal of ['perte','maintien','prise'])for(const sys of ['focus','equi','vari'])for(const diet of ['omni','pesc','vege'])for(const al of [[],['egg'],['milk','egg'],['nuts','gluten','fish']]){
 const p=Object.assign({},base,{sex,weight:w,height:sex==='f'?165:180,goal,ref:null,pace:'mod',system:sys,diet,allergies:al,activity:w>100?'actif':'assis'});
 if(KS.bmi(w,p.height)<18.5||(goal==='perte'&&KS.bmi(w,p.height)<21)) continue;
 p.ref=KS.suggestRef(p);profs.push(p);
 for(let d=0;d<7;d++){const pl=KS.basePlan(p,d);
  {const t=KS.total(pl);const ek=Math.abs(t.kcal-pl.T.kcal)/pl.T.kcal, rp=t.p/pl.T.p; if(!(ek<0.08)||!(rp>0.85&&rp<1.35)||isNaN(t.kcal)){fails++; if(fails<25)console.log('ECART',sex,w,p.height,goal,sys,diet,al.join('+'),KS.DOW[d],'kcal',Math.round(t.kcal),'/',pl.T.kcal,'P',Math.round(t.p),'/',pl.T.p,['pd','dej','din'].map(k=>pl[k]&&pl[k].items.map(i=>i.food+i.g).join(',')).join(' || '));}}
  const t=KS.total(pl);const fp=t.l*9/t.kcal; if(fp<0.2||fp>0.45){fails++;if(fails<25)console.log('FAT%',Math.round(fp*100),sex,w,goal,diet,al.join('+'));}
 }
 const b=KS.batch(p,{days:7,start:1,sessions:2}); if(!(b.cost>0)||b.boxes.length!==14-(sys==='vari'?1:0)){fails++;console.log('BATCH',b.cost,b.boxes.length);}
}
console.log('profils',profs.length,'écarts',fails);
const b=KS.batch(base,{days:7,start:1,sessions:3});
console.log(b.cook,b.prot,b.boost,b.cost,b.perDay,b.minutes);
console.log(KS.booster(base,KS.targets(base),{type:'raquette',dur:90,int:'mod',time:'16:00'},'13:00'));
console.log(KS.booster(base,KS.targets(base),{type:'endurance',dur:40,int:'low',time:'12:00'},'13:00'));
const sc=KS.schedule(base,{wake:'08:40',bed:'00:40'},{}, {}, 600);
console.log(Object.fromEntries(['pd','dej','snack','din'].map(k=>[k,KS.fm(sc[k])])),sc.snackRoom);
const p2=Object.assign({},base,{wake:'07:00',bed:'23:00',lunch:'12:30'});const s2=KS.schedule(p2,{wake:'07:00',bed:'23:00'},{}, {}, 600);
console.log(Object.fromEntries(['pd','dej','snack','din'].map(k=>[k,KS.fm(s2[k])])),s2.snackRoom);
