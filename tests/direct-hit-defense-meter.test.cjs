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
const code = String.raw`
function buy(id){
 if(!state.shopCandidates.includes(id))return false;
 const n=state.party.length;
 shopAction(id);
 return state.party.length===n+1;
}
function inherit(oldId,freshId){
 const ix=state.party.findIndex(p=>p.id===oldId);
 if(ix<0||state.party[ix].eaten<3||!state.shopCandidates.includes(freshId)||state.gold<20)return false;
 shopAction(freshId,"inherit");
 el.inheritList.children[ix].click();
 return state.party[ix].id===freshId;
}
function useBroth(h,a,b){
 if(!a||!b||!h||h.fullness>0||state.cooksLeftThisStage<1)return false;
 if(a.cat!=="rich"||b.cat!=="umami")throw Error("invalid target ingredient");
 addToPot(a.uid);addToPot(b.uid);el.btnCookNow.click();
 const dish=state.bag.find(x=>x.uid===state.selectedBagUid&&x.augment?.id==="aug_fortify");
 if(!dish)throw Error("native broth cook failed");
 const before=getPassiveStacks(h,"aug_fortify");
 feedMember(h.id,dish.uid);
 if(getPassiveStacks(h,"aug_fortify")!==before+1)throw Error("native broth feed failed");
 return true;
}
function frontFixture(z,ability="fortress",floor=10){
 initialize(z,1716);
 const id=ability==="fortress"?"mina":ability==="shell"?"arin":"bram";
 state.gold=25;state.shopCandidates=[id,"luna","kain"];
 if(!buy(id))throw Error("fixture buyer");
 function train(donor,start){
  camp(start,z);serve(donor,"cloud_breast");serve(donor,"salt_scallop");
  camp(start+1,z);serve(donor,"obsidian_rib");
 }
 if(ability==="fortress"){
  train("mina",2);state.gold=20;state.shopCandidates=["arin","luna","kain"];
  if(!inherit("mina","arin"))throw Error("inherit1");
  train("arin",4);state.gold=20;state.shopCandidates=["bram","luna","kain"];
  if(!inherit("arin","bram"))throw Error("inherit2");
  if(!getPassive(state.party[1],"res_fortress"))throw Error("fixture fort");
 }else if(ability==="shell"){
  train("arin",4);state.gold=20;state.shopCandidates=["bram","luna","kain"];
  if(!inherit("arin","bram"))throw Error("inherit shell");
 }
 camp(floor-1,z);
 const h=state.party[1];
 if(ability!=="plain"&&!useBroth(h,gain("salt_scallop"),gain("aged_loin")))throw Error("fixture cook");
 camp(floor,z);
 if(h.gridCol!==1||h.gridRow!==1){selectFormationCell(h.gridCol,h.gridRow);selectFormationCell(1,1);}
 el.btnStartBattle.click();
 return h;
}
function hitScenario(opts){
 const zone=opts.zone||"redwoodcanopy", floor=opts.floor||10;
 const h=frontFixture(zone,opts.ability,floor);
 const enemy=state.enemies[0];
 h.maxHp=120;h.hp=opts.hp??120;h.def=opts.def??0;
 enemy.atk=opts.atk??40;
 enemy.hp=500;enemy.maxHp=500;enemy.x=h.x+45;enemy.y=h.y;
 enemy.rangeType=opts.ranged?"ranged":"melee";
 el.dpsPanel.open=opts.open!==false;
 Math.random=()=>.5;
 const displayedBefore=el.dpsRows.innerHTML;
 enemyAct(enemy);
 const data={hp:h.hp,stats:state.incomingDamageStats.get(h),display:el.dpsRows.innerHTML,displayedBefore,
  offensive:state.battleStats[h.id],atb:h.atb,reflection:enemy.hp};
 if(opts.follow){
  state.enemies.forEach(e=>e.hp=0);
  stepCombat(1/30);
  data.wave=state.subWave;
  data.afterWave=state.incomingDamageStats.get(h);
  camp(11,zone);el.btnStartBattle.click();
  data.afterNext=state.incomingDamageStats.get(h)??null;
  data.displayNext=el.dpsRows.innerHTML;
 }
 return data;
}
function hazardScenario(){
 const h=frontFixture("magmariver","plain",6);
 state.party.forEach(p=>{p.x=45;p.y=240;p.atb=0;p.hp=p.maxHp;});
 state.enemies.forEach(e=>{e.x=1015;e.y=240;e.atb=0;});
 const prior=h.hp;
 state.biomeTickClock=4;
 stepCombat(1/30);
 renderDpsMeter();
 return {before:prior,after:h.hp,tracked:state.incomingDamageStats.get(h)??null,shown:el.dpsRows.innerHTML.includes("직격 HP")};
}
function bodyScenario(){
 const h=frontFixture("saltflats","plain",6),enemy=state.enemies[0];
 h.hp=h.maxHp;
 enemy.x=h.x+40;enemy.y=h.y;
 Math.random=()=>.5;
 enemyAct(enemy);
 const next=instantiateHunter(h.id,h.gridCol,h.gridRow,45);
 state.party[1]=next;
 renderDpsMeter();
 const first={old:state.incomingDamageStats.get(h),new:state.incomingDamageStats.get(next)??null,shown:el.dpsRows.innerHTML.includes("직격 HP")};
 enemyAct(enemy);
 return {first,new:state.incomingDamageStats.get(next)};
}
`;
const run=x=>{const h=boot();h.run(code);return h.result(x);};
const caseHit=(o={})=>run("hitScenario("+JSON.stringify(o)+")");
test("actual fortress plus cooked coat inside front-line terrain measures 21 lost and 13 protected",()=>{
 const r=caseHit();
 assert.equal(r.hp,99);
 assert.deepEqual(r.stats,{lost:21,prevented:13});
 assert(!r.displayedBefore.includes("직격 HP"));
 assert(r.display.includes("직격 HP −21 · 방어 특성으로 13 HP 보호"));
 assert.equal(r.reflection,490); // current DEF set to zero, fortress minimum reflection stays 10
 assert.equal(r.offensive.dmg,10);
});
test("requires HP to be genuinely saved: partial lethal clipping counts three or zero",()=>{
 let r=caseHit({hp:24});
 assert.deepEqual(r.stats,{lost:21,prevented:3});
 r=caseHit({hp:5});
 assert.deepEqual(r.stats,{lost:5,prevented:0});
 assert.equal(r.hp,0);
});
test("plain armor and terrain keep protecting without being attributed to the special traits",()=>{
 let r=caseHit({ability:"plain",zone:"geysermarsh",ranged:true,def:12});
 assert.deepEqual(r.stats,{lost:23,prevented:0});
 r=caseHit({ability:"shell",zone:"saltflats"});
 assert.deepEqual(r.stats,{lost:29,prevented:11});
 r=caseHit({atk:3});
 assert.deepEqual(r.stats,{lost:2,prevented:1});
});
test("wave two keeps the count, next sortie resets it, closed summary does not need a per-hit redraw",()=>{
 const r=caseHit({follow:true,open:false});
 assert.deepEqual(r.afterWave,r.stats);assert.equal(r.wave,2);
 assert.equal(r.afterNext,null);assert(!r.displayNext.includes("직격 HP"));
 assert(!r.display.includes("직격 HP"));
});
test("only direct enemy hits; native burn is intentionally excluded",()=>{
 const r=run("hazardScenario()");
 assert(r.after<r.before);
 assert.equal(r.tracked,null);assert(!r.shown);
});
test("an incoming ledger belongs to a party member instance, not a reused roster id",()=>{
 const r=run("bodyScenario()");
 assert(r.first.old.lost>0);
 assert.equal(r.first.new,null);assert(!r.first.shown);
 assert(r.new.lost>0);
});
