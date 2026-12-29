/* ============================================================
   KEYSTONE UNIVERSEL — moteur (pur, sans DOM)
   Entrée : un profil. Sortie : cibles, grammes, rotation, boosters, batch.
   Principe : socle fixe (structure de journée, logique batch, boosters par
   séance) · grammes recalculés pour chaque profil · substitutions dans des
   listes fermées, recalculées par le moteur.
============================================================ */
const KS = (function(){
"use strict";
const pm = s => { if(!s) return 0; const a=String(s).split(':').map(Number); return a[0]*60+(a[1]||0); };
const fm = m => { m=((Math.round(m)%1440)+1440)%1440; return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); };
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rnd=(x,s)=>Math.round(x/s)*s;
const M=(kcal,p,g,l,f)=>({kcal,p,g,l,f});
const DOW=['DIM','LUN','MAR','MER','JEU','VEN','SAM'];
const DOW_FR=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];

/* ---------- aliments : valeurs pour 100 g de la base indiquée ----------
   b = base de pesée : 'sec', 'cru', '' (tel quel) · y = poids cuit / poids de base
   eur = prix indicatif au kg (ordre de grandeur, grande surface France) · r = rayon */
const FOODS = {
  egg:{n:'Œufs',m:M(130,11.5,0.6,9.1,0),u:55,ul:'œuf',eur:6,r:'frais'},   // par 100 g d'œuf entier pesé avec coquille (55 g l'œuf moyen, ≈ 50 g mangés) : 3 œufs = 215 kcal, 19 g de protéines
  avocado:{n:'Avocat',m:M(160,2,2,14.7,6.5),u:140,ul:'avocat',eur:9,r:'fruits'},
  oil:{n:"Huile d'olive",m:M(900,0,0,100,0),eur:10,r:'epicerie'},
  almonds:{n:'Amandes nature',m:M(579,21,9,50,12),eur:14,r:'epicerie'},
  pumpkin:{n:'Graines de courge',m:M(560,30,5,46,6),eur:12,r:'epicerie'},
  bread:{n:'Pain au levain complet',m:M(240,9,44,2,7),eur:6,r:'epicerie'},
  breadgf:{n:'Pain sans gluten complet',m:M(250,5,45,5,5),eur:10,r:'epicerie'},
  whey:{n:'Whey isolate nature',m:M(370,87,3,1.5,0),eur:35,r:'epicerie'},
  pea:{n:'Protéine de pois nature',m:M(380,80,3,6,2),eur:28,r:'epicerie'},
  pmilk:{n:'Lait végétal non sucré',m:M(25,1.5,0.8,1.6,0.3),ml:1,eur:1.8,r:'epicerie'},
  banana:{n:'Banane',m:M(92,0.8,21,0.2,2.5),u:120,ul:'banane',eur:2.2,r:'fruits'},
  berries:{n:'Myrtilles (surgelées)',m:M(57,0.5,12,0.5,2.5),eur:9,r:'surgele'},
  flax:{n:'Graines de lin moulues',m:M(530,20,2,40,26),eur:7,r:'epicerie'},
  skyr:{n:'Skyr nature',m:M(63,11,4,0.2,0),eur:4.5,r:'frais'},
  soyyog:{n:'Yaourt de soja nature',m:M(50,4,2,2.3,0.5),eur:3.5,r:'frais'},
  tahini:{n:'Purée de sésame (tahini)',m:M(600,18,10,54,9),eur:12,r:'epicerie'},
  oats:{n:"Flocons d'avoine",m:M(372,13,59,7,10),eur:2.5,r:'epicerie'},
  cottage:{n:'Cottage cheese',m:M(98,11,3.4,4.3,0),eur:7,r:'frais'},
  rye:{n:'Pain de seigle complet',m:M(210,6.5,38,1.5,8),eur:5,r:'epicerie'},
  walnuts:{n:'Cerneaux de noix',m:M(654,15,7,65,6.7),eur:20,r:'epicerie'},
  mveg:{n:'Épinards et poivron (surgelés)',m:M(25,2.2,3,0.3,2.2),eur:4,r:'surgele'},
  apple:{n:'Pomme',m:M(53,0.3,12,0.2,2.4),u:150,ul:'pomme',eur:2.8,r:'fruits'},
  lentils:{n:'Lentilles vertes',m:M(328,25,45,1.2,16),b:'sec',y:2.5,eur:4.5,r:'epicerie'},
  chickpeas:{n:'Pois chiches (bocal, égouttés)',m:M(130,7,16,2.5,6),eur:4,r:'epicerie'},
  quinoa:{n:'Quinoa',m:M(357,13.5,58,6,7),b:'sec',y:3,eur:8,r:'epicerie'},
  brownrice:{n:'Riz complet',m:M(350,7.5,72,2.8,3.5),b:'sec',y:2.6,eur:3,r:'epicerie'},
  basmati:{n:'Riz basmati',m:M(350,8,77,1,1.5),b:'sec',y:3,eur:3.5,r:'epicerie'},
  wwpasta:{n:'Pâtes complètes',m:M(348,13,64,2.5,8),b:'sec',y:2.3,eur:3,r:'epicerie',gluten:1},
  bulgur:{n:'Boulgour',m:M(342,12,63,1.3,12),b:'sec',y:2.8,eur:3.5,r:'epicerie',gluten:1},
  sweetpotato:{n:'Patate douce',m:M(75,1.3,15.8,0.2,2),b:'cru',y:1/1.2,eur:3,r:'fruits'},
  potato:{n:'Pomme de terre',m:M(70,1.7,14.8,0.1,1.6),b:'cru',y:1/1.15,eur:1.8,r:'fruits'},
  zucchini:{n:'Courgettes',m:M(18,1,2,0.3,1),b:'cru',y:1,eur:3,r:'fruits'},
  broccoli:{n:'Brocoli',m:M(30,2.8,2.5,0.4,2.8),b:'cru',y:1,eur:3.5,r:'fruits'},
  greenbeans:{n:'Haricots verts (surgelés)',m:M(28,1.9,3.5,0.2,3.2),b:'cru',y:1,eur:3,r:'surgele'},
  greens:{n:'Jeunes pousses / salade',m:M(20,2,2,0,2),eur:12,r:'fruits'},
  cucumber:{n:'Concombre',m:M(15,0.5,2.5,0,0.5),u:300,ul:'concombre',eur:3,r:'fruits'},
  carrot:{n:'Carottes',m:M(40,1,7,0,3),eur:1.6,r:'fruits'},
  olives:{n:'Olives vertes (faible sel)',m:M(150,0,0,15,2.5),eur:10,r:'epicerie'},
  chicken:{n:'Filet de poulet',m:M(117,25,0,2.5,0),b:'cru',eur:13,r:'viande'},
  turkey:{n:'Filet de dinde',m:M(106,22.4,0,1.8,0),b:'cru',eur:12.5,r:'viande'},
  cod:{n:'Colin / cabillaud (surgelé)',m:M(80,18,0,1,0),b:'cru',eur:14,r:'surgele'},
  salmon:{n:'Pavé de saumon',m:M(181,21.9,0,10.6,0),b:'cru',eur:26,r:'viande'},
  beef:{n:'Steak haché bœuf 5 %',m:M(125,21,0,5,0),b:'cru',eur:13,r:'viande'},
  mackerel:{n:'Maquereau au naturel (boîte, égoutté)',m:M(200,21,0,13,0),eur:13,r:'epicerie'},
  sardine:{n:'Sardines (boîte, égouttées)',m:M(190,23,0,11,0),eur:12,r:'epicerie'},
  tuna:{n:'Thon au naturel (boîte, égoutté)',m:M(110,25,0,1,0),eur:16,r:'epicerie'},
  shrimp:{n:'Crevettes cuites décortiquées',m:M(95,21,0.5,1,0),eur:22,r:'viande'},
  pork:{n:'Filet mignon de porc',m:M(120,22,0,3.5,0),b:'cru',eur:12,r:'viande'},
  tofu:{n:'Tofu ferme nature',m:M(140,15,2,8.5,1),eur:8,r:'frais'},
  tempeh:{n:'Tempeh',m:M(190,19,7,10,5),eur:14,r:'frais'},
  seitan:{n:'Seitan',m:M(125,24,5,2,1),eur:15,r:'frais'}
};
/* ---------- protéines : listes fermées de substitution ---------- */
const PROT = {
  chicken:{em:'',t:['meat'],lunch:1,dinner:1,cook:'aplati à 1,5 cm · poêle à feu moyen-vif, 3–4 min par face · cuit à cœur',keep:'frais 2 j, sinon congélateur'},
  turkey:{em:'',t:['meat'],lunch:1,dinner:1,cook:'aplatie à 1,5 cm · poêle à feu moyen-vif, 3–4 min par face · cuite à cœur',keep:'fraîche 2 j, sinon congélateur'},
  tuna:{em:'',t:['fish'],lunch:1,dinner:0,cook:'aucune cuisson · égoutter',keep:'placard'},
  cod:{em:'',t:['fish'],lunch:0,dinner:1,cook:'décongelé la veille · four 200 °C en papillote + citron 12 min, ou poêle bien chaude à feu moyen, 3–4 min par face (poisson épongé)',keep:'congélateur'},
  salmon:{em:'',t:['fish','fatty','premium'],lunch:0,dinner:1,cook:'four 200 °C 12–14 min (papillote) ou poêle à feu moyen, côté peau 3–4 min + chair 2–3 min',keep:'frais, à manger sous 24–48 h'},
  mackerel:{em:'',t:['fish','fatty'],lunch:0,dinner:1,cook:'aucune cuisson · égoutter, citron',keep:'placard'},
  sardine:{em:'',t:['fish','fatty'],lunch:0,dinner:1,cook:'aucune cuisson · égoutter, citron',keep:'placard'},
  beef:{em:'',t:['meat','red'],lunch:0,dinner:1,cook:'poêle à feu moyen-vif, 4–5 min par face, sans décongeler · cuit à cœur',keep:'congélateur'},
  pork:{em:'',t:['meat','pork'],lunch:0,dinner:1,cook:'médaillons 2 cm · poêle à feu moyen-vif, 3–4 min par face · cuit à cœur',keep:'frais 2 j, sinon congélateur'},
  shrimp:{em:'',t:['shell','premium'],lunch:1,dinner:1,cook:'déjà cuites · 1 min à la poêle à feu moyen, ou froides',keep:'frais 2 j, sinon congélateur'},
  egg:{em:'',t:['egg'],lunch:1,dinner:1,cook:'midi : œufs durs 9–10 min (se font au batch) · soir : omelette à feu moyen, 2–3 min',keep:'frigo'},
  tofu:{em:'',t:['veg','soy'],lunch:1,dinner:1,cook:'pressé 5 min, dés · poêle à feu moyen-vif, 6–8 min, en remuant',keep:'frigo'},
  tempeh:{em:'',t:['veg','soy','premium'],lunch:1,dinner:1,cook:'tranches · poêle à feu moyen, 3 min par face',keep:'frigo'},
  seitan:{em:'',t:['veg','gluten'],lunch:1,dinner:1,cook:'tranches · poêle à feu moyen, 2–3 min par face',keep:'frigo'}
};
/* classements : du plus au moins adapté à l'objectif (énergie stable, digestion légère le midi, récupération et sommeil le soir) */
const ORDER_L=['chicken','turkey','tuna','shrimp','tofu','tempeh','egg','seitan'];
const ORDER_D=['salmon','cod','turkey','beef','chicken','shrimp','mackerel','sardine','pork','egg','tofu','tempeh','seitan'];
const PROT_ORDER=ORDER_L.concat(ORDER_D.filter(x=>ORDER_L.indexOf(x)<0));
const PROT_NOTE={
  chicken:'Maigre, digeste, goût neutre, facile à cuire en série.',
  turkey:'Équivalente au poulet, un peu plus sèche. Bonne alternance.',
  tuna:'Aucune cuisson. 3 midis par semaine au plus, c\'est un poisson prédateur (mercure) : jamais deux jours de suite, et une autre protéine les autres midis.',
  shrimp:'Maigres, riches en iode. Plus chères, se gardent moins longtemps.',
  egg:'Pratiques et complets. Déjà présents le matin, plus gras.',
  tofu:'La meilleure option végétale au quotidien : protéines complètes, calcium s\'il est coagulé au calcium.',
  tempeh:'Fermenté, plus de protéines et de fibres que le tofu. Plus cher, goût marqué.',
  seitan:'Très riche en protéines, maigre. Contient du gluten, pauvre en lysine : les lentilles complètent.',
  salmon:'Le poisson gras de la semaine : oméga-3, vitamine D. Une fois par semaine suffit.',
  cod:'Poisson blanc très maigre, iode. Demande un peu plus d\'huile au service.',
  beef:'Fer et zinc très bien absorbés. Deux fois par semaine au plus.',
  mackerel:'Poisson gras en boîte : oméga-3 à petit prix, aucune cuisson. Remplace le saumon, ne s\'y ajoute pas.',
  sardine:'Poisson gras en boîte : oméga-3 et calcium, aucune cuisson. Remplace le saumon, ne s\'y ajoute pas.',
  pork:'Maigre en filet mignon, riche en vitamine B1. Bonne alternance.'
};
const STARCH_L=['quinoa','bulgur','wwpasta','brownrice','basmati'];   // du plus au moins pertinent pour une énergie stable
const STARCH_D=['sweetpotato','potato','basmati'];   // jamais le féculent du midi : pas deux fois le même dans la journée
const VEGS=['zucchini','broccoli','greenbeans'];
const SAUCES=['aneth + citron','curry doux + citron','paprika doux + persil'];
const SYSTEMS={
  focus:{n:'Focus',em:'',tag:'Conseillé · zéro décision',d:'Une seule protéine le midi, relevée d\'épices différentes chaque jour. Rotation courte le soir, mêmes bases toute la semaine. Le plus simple à cuisiner et à suivre.',lunch:1,din:2,veg:1},
  equi:{n:'Équilibre',em:'',tag:'Si tu te lasses vite',d:'2 protéines le midi, un jour sur deux, rotation plus large le soir, 2 légumes et 2 sauces en alternance.',lunch:2,din:3,veg:2},
  vari:{n:'Variété',em:'',tag:'Anti-monotonie',d:'3 protéines le midi qui tournent chaque jour, bases et légumes qui alternent, 1 repas libre cadré le samedi soir.',lunch:3,din:5,veg:3}
};
const PAF={assis:1.3,actif:1.45,physique:1.6};
const PACE={cible:{n:'Progressif',d:'Tu manges comme la personne que tu vises. Portions pleines, énergie stable, aucune sensation de régime.'},mod:{n:'Modéré',d:'Un déficit modéré sous ta dépense actuelle. Résultat plus rapide, féculents un peu réduits.',k:0.10},sout:{n:'Soutenu',d:'Un déficit marqué. Plus rapide, plus exigeant.',k:0.18}};
const MET={natation:{low:4.5,mod:6,high:9},endurance:{low:4.5,mod:7,high:9.5},raquette:{low:4.5,mod:6.5,high:8.5},collectif:{low:5,mod:7,high:9},muscu:{low:3,mod:4.5,high:6},marche:{low:3,mod:4,high:5}};
const SPORT_FR={natation:'Natation',endurance:'Endurance (course, vélo, rameur)',raquette:'Raquette (tennis, padel)',collectif:'Sport collectif',muscu:'Musculation',marche:'Marche / rando'};
const INT_FR={low:'faible',mod:'modérée',high:'forte'};

/* ---------- utilitaires macros ---------- */
function mac(food,g){ const f=FOODS[food].m,k=g/100; return {kcal:f.kcal*k,p:f.p*k,g:f.g*k,l:f.l*k,f:f.f*k}; }
function add(a,b){ return {kcal:a.kcal+b.kcal,p:a.p+b.p,g:a.g+b.g,l:a.l+b.l,f:a.f+b.f}; }
const Z=()=>({kcal:0,p:0,g:0,l:0,f:0});
function sum(items){ return items.reduce((s,i)=>add(s,mac(i.food,i.g)),Z()); }
function has(p,a){ return (p.allergies||[]).indexOf(a)>=0; }

/* ---------- cibles ---------- */
function bmi(w,hcm){ const h=hcm/100; return w/(h*h); }
function suggestRef(p){
  const h=p.height/100, b=bmi(p.weight,p.height);
  if(p.goal==='perte') return Math.round(Math.max(25*h*h, p.weight*0.88, 18.5*h*h));
  if(p.goal==='prise') return Math.round(p.weight*1.05);
  return Math.round(p.weight);
}
function bmr(p,w){ return 10*w+6.25*p.height-5*p.age+(p.sex==='f'?-161:5); }
function targets(p){
  const paf=PAF[p.activity]||1.3;
  const ref=p.goal==='maintien'?p.weight:(p.ref||suggestRef(p));
  const tdeeNow=bmr(p,p.weight)*paf, tdeeRef=bmr(p,ref)*paf;
  let T, why;
  if(p.goal==='perte'){
    const pace=p.pace||'mod';
    if(pace==='cible'){ T=tdeeRef; why='dépense de ton poids visé ('+ref+' kg)'; }
    else { T=tdeeNow*(1-PACE[pace].k); why='dépense actuelle, déficit '+PACE[pace].n.toLowerCase(); }
    T=Math.min(T,tdeeNow);
  } else if(p.goal==='prise'){ T=tdeeNow*1.08; why='dépense actuelle, léger surplus'; }
  else { T=tdeeNow; why='dépense actuelle (maintien)'; }
  const floor=Math.max(p.sex==='f'?1300:1600, tdeeNow*0.75);
  let floored=false;
  T+= (p.kcalAdj||0);
  if(T<floor){ T=floor; floored=true; }
  T=rnd(T,10);
  const gkg=p.goal==='maintien'?1.8:2.0;
  let P=Math.round(gkg*ref);
  P=Math.min(P, Math.round(T*0.35/4));
  return {kcal:T, p:P, gkg, ref, tdeeNow:Math.round(tdeeNow), tdeeRef:Math.round(tdeeRef), bmr:Math.round(bmr(p,p.weight)), why, floored, delta:Math.round(T-tdeeNow)};
}
/* parts de la journée par repas : [énergie, protéines] */
function shares(p){
  if(p.breakfast==='none') return {pd:[0,0],dej:[0.52,0.52],din:[0.48,0.48]};
  return {pd:[0.38,0.33],dej:[0.31,0.35],din:[0.31,0.32]};
}

/* ---------- solveur : recherche sur grille (≤ 3 variables) ---------- */
/* ---------- repas : gabarit de référence mis à l'échelle ----------
   Chaque repas part d'un gabarit fixe (les quantités de la journée de référence).
   Deux facteurs par profil : ep (protéines) et f (énergie : légumineuses, féculents, pain, oléagineux, huile).
   Le profil de référence donne ep = f = 1, donc exactement le gabarit. Aucun aliment ne sert de variable résiduelle. */
const GA_LUNCH={chicken:120}, GA_DIN={salmon:160,cod:200,beef:200,turkey:170};
function protRef(id,meal){
  const ga=meal==='dej'?GA_LUNCH:GA_DIN; if(ga[id]) return ga[id];
  if(id==='egg') return meal==='dej'?165:220;      // 3 œufs le midi, 4 le soir : même énergie que la protéine de référence, huile comprise
  const need=meal==='dej'?30:38, st=10;
  return Math.max(st,rnd(need/FOODS[id].m.p*100,st));
}
function starchRef(id,meal){ const f=FOODS[id], k=meal==='dej'?143:225; return rnd(k/f.m.kcal*100,f.b==='cru'?12:5); }
const E=(food,g,role,step,min,max)=>({food,g,role,step,min,max});
/* petits-déjeuners en rotation (v1.96) : 4 formules dans l'enveloppe du Keystone (≈ 850-880 kcal, ≥ 50 g de protéines au profil de référence),
   calées le 21 déc. (fiche TickTick « plusieurs petits déjeuners en rotation hebdomadaire »). On change de formule une fois par batch, jamais au jour. */
const PD_FORMS={A:{n:'Keystone',d:'Œufs, pain au levain, avocat, amandes, et le smoothie',min:12},
  C:{n:'Muffins d\'œufs aux légumes',d:'Cuits pendant le batch, réchauffés 1 min : pain, avocat, skyr, une pomme',min:2,batch:1},
  B:{n:'Bol skyr, avoine et fruits rouges',d:'Préparé la veille au soir en bocal, rien à cuire',min:1},
  D:{n:'Salé nordique',d:'Pain de seigle, cottage, œufs, crudités, et un petit smoothie',min:5}};
const PD_ROT={focus:['A'],equi:['A','C'],vari:['A','C','B','D']};
function pdFormOK(f,p){ if(f==='A') return true; if(has(p,'milk')) return false; if((f==='C'||f==='D')&&has(p,'egg')) return false; return true; }
/* v1.98 : en Équilibre et Variété, la formule alterne jour après jour dans le batch (décidée une fois, au batch) ; pdF = formule du 1er jour, pdS = jour de début du batch */
/* v1.99 : un petit-déjeuner échangé dans le configurateur (rot.P, par jour) passe avant la rotation du système */
function pdForm(p,dow){ const o=dow!=null&&p.rot&&p.rot.P&&p.rot.P[dow]; return o&&PD_FORMS[o]&&pdFormOK(o,p)?o:pdBase(p,dow); }
function pdBase(p,dow){ if(p.pdSame&&dow!=null&&dow===(p.pdS==null?1:p.pdS)) return 'A';   /* premier jour mangé le jour de la cuisine (v2.17) : ce matin-là, le batch n'est pas encore prêt, formule minute */
  const r=(PD_ROT[p.system]||PD_ROT.focus).filter(f=>pdFormOK(f,p)); if(!r.length) return 'A'; const f0=pdFormOK(p.pdF||'A',p)&&r.indexOf(p.pdF||'A')>=0?(p.pdF||'A'):r[0]; if(dow==null||r.length<2) return f0; const k=((dow-(p.pdS==null?1:p.pdS))%7+7)%7; return r[(r.indexOf(f0)+k)%r.length]; }
/* formule de la semaine : n = numéro du batch, compté par le programme ; une formule impossible pour le profil passe son tour */
function pdRot(p,n){ const r=(PD_ROT[p.system]||PD_ROT.focus).filter(f=>pdFormOK(f,p)); return r.length?r[((n%r.length)+r.length)%r.length]:'A'; }
function tplPd(p,dow){
  if(p.breakfast==='none'||p.breakfast==='own') return null;
  const nut=has(p,'nuts')?'pumpkin':'almonds', powder=has(p,'milk')?'pea':'whey', bread=has(p,'gluten')?'breadgf':'bread';
  const fm=pdForm(p,dow);
  if(fm==='B') return {kind:'bol',fix:[{food:'berries',g:100,role:'fix'},{food:'flax',g:15,role:'fix'}],prot:[E('skyr',350,'prot',50,200,550)],
    en:[E('oats',50,'starch',10,30,120),E(nut,30,'fat',5,10,45)].concat(has(p,'nuts')?[]:[E('walnuts',25,'fat',5,10,40)])};
  if(fm==='C') return {kind:'muffins',fix:[{food:'mveg',g:100,role:'fix'},{food:'avocado',g:70,role:'fat'},{food:'apple',g:150,role:'fix'}],
    prot:[E('egg',220,'prot',55,110,330),E('skyr',150,'prot',50,100,300)],en:[E(bread,60,'starch',10,30,150),E(nut,20,'fat',5,10,45)]};
  if(fm==='D') return {kind:'nordique',fix:[{food:'cucumber',g:100,role:'fix'},{food:'pmilk',g:200,role:'fix'},{food:'berries',g:100,role:'fix'},{food:'flax',g:10,role:'fix'}],
    prot:[E('cottage',200,'prot',50,100,400),E('egg',110,'prot',55,55,220),E(powder,15,'prot',5,10,30)],en:[E(has(p,'gluten')?'breadgf':'rye',70,'starch',10,35,150),E(has(p,'nuts')?'pumpkin':'walnuts',25,'fat',5,10,40)]};
  const common=[{food:'berries',g:100,role:'fix'},{food:'banana',g:60,role:'fix'},{food:'flax',g:10,role:'fix'}];
  if(!has(p,'egg')){
    const fat=(p.pdFat==='huile')?{food:'oil',g:10,role:'fat'}:{food:'avocado',g:70,role:'fat'};
    return {kind:'oeufs',fix:[{food:'pmilk',g:200,role:'fix'},fat].concat(common),
      prot:[E('egg',165,'prot',55,110,275),E(powder,30,'prot',5,15,45)], en:[E(bread,50,'starch',25,25,150),E(nut,20,'fat',5,10,45)]};
  }
  if(!has(p,'milk')) return {kind:'skyr',fix:common.concat([{food:'avocado',g:70,role:'fat'}]),prot:[E('skyr',300,'prot',50,200,500)],en:[E('oats',70,'starch',10,30,160),E(nut,30,'fat',5,10,45)]};
  return {kind:'porridge',fix:[{food:'pmilk',g:250,role:'fix'},{food:'avocado',g:70,role:'fat'}].concat(common),prot:[E('pea',40,'prot',5,25,60)],en:[E('oats',70,'starch',10,30,160),E(nut,30,'fat',5,10,45)]};
}
function tplDej(p,slot){
  if(p.coverage==='soir'||!slot.lunchProt) return null;
  const pr=slot.lunchProt, st=slot.lunchStarch, eg=pr==='egg';
  return {fix:[{food:'greens',g:50,role:'veg'},{food:'cucumber',g:100,role:'veg'},{food:'carrot',g:100,role:'veg'},{food:'olives',g:20,role:'fix'}],
    prot:[E(pr,protRef(pr,'dej'),'prot',eg?55:10,eg?110:60,eg?330:260)],
    en:[E('lentils',80,'legume',10,40,90),E(st,starchRef(st,'dej'),'starch',5,15,130),E('oil',has(p,'egg')?10:5,'fat',5,5,20)]};
}
function sauceItem(p){
  if(!has(p,'milk')) return {food:'skyr',g:100,role:'sauce'};
  if(!has(p,'soy')) return {food:'soyyog',g:100,role:'sauce'};
  if(!has(p,'sesame')) return {food:'tahini',g:10,role:'sauce'};
  return {food:'avocado',g:35,role:'sauce'};   // ni lait, ni soja, ni sésame : avocat écrasé, même énergie que le tahini
}
function tplDin(p,slot){
  if(p.coverage==='midi'||slot.free||!slot.dinProt) return null;
  const pr=slot.dinProt, st=slot.dinStarch, eg=pr==='egg', cru=FOODS[st].b==='cru';
  const rich=PROT[pr].t.indexOf('fatty')>=0 || pr==='beef', vrich=pr==='egg' || pr==='tofu' || pr==='tempeh';
  return {fix:[{food:slot.veg,g:200,role:'veg'},sauceItem(p)],
    prot:[E(pr,protRef(pr,'din'),'prot',eg?55:10,eg?110:80,eg?385:300)],
    en:[E(st,starchRef(st,'din'),'starch',cru?12:5,cru?96:20,cru?720:150),E('oil',vrich?5:(rich?10:20),'fat',5,5,30)]};
}
function tplBuild(t,ep,f){
  const sc=(i,k)=>({food:i.food,g:clamp(rnd(i.g*k,i.step),i.min,i.max),role:i.role});
  return t.fix.concat(t.prot.map(i=>sc(i,ep)),t.en.map(i=>sc(i,f)));
}
const raw=l=>sum(l.map(i=>({food:i.food,g:i.g})));
/* sommes de la semaine (repas couverts) : fixe, protéines, énergie, et part des cibles couverte */
function weekSums(p,W){
  const sh=shares(p), o={A:Z(),B:Z(),C:Z(),sk:0,sp:0};
  for(let d=0;d<7;d++){
    [[tplPd(p,d),sh.pd],[tplDej(p,W[d]),sh.dej],[tplDin(p,W[d]),sh.din]].forEach(x=>{
      if(!x[0]) return;
      o.A=add(o.A,raw(x[0].fix)); o.B=add(o.B,raw(x[0].prot)); o.C=add(o.C,raw(x[0].en)); o.sk+=x[1][0]; o.sp+=x[1][1];
    });
  }
  return o;
}
const REFP={sex:'h',age:29,height:176,weight:87,ref:80,goal:'perte',pace:'cible',activity:'assis',system:'focus',breakfast:'ks',coverage:'both',allergies:[],diet:'omni'};
let _cal=null;
function calib(){
  if(_cal) return _cal;
  const T=targets(REFP), s=weekSums(REFP,week(REFP));   // REFP est en système Focus
  _cal={k:(s.A.kcal+s.B.kcal+s.C.kcal)/(7*T.kcal), p:(s.A.p+s.B.p+s.C.p)/(7*T.p)};
  return _cal;
}
const _fc={};
function factors(p){
  const key=JSON.stringify(p); if(_fc[key]) return _fc[key];
  const T=targets(p), W=week(Object.assign({},p,{system:'focus'})), s=weekSums(p,W), c=calib();   // bases calées sur la rotation Focus : elles ne dépendent pas du système choisi
  if(!s.sk) return (_fc[key]={ep:1,f:1});
  const Tk=c.k*T.kcal*s.sk, Tp=c.p*T.p*s.sp;
  const det=s.B.kcal*s.C.p-s.B.p*s.C.kcal;
  let ep=Math.abs(det)>1e-6?((Tk-s.A.kcal)*s.C.p-(Tp-s.A.p)*s.C.kcal)/det:1;
  ep=clamp(ep,0.75,1.6);
  const fOf=e=>(Tk-s.A.kcal-e*s.B.kcal)/Math.max(s.C.kcal,1);
  let f=fOf(ep);
  /* l'énergie prime : si les féculents tombaient trop bas (ou trop haut), on lâche du lest sur les protéines */
  if(f<0.6){
    const epE=(Tk-s.A.kcal-0.6*s.C.kcal)/Math.max(s.B.kcal,1);                 // protéines qui laisseraient les bases à 60 %
    const epP=(T.p*s.sp-s.A.p-0.55*s.C.p)/Math.max(s.B.p,1);                   // protéines nécessaires pour tenir la cible du profil
    const epF=(Tk-s.A.kcal-0.5*s.C.kcal)/Math.max(s.B.kcal,1);                 // au-delà, les bases passeraient sous 50 % : l'énergie reprend la main
    ep=clamp(Math.max(epE,Math.min(epP,ep,epF)),0.6,1.6); f=fOf(ep);
  }
  else if(f>2.2){ ep=clamp((Tk-s.A.kcal-2.2*s.C.kcal)/Math.max(s.B.kcal,1),0.75,1.6); f=fOf(ep); }
  f=clamp(f,0.4,2.8);
  /* arrondis et bornes : on recale f sur l'énergie réellement servie (3 passes) */
  const sh=shares(p);
  for(let it=0;it<5;it++){
    let got=0, en=0;
    for(let d=0;d<7;d++) [tplPd(p,d),tplDej(p,W[d]),tplDin(p,W[d])].forEach(t=>{ if(!t) return;
      const items=tplBuild(t,ep,f); got+=sum(items).kcal; en+=sum(items.filter(i=>t.en.some(e=>e.food===i.food&&e.role===i.role))).kcal; });
    const diff=Tk-got; if(Math.abs(diff)<0.012*Tk||en<1) break;
    f=clamp(f*(1+diff/en),0.4,2.8);
  }
  /* gros mangeurs : au-delà de FCAP, on ne gonfle plus les assiettes. Le surplus devient une collation comptée (4e prise). */
  let col=0;
  if(f>FCAP){
    let got=0;
    for(let d=0;d<7;d++) [tplPd(p,d),tplDej(p,W[d]),tplDin(p,W[d])].forEach(t=>{ if(t) got+=sum(tplBuild(t,ep,FCAP)).kcal; });
    const miss=rnd((Tk-got)/7,10);
    if(miss>=200){ f=FCAP; col=miss; }
  }
  return (_fc[key]={ep,f,col});
}
const FCAP=1.8;
/* collation comptée : bol de skyr (ou yaourt de soja), banane, flocons d'avoine, oléagineux, à l'échelle de l'énergie manquante */
function collation(p,kcal){
  if(!kcal) return null;
  const nut=has(p,'nuts')?'pumpkin':'almonds';
  const items=[has(p,'milk')?{food:'soyyog',g:200,role:'prot'}:{food:'skyr',g:200,role:'prot'},{food:'banana',g:120,role:'fix'}];
  let rem=kcal-sum(items).kcal;
  if(rem>60){ const o=clamp(rnd(rem*0.62/FOODS.oats.m.kcal*100,10),20,120); items.push({food:'oats',g:o,role:'starch'}); rem-=mac('oats',o).kcal; }
  if(rem>40){ items.push({food:nut,g:clamp(rnd(rem/FOODS[nut].m.kcal*100,5),10,50),role:'fat'}); }
  const m=sum(items);
  return {type:'ks',kind:'col',items,mac:m,target:{kcal:m.kcal,p:m.p}};
}
function ownMeal(T,sh,type){ const tk=T.kcal*sh[0], tp=T.p*sh[1]; return {type:type||'own',items:[],mac:{kcal:tk,p:tp,g:0,l:0,f:0},target:{kcal:tk,p:tp}}; }
function mealOf(t,F,extra){ const items=tplBuild(t,F.ep,F.f), m=sum(items); return Object.assign({type:'ks',items,mac:m,target:{kcal:m.kcal,p:m.p}},extra||{}); }
/* format vendu en magasin : si la tranche déclarée par l'utilisateur reste proche de sa portion, le repas s'y cale plutôt que de faire couper */
/* poids des pièces vendues en magasin, relevés sur fiches produit le 20 déc. 2026 (fiche 10). Saumon : pavés en paquet de 125, 140 ou 150 g selon l'enseigne ; l'utilisateur peut indiquer le sien (ou sa portion sur mesure chez le poissonnier). */
const CUT_UNIT={beef:[100,125,130],salmon:[150,140,125],cod:[100],turkey:[120],shrimp:[100,150,200],tuna:[140],sardine:[95],tofu:[200,125],tempeh:[170,200],seitan:[160,85]};
const CUT_STD={chicken:150};   // format le plus courant en magasin : deux escalopes de 150 g par barquette
function cutFit(meal,p){ const c=Object.assign({},CUT_STD,p.cut); if(!meal||meal.type!=='ks') return meal; let hit=false;
  /* un format par défaut ne s'applique que s'il pèse peu dans la journée ; un format déclaré par l'utilisateur garde toute la marge */
  const room=targets(p).kcal*0.025, light=(i,t)=>t<=i.g||(t-i.g)/100*FOODS[i.food].m.kcal<=room, own=f=>p.cut&&p.cut[f]!=null;
  const items=meal.items.map(i=>{ if(i.role!=='prot') return i; const w=+c[i.food]||0;
    if(w&&!CUT_UNIT[i.food]&&w>=i.g*0.85&&w<=i.g*1.3&&(own(i.food)||light(i,w))){ if(w===i.g) return i; hit=true; return Object.assign({},i,{g:w,cutFrom:i.g}); }
    const U=CUT_UNIT[i.food]?(w?[w]:CUT_UNIT[i.food]):null; if(U&&(w||c[i.food]==null)){ let best=null; U.forEach(u=>{ for(let n=1;n<=4;n++){ const t=n*u; if(t>=i.g*0.85&&t<=i.g*1.3&&(w||light(i,t))){ const d=Math.abs(t-i.g); if(!best||d<best.d) best={d,n,u,t}; } } });
      if(best){ if(best.t!==i.g) hit=true; return Object.assign({},i,{g:best.t,units:{n:best.n,u:best.u}},best.t!==i.g?{cutFrom:i.g}:{}); } }
    return i; });
  if(!hit) return items.some(i=>i.units)?Object.assign({},meal,{items}):meal; const m=sum(items); return Object.assign({},meal,{items,mac:m,target:{kcal:m.kcal,p:m.p}}); }
function breakfast(p,T,F,dow){
  if(p.breakfast==='none') return null;
  if(p.breakfast==='own') return ownMeal(T,shares(p).pd);
  const t=tplPd(p,dow); return mealOf(t,F||factors(p),{kind:t.kind});
}
function lunch(p,T,slot,F){
  const t=tplDej(p,slot); if(!t) return ownMeal(T,shares(p).dej);
  return cutFit(mealOf(t,F||factors(p),{prot:slot.lunchProt,starch:slot.lunchStarch}),p);
}
function dinner(p,T,slot,F){
  const t=tplDin(p,slot); if(!t) return ownMeal(T,shares(p).din,(slot.free&&p.coverage!=='midi')?'free':'own');
  return cutFit(mealOf(t,F||factors(p),{prot:slot.dinProt,starch:slot.dinStarch,veg:slot.veg,sauce:sauceFor(slot.dinProt,slot.pos||0,(SYSTEMS[p.system]||SYSTEMS.focus).veg)}),p);
}
/* variantes du dîner : allégé (féculent × 0,6, huile ≤ 10 g) · minimal (protéine × 0,6 + légumes) */
function lighten(meal,mode){
  if(!meal||meal.type!=='ks') return meal;
  let items;
  if(mode==='light') items=meal.items.map(i=> i.role==='starch'?Object.assign({},i,{g:scaleStep(i,0.6)}): i.role==='fat'?Object.assign({},i,{g:Math.min(i.g,10)}):i);
  else items=meal.items.filter(i=>i.role==='prot'||i.role==='veg').map(i=> i.role==='prot'?Object.assign({},i,{g:scaleStep(i,0.6)}):i);
  return Object.assign({},meal,{items,mac:sum(items),mode});
}
function scaleStep(i,k){ const st=i.food==='egg'?55:(FOODS[i.food].b==='cru'&&i.role==='starch'?12:(i.role==='starch'?5:10)); return Math.max(st,rnd(i.g*k,st)); }
const SNACK_STD=p=>[{food:'apple',g:75,role:'fix'},{food:has(p,'nuts')?'pumpkin':'almonds',g:6,role:'fix'}];
const SNACK_SPORT=p=>[{food:'apple',g:150,role:'fix'},{food:has(p,'nuts')?'pumpkin':'almonds',g:12,role:'fix'}];
function bridge(p){ const it=(has(p,'milk')?[{food:'soyyog',g:200,role:'prot'}]:[{food:'skyr',g:150,role:'prot'}]).concat(SNACK_SPORT(p)); return {items:it,mac:sum(it)}; }

/* ---------- rotation de la semaine ---------- */
function dietOK(id,p){
  const t=PROT[id].t, d=p.diet||'omni';
  if((p.dislikes||[]).indexOf(id)>=0) return false;
  if(d==='noporc' && t.indexOf('pork')>=0) return false;
  if(d==='pesc' && t.indexOf('meat')>=0) return false;
  if(d==='vege' && (t.indexOf('meat')>=0||t.indexOf('fish')>=0||t.indexOf('shell')>=0)) return false;
  if(has(p,'fish') && t.indexOf('fish')>=0) return false;
  if(has(p,'shell') && t.indexOf('shell')>=0) return false;
  if(has(p,'egg') && t.indexOf('egg')>=0) return false;
  if(has(p,'soy') && t.indexOf('soy')>=0) return false;
  if(has(p,'gluten') && t.indexOf('gluten')>=0) return false;
  if(p.budget==='eco' && t.indexOf('premium')>=0) return false;
  return true;
}
function allowed(p,slot){ return (slot==='lunch'?ORDER_L:ORDER_D).filter(id=>PROT[id][slot] && dietOK(id,p)); }
function starchOK(id,p){ return !(has(p,'gluten') && FOODS[id].gluten); }
let _wk=0;   // garde-fou : week() appelle basePlan() pour peser la viande rouge, sans boucler
function week(p){
  const sys=SYSTEMS[p.system]||SYSTEMS.focus;
  let L=allowed(p,'lunch');
  if(p.lunchFirst && L.indexOf(p.lunchFirst)>=0) L=[p.lunchFirst].concat(L.filter(x=>x!==p.lunchFirst));
  const eggAM=p.breakfast!=='none'&&p.breakfast!=='own'&&!has(p,'egg');
  if(eggAM&&p.lunchFirst!=='egg'){ const ne=L.filter(id=>id!=='egg'); if(ne.length>=sys.lunch) L=ne; }   // déjà des œufs le matin
  L=L.slice(0,sys.lunch);
  /* échanges choisis dans le configurateur : p.rot = {L:{de:vers}, D:{…}, V:{…}}. Le midi est échangé avant de bâtir le soir, pour que le soir l'évite */
  const R=p.rot||{}, Lo=L.slice();
  L=L.map(id=>{ const t=R.L&&R.L[id]; return (t&&PROT[t]&&PROT[t].lunch&&dietOK(t,p)&&L.indexOf(t)<0)?t:id; });
  const D=allowed(p,'dinner');
  const fatty=D.find(id=>PROT[id].t.indexOf('fatty')>=0);
  const lean=D.find(id=>PROT[id].t.indexOf('fish')>=0 && PROT[id].t.indexOf('fatty')<0);
  let others=D.filter(id=>PROT[id].t.indexOf('fish')<0);
  /* midi d'Équilibre (v2.04, p.lrot = 2) : un jour sur deux, et la deuxième protéine samedi ET dimanche, pour que la première
     (le poulet) ne tombe jamais deux jours de suite, passage du dimanche au lundi compris.
     Variété (v2.05) : trois protéines en cycle, la deuxième revient le dimanche. Aucune protéine deux midis de suite. Focus : une seule */
  const alt=p.lrot===2&&(p.system==='equi'||p.system==='vari')&&L.length>=2;
  const li=pos=>alt?(pos===6?1:pos%L.length):Math.min(L.length-1,Math.floor(pos*L.length/7));
  const ti=L.indexOf('tuna'), tPos=ti<0?[]:[0,1,2,3,4,5,6].filter(q=>li(q)===ti), tDays=tPos.length, tKeep=alt&&L.length===2&&ti===1?[1,3,5]:[0,2,4];
  const third=alt&&tDays>3?allowed(p,'lunch').find(id=>id!=='tuna'&&L.indexOf(id)<0&&Lo.indexOf(id)<0&&!(eggAM&&id==='egg')):null;   // sinon la première protéine reviendrait dimanche puis lundi
  const fbT=tDays>3?((Lo[ti]!=='tuna'?Lo[ti]:third)||Lo.find(id=>id!=='tuna')||allowed(p,'lunch').find(id=>id!=='tuna')):null;   // thon plafonné : cette protéine revient les autres midis
  const notLunch=others.filter(id=>L.indexOf(id)<0&&id!==fbT);
  if(notLunch.length>=2) others=notLunch; else others=notLunch.concat(others.filter(id=>notLunch.indexOf(id)<0));
  if(eggAM){ const ne=others.filter(id=>id!=='egg'); if(ne.length>=2) others=ne; }   // déjà des œufs le matin : pas d'œufs le soir tant qu'il reste deux autres choix
  others=others.slice(0,sys.din);
  others.sort((a,b)=>(PROT[a].t.indexOf('red')>=0?1:0)-(PROT[b].t.indexOf('red')>=0?1:0));   // viande rouge jamais en premier → ≤ 2 par semaine
  if(others.length>=3){ const r=others.findIndex(id=>PROT[id].t.indexOf('red')>=0); if(r>1){ const x=others.splice(r,1)[0]; others.splice(1,0,x); } }
  if(!others.length) others=D.slice();
  const sL=[p.starchL||'quinoa'].filter(s=>starchOK(s,p)); if(!sL.length) sL.push('quinoa');
  const sD=[(STARCH_D.indexOf(p.starchD)>=0&&p.starchD!==sL[0])?p.starchD:'sweetpotato'];
  if(p.system==='vari'){ const a=STARCH_L.find(s=>s!==sL[0]&&starchOK(s,p)); if(a) sL.push(a); const b=STARCH_D.find(s=>s!==sD[0]&&sL.indexOf(s)<0); if(b) sD.push(b); }
  const vegs=VEGS.slice(0,sys.veg);
  const out=[]; let oi=0;
  for(let pos=0;pos<7;pos++){            // pos 0 = lundi … 6 = dimanche
    const dow=(pos+1)%7;
    let dp;
    if(pos===6 && fatty) dp=fatty; else if(pos===0 && lean) dp=lean; else { dp=others[oi%others.length]; oi++; }
    /* protéines du midi : voir li() plus haut. Bases, légumes : en alternance, pour des boîtes équilibrées quel que soit le batch */
    out[dow]={dow, pos, lunchProt:L.length?L[li(pos)]:null, lunchOrig:L.length?Lo[li(pos)]:null, lunchStarch:sL[pos%sL.length], dinProt:dp, dinStarch:sD[pos%sD.length],
      veg:vegs[pos%vegs.length], free:(p.system==='vari'&&pos===5), fixed:(pos===6&&!!fatty)||(pos===0&&!!lean)};
  }
  /* thon : 3 midis par semaine au plus (s'il en a plus : un jour sur deux), poisson prédateur ; les autres midis gardent la protéine d'origine */
  if(fbT) out.forEach(s=>{ if(s.lunchProt==='tuna'&&tKeep.indexOf(s.pos)<0){ s.lunchProt=(s.lunchOrig&&s.lunchOrig!=='tuna')?s.lunchOrig:fbT; s.tunaCap=1; } });
  /* viande rouge (bœuf, porc) : 500 g par semaine au plus dans le plan conseillé (repère PNNS, viandes hors volaille). Le porc part en premier, puis le dernier soir de bœuf ; remplacés par la première protéine du soir conseillée, ni rouge ni poisson, pas plus de 4 soirs */
  if(!_wk){ _wk=1; try{
    const isRed=id=>!!id&&PROT[id]&&(PROT[id].t.indexOf('red')>=0||PROT[id].t.indexOf('pork')>=0), p0=Object.assign({},p,{rot:null,_nocap:1});   // clé de cache distincte : sinon le plan sans plafond prend la place du vrai
    const reds=out.filter(s=>!s.free&&isRed(s.dinProt)).map(s=>{ const pl=basePlan(p0,s.dow), it=pl&&pl.din&&pl.din.items&&pl.din.items.find(i=>i.food===s.dinProt); return {s,g:it?it.g:150}; });
    let tot=reds.reduce((a,r)=>a+r.g,0);
    reds.sort((a,b)=>((PROT[b.s.dinProt].t.indexOf('pork')>=0)-(PROT[a.s.dinProt].t.indexOf('pork')>=0))||(b.s.pos-a.s.pos));
    const nD=id=>out.filter(s=>!s.free&&s.dinProt===id).length, cand=allowed(p,'dinner').filter(id=>!isRed(id)&&PROT[id].t.indexOf('fish')<0);
    while(tot>500&&reds.length){ const r=reds.shift(), ok=cand.filter(id=>id!==r.s.lunchProt), near=alt?[(r.s.dow+6)%7,(r.s.dow+1)%7].map(d=>out[d].lunchProt):[],
        rep=(alt&&(ok.find(id=>nD(id)<4&&L.indexOf(id)<0&&!(eggAM&&id==='egg')&&PROT[id].t.indexOf('veg')<0)||ok.find(id=>nD(id)<4&&!(id===L[0]&&near.indexOf(id)>=0)&&!(eggAM&&id==='egg'))))||ok.find(id=>nD(id)<4)||ok[0]; if(!rep) break; r.s.dinProt=rep; r.s.redCap=1; tot-=r.g; }
  } finally { _wk=0; } }
  /* soir et légumes : échangés sur toute la semaine ; l'origine reste connue pour proposer le conseillé */
  out.forEach(s=>{ s.dinOrig=s.dinProt; s.vegOrig=s.veg;
    const d=R.D&&R.D[s.dinProt]; if(d&&!s.free&&PROT[d]&&PROT[d].dinner&&dietOK(d,p)) s.dinProt=d;
    const v=R.V&&R.V[s.veg]; if(v&&VEGS.indexOf(v)>=0) s.veg=v; });
  /* jamais la même protéine midi et soir quand un échange entre deux soirs l'évite */
  const mov=out.filter(s=>!s.fixed&&!s.free);
  mov.forEach(a=>{ if(a.dinProt!==a.lunchProt) return;
    const b=mov.find(x=>x!==a&&x.dinProt!==a.dinProt&&x.dinProt!==a.lunchProt&&a.dinProt!==x.lunchProt);
    if(b){ const t=a.dinProt; a.dinProt=b.dinProt; b.dinProt=t; } });
  out.forEach(s=>{ s.sauce=sauceFor(s.dinProt,s.pos,sys.veg); });
  out.v=p.lrot;   // rotation en vigueur, lue aussi par les sauces du soir
  return out;
}
function sauceFor(id,pos,n){
  if(!id) return SAUCES[0];
  const t=PROT[id].t;
  if(t.indexOf('fish')>=0||t.indexOf('shell')>=0) return SAUCES[0];
  if(t.indexOf('red')>=0||t.indexOf('pork')>=0) return SAUCES[2];
  if(t.indexOf('veg')>=0||t.indexOf('egg')>=0) return SAUCES[1];
  return n>1&&pos%2?SAUCES[1]:SAUCES[0];
}
/* féculent principal de chaque repas : c'est lui qui va dans les boîtes BOOST */
function mainStarch(p,meal){
  const l=starchOK(p.starchL||'quinoa',p)?(p.starchL||'quinoa'):'quinoa';
  if(meal==='dej') return l;
  return (STARCH_D.indexOf(p.starchD)>=0&&p.starchD!==l)?p.starchD:'sweetpotato';
}
function warnings(p){
  const w=[], L=allowed(p,'lunch'), D=allowed(p,'dinner');
  if(p.coverage!=='soir' && !L.length) w.push('Aucune protéine du midi compatible avec tes choix : réactive au moins une protéine.');
  if(p.coverage!=='midi' && !D.length) w.push('Aucune protéine du soir compatible avec tes choix : réactive au moins une protéine.');
  if(!D.some(id=>PROT[id].t.indexOf('fatty')>=0)) w.push('Aucun poisson gras dans ta rotation : les oméga-3 (EPA, DHA) ne sont pas couverts par l\'alimentation. Parles-en à ton médecin ou à ton pharmacien.');
  try{ let fb=0; for(let d=0;d<7;d++) fb+=total(basePlan(p,d)).f; fb=Math.round(fb/7); if(fb>60) w.push('Ton plan apporte environ '+fb+' g de fibres par jour : c\'est beaucoup. Monte progressivement sur deux semaines (demi-portion de lentilles au début) et bois de l\'eau. En cas d\'intestin sensible, parles-en à ton médecin.'); }catch(e){}
  if(p.diet==='vege') w.push('Végétarien : la vitamine B12 est à surveiller avec ton médecin. Le régime végétalien n\'est pas encore pris en charge.');
  return w;
}

/* ---------- boosters : jamais par défaut, toujours liés à la séance du jour ---------- */
/* Compensation de référence (kcal ajoutées, phase de perte, 80 kg) : points validés de la matrice tennis et des séances de natation.
   Entre deux points : interpolation ; au-delà : proportionnel à la durée. Les autres sports passent par les METs. */
const COMP80={
  raquette:{low:[[60,135],[90,330],[120,465]],mod:[[60,385],[90,560],[120,720]],high:[[60,505],[90,720],[120,910]]},
  natation:{low:[[40,0],[60,95]],mod:[[50,165]],high:[[50,415],[60,475]]}
};
function compRef(type,int,dur){
  const a=(COMP80[type]||{})[int]; if(!a) return null;
  if(dur<=a[0][0]) return a[0][1]*dur/a[0][0];
  for(let i=1;i<a.length;i++) if(dur<=a[i][0]){ const x=a[i-1], y=a[i]; return x[1]+(y[1]-x[1])*(dur-x[0])/(y[0]-x[0]); }
  const l=a[a.length-1]; return l[1]*dur/l[0];
}
function booster(p,T,s,dejTime,lunchDone){
  if(!s||!s.type) return null;
  const int=s.int||'mod', dur=s.dur||60;
  const met=(MET[s.type]||MET.endurance)[int];
  const net=(met-1)*p.weight*dur/60;
  const rep=p.goal==='perte'?0.7:(p.goal==='prise'?1:0.9);
  const cr=compRef(s.type,int,dur), wref=(p.goal==='perte'&&T&&T.ref)?T.ref:p.weight;
  const extra=cr!=null?rnd(cr*(wref/80)*(rep/0.7),5):rnd(net*rep,10);
  const o={net:Math.round(net),extra,pre:null,snack:false,prot:null,recov:false,add:{dej:0,din:0},note:''};
  if(extra<(cr!=null?120:150)){ o.extra=0; o.note='Séance légère : rien à ajouter, repas de base.'; return o; }
  let R=extra;
  const hard=int!=='low';
  if((hard && dur>=60)||(int==='high'&&dur>=45)||dur>=90){ o.pre=(hard&&dur>=90)?120:60; R-=mac('banana',o.pre).kcal; }
  if(extra>=300){ o.snack=true; R-=sum(SNACK_SPORT(p)).kcal; }       // snack de sport compté en entier : le snack standard est hors total
  const end=pm(s.time||'18:00')+dur;
  const lunchOpen=p.coverage!=='soir' && !lunchDone, dinOpen=p.coverage!=='midi';
  let first=(end<=pm(dejTime||'13:00')+30)?'dej':'din';
  if(first==='dej'&&!lunchOpen) first='din';
  if(first==='din'&&!dinOpen) first='dej';
  if(extra>=350){ o.prot=first; R-=40; }
  R=Math.max(0,R);
  const CAP={dej:180,din:225};                       // plafonds : ≈ +150 g cuit de quinoa, +250 g cuit de patate douce
  if(first==='dej'){ o.add.dej=Math.min(R,CAP.dej); if(dinOpen) o.add.din=Math.min(R-o.add.dej,CAP.din); }
  else if(R<200 || !lunchOpen){ o.add.din=Math.min(R,CAP.din); }   // petit ajout : tout au repas qui suit la séance
  else {                                             // séance après le déjeuner : 47 % avant (déjeuner), 53 % après (dîner)
    o.add.dej=Math.min(R*0.47,CAP.dej);
    o.add.din=Math.min(R-o.add.dej,CAP.din);
  }
  if(o.add.dej<40){ o.add.dej=0; } if(o.add.din<40){ o.add.din=0; }
  if(R-o.add.dej-o.add.din>=70) o.recov=true;        // le reste : collation de récupération après la séance
  o.first=first;
  return o;
}
/* ajoute le booster à un repas résolu : féculent en plus (grammes dans la base de pesée) */
function boostG(st,kcal){ const f=FOODS[st], step=f.b==='sec'?5:12; return Math.max(step,rnd(kcal/f.m.kcal*100,step)); }
function cookedOf(food,g){ const f=FOODS[food]; return f.b==='sec'?rnd(g*f.y,5):rnd(g*(f.y||1),10); }
function applyBoost(meal,kcal,protUp,st){
  if(!meal||meal.type!=='ks'||(!kcal&&!protUp)) return meal;
  st=st||meal.starch; const f=FOODS[st];
  const g=kcal?boostG(st,kcal):0;
  let items=meal.items.map(i=>Object.assign({},i));
  if(g){ const it=items.find(i=>i.role==='starch'&&i.food===st); if(it) it.g+=g; else items.push({food:st,g,role:'starch'}); }
  let pg=0;
  if(protUp){ const it=items.find(i=>i.role==='prot'&&PROT[i.food]); if(it){ pg=it.food==='egg'?55:Math.max(10,rnd(it.g*0.2,10)); it.g+=pg; } }
  return Object.assign({},meal,{items,mac:sum(items),boost:{food:st,g,cooked:cookedOf(st,g),protG:pg}});
}

/* ---------- repas hors plan : on ajuste, on ne compense pas ---------- */
const OFF_SIZE={leger:{n:'Léger',k:0.75},normal:{n:'Normal',k:1.1},copieux:{n:'Copieux',k:1.6},tres:{n:'Très copieux',k:2.2}};
function offPlan(planned,size,kcal){   // kcal : estimation du coach quand il y en a une, sinon la taille déclarée
  const est=kcal>0?kcal:planned*OFF_SIZE[size].k, sur=est-planned;
  const mode=sur>650?'minimal':(sur>250?'light':'base');
  return {est:rnd(est,10),sur:rnd(sur,10),mode,lighter:size==='leger'||sur<-150};
}

/* ---------- journée complète ---------- */
const _cache={};
function basePlan(p,dow,ov){
  const key=JSON.stringify([p,dow,ov||0]);
  if(_cache[key]) return _cache[key];
  const T=targets(p), W=week(p), slot=ov?Object.assign({},W[dow],ov):W[dow];
  let F=factors(p), pd, dej, din;
  pd=breakfast(p,T,F,dow); dej=lunch(p,T,slot,F);          // petit-déjeuner et boîte du midi : identiques toute la semaine
  const mk=()=>{ din=dinner(p,T,slot,F); };
  mk();
  /* filet de sécurité : un jour à plus de 7 % de la cible (protéine très maigre ou très riche) est ramené à 6 % par le féculent et l'huile du dîner seulement */
  for(let it=0;it<3;it++){
    const ks=[pd,dej,din].filter(m=>m&&m.type==='ks'); if(!ks.length) break;
    const got=ks.reduce((s,m)=>s+m.mac.kcal,0), sh=shares(p);
    const col0=factors(p).col||0;
    const want=calib().k*T.kcal*((pd&&pd.type==='ks'?sh.pd[0]:0)+(dej.type==='ks'?sh.dej[0]:0)+(din.type==='ks'?sh.din[0]:0))-col0;
    const dev=(got-want)/want; if(Math.abs(dev)<=0.07||din.type!=='ks') break;
    const en=sum(din.items.filter(i=>i.role==='starch'||(i.role==='fat'&&i.food==='oil'))).kcal; if(en<1) break;
    const goal=want*(1+(dev>0?0.06:-0.06));
    F={ep:F.ep,f:clamp(F.f*(1+(goal-got)/en),0.4,col0?FCAP:2.8)}; mk();
  }
  const o={T,slot,pd,dej,din,col:collation(p,factors(p).col)};
  _cache[key]=o; return o;
}
function total(plan){ let s=Z(); ['pd','dej','col','din'].forEach(k=>{ if(plan[k]) s=add(s,plan[k].mac); }); return s; }

/* ---------- horaires : matin ancré sur le réveil, soir ancré sur le coucher ---------- */
function bedAbs(b){ const x=pm(b); return x<720?x+1440:x; }
/* heure de dîner conseillée, en minutes (b : coucher absolu) : 4 h 10 avant le coucher ; pour un couche-tôt, on vise 18 h
   sans descendre sous 3 h 15 (dîner fini environ 3 h avant de dormir). Coucher à partir de 22 h 10 : toujours 4 h 10. */
const DINNER={lead:250,evening:1080,leadMin:195};
function dinnerAt(b){ return Math.max(b-DINNER.lead,Math.min(DINNER.evening,b-DINNER.leadMin)); }
function dinnerAuto(bed){ return fm(dinnerAt(bedAbs(bed))); }
/* heure de déjeuner conseillée, en minutes (w : lever, b : coucher absolu). Une seule règle pour tous les profils :
   le plus près possible de 12 h 30, sans descendre sous 4 h après le petit-déjeuner ni dépasser 8 h avant le dîner (cette attente du soir ne repousse jamais au-delà de 5 h après le petit-déjeuner),
   et jamais au-delà du milieu entre petit-déjeuner et dîner, ni à moins de 4 h 30 du dîner.
   Sans petit-déjeuner, le déjeuner est le premier repas : 2 h 30 après le lever suffisent. */
const LUNCH={noon:750,after:240,afterMax:300,first:150,beforeMax:480,beforeMin:270};
const LATE=760;   // moins de 12 h 40 entre lever et coucher : pas la place pour trois repas, le petit-déjeuner saute
function lunchAt(w,b,noPd){
  if(!noPd&&b-w<LATE) return Math.max(w+40,Math.min(780,dinnerAt(b)-LUNCH.beforeMin));   // déjeuner = premier repas, 40 min après le lever, pas avant 13 h (Gold A, fiche 06)
  const pd=w+25, din=dinnerAt(b), lo=noPd?w+LUNCH.first:pd+LUNCH.after;
  const x=Math.max(LUNCH.noon,lo,Math.min(din-LUNCH.beforeMax,pd+LUNCH.afterMax));
  return Math.floor(Math.min(x,(pd+din)/2,din-LUNCH.beforeMin)/5)*5;
}
function lunchAuto(wake,bed,noPd){ return fm(lunchAt(pm(wake),bedAbs(bed),noPd)); }
function schedule(p,ctx,T,E,now){
  T=T||{}; E=E||{};
  const wake=pm(ctx.wake), bed=bedAbs(ctx.bed), D=15;
  const habWake=pm(p.wake), habBed=bedAbs(p.bed);
  const shiftAM=wake-habWake;
  const noPd=p.breakfast==='none';
  const late=!noPd && (bed-wake<LATE);
  const pdPlan=wake+25;
  const pd=T.pd!=null?T.pd:pdPlan;
  const Dpd=(ctx.dur&&ctx.dur.pd)||D, Ddej=(ctx.dur&&ctx.dur.dej)||D;   // durée habituelle du repas quand l'app la connaît, sinon 15 min
  const pdEnd=(T.pd!=null&&E.pd!=null)?E.pd:pd+Dpd;
  const pdSkip=noPd || (T.pd==null&&late);
  const lunchHab=p.fixedMeals?pm(p.lunch||'13:00')+Math.max(0,shiftAM):lunchAt(wake,bed,noPd);   // heures réelles du jour, même règle que l'heure conseillée
  let dejPlan = pdSkip ? Math.max(wake+(noPd?150:40), noPd?lunchHab:Math.min(lunchHab,wake+40)) : Math.max(lunchHab, pd+(p.fixedMeals?150:210), pdEnd+(p.fixedMeals?135:195));   // heure imposée : écart minimal réduit à 2 h 30
  if(pdSkip&&!noPd) dejPlan=Math.max(wake+40, Math.min(lunchHab, dinnerAt(bed)-270));
  const pdStartMax=dejPlan-90;
  const pdGone=!pdSkip && T.pd==null && now>pdStartMax;
  const leadToday=bed-dinnerAt(bed);   // 4 h 10, moins pour un couche-tôt
  const dinMargin=p.fixedMeals?clamp(habBed-bedAbs(p.dinner||dinnerAuto(p.bed)),Math.min(205+D,leadToday),360):leadToday;
  const dinPlan=bed-dinMargin;
  /* petit-déjeuner manqué : déjeuner avancé d'1 h (Gold A), sauf heure imposée. Jamais avant midi,
     et un déjeuner prévu à 12 h 30 ou avant ne bouge pas : à 11 h 30, c'est jugé trop tôt (retour testeur, v2.06) */
  let dejReco=!pdGone||p.fixedMeals||dejPlan<=LUNCH.noon?dejPlan:Math.max(dejPlan-60,720);
  const dejAdv=pdGone&&dejReco<dejPlan;
  dejReco=Math.min(dejReco, dinPlan-270);
  const dej=T.dej!=null?T.dej:dejReco;
  const dejEnd=(T.dej!=null&&E.dej!=null)?E.dej:dej+Ddej;
  const dejStartMax=dinPlan-270;
  const dejHardMax=Math.max(dejReco+30, Math.min(dejReco+210, dinPlan-180));
  const dejGone=T.dej==null && now>dejHardMax;
  const lateLunch=T.dej!=null && (E.dej!=null?E.dej>dejStartMax+D:T.dej>dejStartMax);
  const din=T.din!=null?T.din:dinPlan;
  const snackReco=Math.max(dej+210,dejEnd+195);
  const gap=din-snackReco;
  const snackRoom=gap>=120, snackMini=!snackRoom&&gap>=90;
  const snack=T.snack!=null?T.snack:snackReco;
  const fullLead=Math.min(220,leadToday-15);   // dîner complet : au moins 15 min de marge après l'heure conseillée
  const L={full:bed-fullLead,light:bed-160,skip:bed-110,endFull:bed-fullLead+15,routine:bed-60,bed};
  return {wake,bed,pd,pdPlan,pdSkip,pdGone,pdStartMax,dej,dejReco,dejAdv,dejGone,dejStartMax,dejHardMax,lateLunch,din,dinPlan,snack,snackReco,snackRoom,snackMini,snackMax:din-(snackMini?90:120),L,late,noPd,awake:bed-wake};
}
/* une seule décision pour le dîner, avec sa raison : toutes les cartes et le coach lisent celle-ci.
   Ordre : décision prise avec le coach, repas hors plan, sport, déjeuner tardif, faim. L'heure du coucher ne peut que réduire. */
function dinnerDecision(sc,ctx,now,off,boosted){
  if(ctx.soiree) return {mode:'soiree',why:''};
  if(now>=sc.L.skip) return {mode:'skip',why:'clock'};
  const full=boosted?'boost':'base', f=ctx.dinForce;
  let r;
  if(f==='normal') r={mode:full,why:'coach'};
  else if(f==='light'||f==='minimal') r={mode:f,why:'coach'};
  else if(off&&off.mode!=='base') r={mode:off.mode,why:'off'};
  else if(boosted) r={mode:full,why:''};
  else if(sc.lateLunch&&!(off&&off.lighter)) r={mode:'light',why:'late'};   // un déjeuner tardif mais léger n'empile rien : dîner normal
  else if(ctx.faim==='peu') r={mode:'light',why:'faim'};
  else r={mode:full,why:''};
  const rank={base:0,boost:0,light:1,minimal:2}, clock=now>=sc.L.light?'minimal':(now>=sc.L.full?'light':null);
  return clock&&rank[clock]>rank[r.mode]?{mode:clock,why:'clock'}:r;
}

/* ---------- sommeil ---------- */
/* hydratation (v2.21) : boissons du jour, réparties sur les heures réelles. Base EFSA 2010 : eau totale 2,5 L (homme) / 2,0 L (femme), dont environ 80 % par les boissons.
   La répartition horaire et les volumes de séance sont des repères pratiques. Jamais de rattrapage, jamais plus de 0,8 L par heure au repos. */
function waterSport(s){ if(!s||!s.type) return null; const int=s.int||'mod', dur=+s.dur||60, swim=s.type==='natation', r=(s.type==='marche'?{low:300,mod:400,high:500}:{low:400,mod:600,high:800})[int]||600;
  const lost=r*dur/60, pre=int==='low'&&dur<=45?250:500, during=swim||dur<45?0:rnd(Math.min(500,r)*dur/60,50);
  const after=clamp(rnd(lost*1.25-during,50),swim?500:200,750);   // natation : 500 à 750 ml dans les 2 h après (fiche 05)
  return {pre,during,after,extra:during+after,sip:during?rnd(during/(dur/15),25):0}; }
function water(p,sc,ctx,now,noDin){
  const base=p.sex==='f'?1600:2000, q=x=>rnd(base*x,50), a={wake:q(.2),am:q(.25),dej:q(.125),din:q(.125)};
  const room=sc.dej-Math.max(sc.wake,sc.pdSkip||sc.pdGone?sc.wake:sc.pd+20); if(room<150) a.am=room<60?0:rnd(a.am/2,50);   // matinée courte : le reste passe l'après-midi
  a.pm=base-a.wake-a.am-a.dej-a.din;
  const stop=Math.max(sc.bed-120,sc.din+20), S=[{k:'wake',t:sc.wake,ml:a.wake}];
  if(a.am) S.push({k:'am',t:Math.max(sc.wake+30,Math.min(sc.dej-room,sc.dej-60)),ml:a.am});
  S.push({k:'dej',t:sc.dej,ml:a.dej},{k:'pm',t:sc.dej+30,ml:a.pm},{k:'din',t:sc.din,ml:noDin?0:a.din},{k:'eve',t:stop,ml:0});
  S.forEach((x,i)=>{ x.to=i<S.length-1?S[i+1].t:sc.bed; });
  const sp=waterSport(ctx.sport); if(sp){ sp.t=pm(ctx.sport.time||'18:00'); if(sp.t<300) sp.t+=1440; sp.end=sp.t+(+ctx.sport.dur||60); sp.late=sp.end+120>sc.bed-120; if(sp.late&&sp.after>400){ sp.after=400; sp.extra=sp.during+400; } }
  let cur=-1; S.forEach((x,i)=>{ if(now>=x.t) cur=i; }); if(now>=sc.bed) cur=S.length;
  let goal=null; if(cur>=0&&cur<S.length){ goal=S.slice(0,cur+1).reduce((n,x)=>n+x.ml,0); if(sp&&sp.end<=S[cur].to) goal+=sp.extra; }
  return {base,total:base-(noDin?a.din:0)+(sp?sp.extra:0),slots:S,sport:sp,cur,goal,stop}; }
function sleepRange(age){ return age>=65?[7,8]:(age<18?[8,10]:[7,9]); }
function sleepPlanned(ctx,p){ let d=pm(p.wake)+1440-bedAbs(ctx.bed); while(d>1440) d-=1440; return d; }

/* ---------- batch ---------- */
/* jours au frigo d'un aliment cuit. Sources publiques : restes cuits 3 à 4 jours (USDA), moins de 3 jours souvent conseillé (ANSES), riz 24 h (Food Standards Scotland). */
const KEEP={basmati:1,brownrice:1};   // tout le reste : 3 jours, lentilles et quinoa compris (repère ANSES, le plus prudent)
function batch(p,opt){
  const n=clamp(opt.days||5,2,7), start=opt.start==null?1:opt.start;
  /* same (v2.17) : 0 = cuisine la veille du premier jour ; 1 = premier jour mangé le jour de la cuisine, midi et soir ; 2 = seulement le soir
     (cuisine finie après le déjeuner : sur 7 jours, la boîte du midi attend la cuisine suivante ; en dessous, ce déjeuner n'est pas dans le batch) */
  const same=p.coverage==='midi'&&opt.same?1:(opt.same||0);
  const T=targets(p), fridgeDays=3;
  const keepOf=items=>items.length?Math.min.apply(null,items.map(it=>KEEP[it.food]||3)):3;   // la boîte suit son aliment le plus fragile
  const days=[]; for(let i=0;i<n;i++) days.push((start+i)%7);
  const need={}, cook={}, boxes=[], prot={};
  const push=(food,g,what)=>{ if(!need[food]) need[food]=0; need[food]+=g; };
  days.forEach((dow,i)=>{
    const pl=basePlan(p,dow);
    ['pd','dej','din'].forEach(k=>{
      const m=pl[k]; if(!m||m.type!=='ks') return;
      const wait=same===2&&i===0&&k==='dej', off=wait?n:(same?i:i+1);   // off : jours entre la cuisine et le repas
      if(wait&&n<7) return;
      m.items.forEach(it=>{
        push(it.food,it.g);
        const batchable=(it.role==='legume'||it.role==='starch'||(it.role==='veg'&&k==='din')) && k!=='pd';
        if(batchable){ if(!cook[it.food]) cook[it.food]={food:it.food,raw:0,n:0,meal:k}; cook[it.food].raw+=it.g; cook[it.food].n++; }
        if(it.role==='prot'&&PROT[it.food]&&k!=='pd'){ const id=it.food; if(!prot[id]) prot[id]={food:id,g:0,n:0,days:[],ps:[]}; prot[id].g+=it.g; prot[id].n++; prot[id].ps.push(it.g); if(it.cutFrom){ prot[id].fit=(prot[id].fit||0)+1; } if(it.units){ prot[id].units=(prot[id].units||[]).concat([it.units]); } prot[id].plan=(prot[id].plan||[]).concat([it.cutFrom||it.g]); if(off>2) prot[id].lateN=(prot[id].lateN||0)+1; prot[id].days.push((k==='dej'?'midi ':'soir ')+DOW[dow]); }
      });
      if(k!=='pd'){ const content=m.items.filter(it=>it.role==='legume'||it.role==='starch'||(it.role==='veg'&&k==='din')).map(it=>({food:it.food,g:it.g,cooked:cookedOf(it.food,it.g)})), keep=keepOf(content);
        boxes.push({label:(k==='dej'?'DEJ':'DIN')+'-'+DOW[dow],meal:k,dow,keep,wait,store:off===0?'jour':(off<=keep?'frigo':'congélo'),content}); }
    });
    if(pl.col) pl.col.items.forEach(it=>push(it.food,it.g));
    else if(p.snack!==false){ SNACK_STD(p).forEach(it=>push(it.food,it.g)); }
  });
  /* boosters prévus : n séances types → féculent du soir en plus, en boîtes BOOST */
  const boost=[];
  const ns=clamp(opt.sessions||0,0,n);
  if(ns>0 && p.sport && p.sport.type){
    const b=booster(p,T,Object.assign({time:'18:00'},p.sport),p.lunch);
    if(b&&b.extra>0){
      ['dej','din'].forEach(mk=>{
        if(!(b.add[mk]>0)) return;
        if((mk==='dej'&&p.coverage==='soir')||(mk==='din'&&p.coverage==='midi')) return;
        const st=mainStarch(p,mk), f=FOODS[st];
        const g=boostG(st,b.add[mk]);
        for(let i=0;i<ns;i++) boost.push({label:'BOOST-'+(mk==='dej'?'MIDI':'SOIR')+'-'+(i+1),food:st,g,cooked:cookedOf(st,g)});
        push(st,g*ns);
        if(!cook[st]) cook[st]={food:st,raw:0,n:0,meal:mk};
        cook[st].raw+=g*ns; cook[st].bn=(cook[st].bn||0)+ns;
      });
      if(b.pre) push('banana',b.pre*ns);
      if(b.snack){ push('apple',150*ns); push(has(p,'nuts')?'pumpkin':'almonds',12*ns); }
      if(b.recov) push(has(p,'milk')?'soyyog':'skyr',150*ns);
    }
  }
  const cookList=Object.keys(cook).map(k=>{ const c=cook[k], f=FOODS[k]; return Object.assign(c,{cooked:rnd(c.raw*(f.y||1),10),basis:f.b||''}); });
  const AISLES={fruits:'Fruits & légumes',viande:'Boucherie & poissonnerie',frais:'Frais',surgele:'Surgelés',epicerie:'Épicerie'};
  const shop={}; let cost=0;
  Object.keys(need).forEach(k=>{
    const f=FOODS[k], g=need[k]; let qty, c=g/1000*f.eur;
    if(f.u){ const u=Math.ceil(g/f.u - 0.02); qty=u+' '+f.ul+(u>1?'s':''); c=u*f.u/1000*f.eur; }
    else if(f.ml){ qty=(g>=1000?(Math.ceil(g/100)/10).toLocaleString('fr-FR')+' L':Math.ceil(g/50)*50+' ml'); }
    else { const r=g>=1000?Math.ceil(g/50)*50:Math.ceil(g/10)*10; qty=r>=1000?(r/1000).toLocaleString('fr-FR')+' kg':r+' g'; }
    cost+=c;
    (shop[f.r]=shop[f.r]||[]).push({id:k,name:f.n,qty,g:Math.round(g),basis:f.b||'',cost:c});
  });
  const shopList=Object.keys(AISLES).filter(a=>shop[a]).map(a=>({aisle:AISLES[a],items:shop[a].sort((x,y)=>x.name.localeCompare(y.name))}));
  const meals=boxes.length;
  return {n,days,same,T,boxes,boost,cook:cookList,prot:Object.keys(prot).map(k=>prot[k]),shop:shopList,cost:Math.round(cost),perDay:Math.round(cost/n*10)/10,meals,
    minutes: cookList.length? 40+16*n+(p.system==='vari'?20:0) : 0, fridgeDays};
}

/* ---------- tendance de poids : décision sur 2–3 semaines, jamais sur un repas ---------- */
function trend(log,p){
  const pts=Object.keys(log||{}).filter(d=>log[d]&&log[d].weight>0).sort().map(d=>({t:new Date(d+'T12:00').getTime()/86400000,w:log[d].weight}));
  if(pts.length<4) return {ok:false,n:pts.length,msg:'Il faut au moins 4 pesées sur 14 jours pour lire une tendance.'};
  const last=pts[pts.length-1].t, win=pts.filter(q=>q.t>=last-21);
  const span=win[win.length-1].t-win[0].t;
  if(win.length<4||span<13) return {ok:false,n:win.length,msg:'Encore '+Math.max(1,Math.ceil(14-span))+' jour(s) de pesées avant de conclure. Aucun ajustement sur un repas ou une journée isolée.'};
  const mx=win.reduce((s,q)=>s+q.t,0)/win.length, my=win.reduce((s,q)=>s+q.w,0)/win.length;
  const sl=win.reduce((s,q)=>s+(q.t-mx)*(q.w-my),0)/win.reduce((s,q)=>s+(q.t-mx)*(q.t-mx),0);
  const perWeek=sl*7, pct=perWeek/my*100;
  let adj=0, msg;
  if(p.goal==='perte'){
    if(pct>-0.2){ adj=-100; msg='Perte trop lente (moins de 0,2 % par semaine).'; }
    else if(pct<-1){ adj=100; msg='Perte trop rapide (plus de 1 % par semaine) : risque pour l\'énergie et la concentration.'; }
    else msg='Rythme de perte dans la cible (0,2 à 1 % par semaine). On ne touche à rien.';
  } else if(p.goal==='prise'){
    if(pct<0.1){ adj=100; msg='Prise trop lente.'; } else if(pct>0.5){ adj=-100; msg='Prise trop rapide : surtout du gras.'; } else msg='Rythme de prise dans la cible. On ne touche à rien.';
  } else {
    if(pct>0.3){ adj=-100; msg='Le poids monte.'; } else if(pct<-0.3){ adj=100; msg='Le poids descend.'; } else msg='Poids stable. On ne touche à rien.';
  }
  const cur=p.kcalAdj||0; if(Math.abs(cur+adj)>300) adj=0;
  return {ok:true,perWeek:Math.round(perWeek*100)/100,pct:Math.round(pct*100)/100,adj,msg,n:win.length};
}

return {pm,fm,clamp,rnd,DOW,DOW_FR,FOODS,PROT,PROT_ORDER,ORDER_L,ORDER_D,PROT_NOTE,STARCH_L,STARCH_D,VEGS,SYSTEMS,PAF,PACE,MET,SPORT_FR,INT_FR,OFF_SIZE,
  CUT_STD,CUT_UNIT,PD_FORMS,PD_ROT,pdForm,pdBase,pdRot,pdFormOK,factors,mac,add,sum,has,bmi,suggestRef,targets,shares,breakfast,lunch,dinner,lighten,SNACK_STD,SNACK_SPORT,bridge,dietOK,allowed,starchOK,week,warnings,
  KEEP,booster,applyBoost,mainStarch,cookedOf,collation,FCAP,offPlan,basePlan,total,bedAbs,LATE,dinnerAt,dinnerAuto,lunchAt,lunchAuto,schedule,dinnerDecision,water,sleepRange,sleepPlanned,batch,trend};
})();
if(typeof module!=='undefined') module.exports=KS;
