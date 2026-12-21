"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    let html = "";
    const classes = new Set(["hidden"]), events = new Map(), queries = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; queries.clear(); },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelectorAll: () => [],
      querySelector(selector) {
        if (!queries.has(selector)) queries.set(selector, element());
        return queries.get(selector);
      },
      appendChild(child) { this.children.push(child); },
    };
  }
  const ctx = vm.createContext({
    document: {
      createElement: element,
      querySelectorAll: () => [],
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
    },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: { confirm: () => true },
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>[...timers].some(([,t])=>t.delay===350) && (fire(350),true) });
  run(String.raw`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function gain(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const loot=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!loot)throw Error("no usable loot "+id);
      return loot;
    }
    function serve(id,food,prime=false){
      const x=gain(food,prime);
      feedMember(id,x.uid);
    }
    function readParty(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.gridCol,p.gridRow,p.eaten,p.fullness,p.passives.map(x=>[x.id,x.stacks||1])]);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function snapshot(){
      return {floor:state.stage,biome:state.biomeId,phase:state.phase,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        currentBag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled,getSellPrice(p)])};
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=12;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
    }
    function fights(seed,settle=true,alreadyStarted=false) {
      if(!alreadyStarted){setSeed(seed);el.btnStartBattle.click();}
      let ticks=0;
      let bonus=null;
      const old=onBattleVictory;
      onBattleVictory=()=>{
        const count=state.groundDrops.length;
        old();
        if(state.groundDrops.length>count){
          const d=state.groundDrops[count];
          bonus=[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY];
        }
      };
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      onBattleVictory=old;
      const enemyDrops=state.groundDrops.slice(0,state.groundDrops.length-(bonus?1:0)).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.hitCount]), lootCount=state.dropsThisStage;
      const g=state.gold,step=state.subWave;
      if(phase==="transition"&&settle){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random()};
    }

    function rankOffer(policy) {
      const picks={
        offer: [],
        serin: ["serin","mina","bram","arin","kain","luna","marco","bardo"],
        ranged: ["kain","marco","serin","bram","arin","luna","mina","bardo"],
        melee: ["bram","arin","mina","luna","kain","marco","serin","bardo"]
      }[policy];
      if (!picks.length) return state.shopCandidates[0];
      return picks.find(id=>state.shopCandidates.includes(id));
    }

  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const script=String.raw`
const lineage=["bardo","marco","serin","luna","kain"];
function carry(h){return h.passives.filter(x=>x.id.startsWith("leg_")||x.isPrismatic).map(x=>x.id);}
function saleShortfall(amount){
 while(state.gold<amount){
  const candidates=state.bag.filter(x=>!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b)||a.uid-b.uid);
  if(!candidates.length)return false;
  sellItem((candidates.find(p=>getSellPrice(p)>=amount-state.gold)||candidates.at(-1)).uid);
 }
 return true;
}
function swap(oldId,newId,policy,forced=false) {
 const donor=state.party.find(x=>x.id===oldId);
 if(!donor||donor.hp<=0||donor.eaten<3||state.gold<20)return false;
 if(forced&&!state.shopCandidates.includes(newId))state.shopCandidates=[newId,...state.shopCandidates.filter(x=>x!==newId)].slice(0,3);
 if(!shopAction(newId,"inherit"))return false;
 const ix=state.party.indexOf(donor),gold=state.gold;
 const slots=carry(donor);
 el.inheritList.children[ix].click();
 if(state.party[ix]===donor){
  if(!el.inheritTitle.textContent.includes("3개 선택"))throw Error("expected selection");
  if(policy!=="default"){
   const removal=policy==="aura-retain-speed"?"leg_crit":"leg_swift";
   const add=slots.indexOf("leg_aura"),take=slots.indexOf(removal);
   if(add<3||take<0||take>=3)throw Error("unexpected carry "+slots);
   el.inheritList.children[1+take].click();
   el.inheritList.children[1+add].click();
  }
  el.inheritList.children.at(-1).click();
 }
 if(state.party[ix].id!==newId||state.gold!==gold-20)throw Error("bad swap "+oldId+" "+newId);
 return true;
}
function publicParty(){return state.party.map(x=>[x.id,x.hp,x.maxHp,x.atk,x.def,x.spd,x.crit,x.eaten,carry(x),x.gridCol,x.gridRow]);}
function stageFinal(zone,floor,line,foodStyle,seed,policy){
 initialize(zone,seed);camp(floor-9,zone);
 renderPartyTab=renderDpsMeter=()=>{};
 state.gold=360;
 state.shopCandidates=["bram","arin","mina","kain"];
 shopAction("bram");
 if(line==="trio")shopAction("arin");
 const native=BIOMES[zone].monsters;
 let variants=foodStyle==="guard"?["salt_scallop", "chitin_marrow","aged_loin"]:["ember_husk","canopy_shoulder","prism_roe"];
 for(let x=0;x<4;x++) {
  let f=floor-9+x*2;
  camp(f,zone);
  serve(lineage[x],variants[x%3],false);serve(lineage[x],variants[(x+1)%3],true);
  camp(f+1,zone);serve(lineage[x],variants[(x+2)%3],false);
  if(x!==3)swap(lineage[x],lineage[x+1],"default",true);
 }
 // Same roster, positions, stats and current HP at the final compare; exact native shop actions.
 camp(floor,zone);
 const donor=state.party.find(x=>x.id==="luna");
 const offers=["kain","marco","serin"];
 state.shopCandidates=offers;
 const prev=publicParty(), gold=state.gold, known=[...state.discoveredResonances], fParty=state.party;
 if(!swap(donor.id,"kain",policy))throw Error("not eligible");
 const final=publicParty(), developed=state.party.find(x=>x.id==="kain");
 const effCrit=Math.min(.90,(developed.crit||.05)+(getBiomeTrait().partyCrit||0)+(getBiomeTrait().rangedCrit||0)+
  (hasPassive(developed,"leg_crit")?.18:0)+(hasPassive(developed,"res_storm")?.25:0));
 const atkGauge=56*developed.spd*(hasPassive(developed,"leg_swift")?1.25:1)*(hasPassive(developed,"res_storm")?1.35:1)*
 (getBiomeTrait().allSpdMult||1)*(getBiomeTrait().rangedSpdMult||1);
 const allyHealth=line==="trio"?.55:.77;
 for (const m of state.party) if(m!==developed) m.hp=Math.round(m.maxHp*allyHealth);
 const injured=publicParty();
 const battle=fights(seed);
 return {prev,gold,known,final,effCrit,atkGauge,injured,battle,fallen:state.fallenCount,paid:gold-(battle.goldBeforeSettle||0),stage:floor,seed};
}
`;

function fixture(){
 const b=boot();b.run(script);
 return b;
}
function openFour(b){
 b.run(`initialize("saltflats",99);state.gold=100;state.shopCandidates=["kain"];
 const donor=state.party[0], old=donor.id;
 donor.eaten=3;donor.foodHp=68;donor.foodDef=8;donor.foodCrit=.14;
 donor.passives=[
   {id:"leg_crit",label:"crit"},{id:"leg_swift",label:"quick"}, {...LEGACY_RESONANCES[0]},
   {id:"leg_aura",label:"aura"}, {id:"aug_haste",label:"food"} ,{id:"antibody",label:"antibody"},
 ];
 shopAction("kain","inherit");
 el.inheritList.children[0].click();
 `);
}
test("bounded selection is only for four old effects; fewer carry immediately as stock",()=>{
 const b=fixture();
 b.run(`initialize("saltflats",201);state.gold=36;state.shopCandidates=["marco"];
 camp(3,"saltflats");state.shopCandidates=["marco"];serve("bardo","salt_scallop");serve("bardo","aged_loin");
 camp(4,"saltflats");state.shopCandidates=["marco"];serve("bardo","smoked_eel");swap("bardo","marco","default");`);
 assert.deepEqual(b.result("[state.gold,state.party[0].id,carry(state.party[0])]"),[16,"marco",["leg_crit"]]);
});
test("real chooser keeps exactly three old effects; default and choices spend equal gold and copy same stats",()=>{
 const b=fixture();
 const a=b.result('stageFinal("saltflats",12,"duo","damage",2038,"default")');
 const p=b.result('stageFinal("saltflats",12,"duo","damage",2038,"aura-retain-speed")');
 const q=b.result('stageFinal("saltflats",12,"duo","damage",2038,"aura-retain-crit")');
 assert.deepEqual(a.prev,p.prev);assert.deepEqual(a.prev,q.prev);
 assert.deepEqual(a.final[0][8],["leg_crit","leg_swift","res_storm","leg_gold"]);
 assert.deepEqual(p.final[0][8],["leg_swift","res_storm","leg_aura","leg_gold","res_tycoon"]);
 assert.deepEqual(q.final[0][8],["leg_crit","res_storm","leg_aura","leg_gold","res_tycoon"]);
 assert.deepEqual(a.final.map(x=>x.slice(0,8)),p.final.map(x=>x.slice(0,8)));
 assert.deepEqual(a.final.map(x=>x.slice(0,8)),q.final.map(x=>x.slice(0,8)));
 assert.equal(a.gold,p.gold);assert.equal(a.gold,q.gold);
 assert.ok(Math.abs(p.effCrit-(a.effCrit-.18))<1e-9);
 assert.equal(q.effCrit,a.effCrit);
 assert.equal(p.atkGauge,a.atkGauge);
 assert.ok(Math.abs(q.atkGauge/a.atkGauge-.8)<1e-9);
});
test("normal choice does not confirm until selection count is three, does not list augments or leaks",()=>{
 const b=fixture();openFour(b);
 assert.deepEqual(b.result("el.inheritList.children.slice(1,-1).map(c=>c.textContent)"),
  ["✓ 유지 · crit","✓ 유지 · quick","✓ 유지 · "+b.result("LEGACY_RESONANCES[0].label"),"＋ 교체 · aura"]);
 assert.deepEqual(b.result("[el.inheritList.children[4].disabled,el.inheritList.children.at(-1).disabled,state.gold]"),[true,false,100]);
 b.run("el.inheritList.children[2].click();el.inheritList.children.at(-1).click();");
 assert.deepEqual(b.result("[el.inheritList.children.at(-1).disabled,state.gold,state.party[0].id]"),[true,100,"bardo"]);
 b.run("el.inheritList.children[4].click();el.inheritList.children.at(-1).click();");
 assert.deepEqual(b.result("[state.gold,state.party[0].id,carry(state.party[0])]"),[80,"kain",["leg_crit","res_storm","leg_aura"]]);
 assert.equal(b.result('state.discoveredResonances.has("res_tycoon")'),false);
});
test("invented unavailable or over-cap selections cannot spend or mutate stats",()=>{
 const b=fixture();openFour(b);
 b.run(`executeInheritance("bardo","kain",20,new Set(["leg_crit","leg_swift","res_nova"]));
 executeInheritance("bardo","kain",20,new Set(["leg_crit","leg_swift","res_storm","leg_aura"]));`);
 assert.deepEqual(b.result("[state.gold,state.party[0].id,state.party[0].eaten]"),[100,"bardo",3]);
});
test("custom confirmation revalidates phase, floor, availability, HP and gold; cancel and stale callbacks do not spend",()=>{
 for(const invalid of [
  "state.phase='battle'", "state.stage++", "state.shopCandidates=[]","donor.hp=0",
  "donor.eaten=2","state.gold=19","el.btnCancelInherit.click()", "state.party[0]={...donor}",
 ]){
  const b=fixture();openFour(b);
  b.run("const confirm=el.inheritList.children.at(-1); "+invalid+"; confirm.click()");
  assert.deepEqual(b.result("[state.gold,state.party[0].id]"),[invalid.includes("19")?19:100,"bardo"],invalid);
 }
 const b=fixture();openFour(b);
 b.run("const confirm=el.inheritList.children.at(-1);confirm.click();confirm.click();");
 assert.deepEqual(b.result("[state.gold,state.party[0].id]"),[80,"kain"]);
});
test("no carried food augment or antibody, battle and stored resonance use real existing resolution",()=>{
 const b=fixture(),x=b.result('stageFinal("saltflats",12,"trio","damage",58329,"aura-retain-speed")');
 assert.deepEqual(b.result('JSON.parse(localStorage.getItem(STORAGE_RESONANCE_KEY))'),["res_storm","res_tycoon"]);
 assert.ok(x.final[0][8].length===5 && x.final[0][8].includes("res_tycoon"));
 assert.ok(x.final[0][0]==="kain");
 assert.ok(Number.isFinite(x.battle.ticks)&&x.battle.ticks>0);
});
test("six actual paid handoffs can choose three resonances without exceeding old transfer slots",()=>{
 const b=fixture();
 b.run(`
 initialize("saltflats",201);state.gold=160;
 const heroes=["bardo","mina","serin","arin","luna","marco","bardo"];
 const keep=[[],["leg_crit"],["leg_crit","leg_regen"],["leg_crit","leg_regen","leg_aura"],
   ["leg_crit","leg_aura","res_fortress"],["leg_crit","res_fortress","res_tycoon"]];
 for(let i=0;i<6;i++){
   const a=heroes[i],n=heroes[i+1],f=2+i*2;
   camp(f,"saltflats");serve(a,"salt_scallop");serve(a,"smoked_eel");
   camp(f+1,"saltflats");serve(a,"salt_scallop");
   const d=state.party[0];state.shopCandidates=[n];
   const src=carry(d), toKeep=keep[i]; const before=state.gold;
   if(!shopAction(n,"inherit"))throw Error("offer");
   el.inheritList.children[0].click();
   if(src.length>3){
     src.slice(0,3).forEach((id,j)=>{if(!toKeep.includes(id))el.inheritList.children[j+1].click();});
     src.forEach((id,j)=>{if(j>=3&&toKeep.includes(id))el.inheritList.children[j+1].click();});
     el.inheritList.children.at(-1).click();
   }
   if(state.party[0].id!==n||state.gold!==before-20)throw Error("invalid swap "+i);
 }
 `);
 assert.deepEqual(b.result("[state.gold,carry(state.party[0]),[...state.discoveredResonances]]"),
  [40,["leg_crit","res_fortress","res_tycoon","leg_swift","res_storm"],
   ["res_fortress","res_tycoon","res_storm"]]);
});
