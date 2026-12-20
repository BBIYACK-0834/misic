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
function scoutFixture(config={}){
 initialize("caldera",123);
 state.gold=25;
 state.shopCandidates=["arin","marco","bram"];
 shopAction("arin");
 camp(config.stage||6,"caldera");
 if(config.one)state.party.pop();
 if(config.hasSerin)state.party[1]=instantiateHunter("serin",0,1,25);
 if(config.floorHp!==undefined)state.party[0].hp=config.floorHp;
 else state.party[0].hp=75;
 if(config.dead)state.party[1].hp=0;
 state.shopCandidates=config.list||["kain","luna","bram"];
 state.gold=config.gold??55;
 state.freeRerollAvailable=!!config.free;
 renderShopTab();
 if(config.phase)state.phase=config.phase;
}
function scoutAndRead(cfg,action="scout"){
 scoutFixture(cfg);
 const before={shown:!el.btnScoutHealer.hidden,offers:[...state.shopCandidates],gold:state.gold,party:readParty()};
 setSeed(0xdeadbeae);
 if(action==="scout"||action==="buy"||action==="double")el.btnScoutHealer.click();
 if(action==="double")el.btnScoutHealer.click();
 if(action==="ordinary")el.btnShopReroll.click();
 const mid={shown:!el.btnScoutHealer.hidden,offers:[...state.shopCandidates],gold:state.gold,party:readParty(),free:state.freeRerollAvailable,saved:loadJSON(STORAGE_RUN_KEY,{})};
 if(action==="buy")shopAction("serin");
 return {before,mid,after:snapshot(),next:Math.random()};
}
`;
function scene(cfg={},action){
 const h=boot();h.run(code);
 return h.result("scoutAndRead("+JSON.stringify(cfg)+","+JSON.stringify(action||"scout")+")");
}
test("explicit listed reroll charges 10G and preserves 45G for actual standard hire",()=>{
 const r=scene({},"buy");
 assert(r.before.shown);
 assert.equal(r.mid.gold,45);
 assert.equal(r.mid.offers.length,3);
 assert.equal(new Set(r.mid.offers).size,3);
 assert.equal(r.mid.shown,false);
 assert(r.mid.offers.includes("serin"));
 assert.equal(r.after.gold,0);
 assert(r.after.party.some(p=>p[0]==="serin"));
 assert.equal(r.mid.saved.gold,45);
 assert.deepEqual(r.mid.saved.shopCandidates,r.mid.offers);
});
test("a second/stale click cannot charge again",()=>{
 assert.deepEqual(scene({}, "scout"),scene({}, "double"));
 for(const phase of ["battle","transition","event","biomeChoice","ended"]){
  const r=scene({phase});
  assert.deepEqual(r.mid.offers,r.before.offers);
  assert.equal(r.mid.gold,r.before.gold);
 }
});
test("healthy, poor, dead, one-person, already-offered and late camp cannot use it",()=>{
 for(const cfg of [{gold:54},{dead:true},{one:true},{floorHp:141},{hasSerin:true},{list:["serin","bram","mina"]},{stage:10},{stage:11}]){
  const r=scene(cfg);
  assert.equal(r.before.shown,false,JSON.stringify(cfg));
  assert.equal(r.mid.gold,r.before.gold,JSON.stringify(cfg));
  assert.deepEqual(r.mid.offers,r.before.offers,JSON.stringify(cfg));
 }
 assert(scene({floorHp:140}).before.shown);
});
test("targeted and ordinary paid rerolls draw one matching stock roll",()=>{
 const t=scene({},"scout"),o=scene({},"ordinary");
 assert.equal(t.next,o.next);
 assert.equal(t.mid.gold,o.mid.gold);
 if(o.mid.offers.includes("serin"))assert.deepEqual(t.mid.offers,o.mid.offers);
 else{
  assert.deepEqual(t.mid.offers.slice(0,2),o.mid.offers.slice(0,2));
  assert.equal(t.mid.offers[2],"serin");
 }
});
test("paid specialization leaves an ordinary free reroll available",()=>{
 const r=scene({free:true},"scout"),o=scene({free:true},"ordinary");
 assert.equal(r.mid.gold,45);
 assert.equal(o.mid.gold,55);
 assert.equal(r.mid.free,true);
 assert.equal(o.mid.free,false);
 assert.equal(r.next,o.next);
});
test("unselected option cannot change offers, budget or the next RNG outcome",()=>{
 const a=scene({},"none"),b=scene({},"none");
 assert.deepEqual(a,b);
 assert.deepEqual(a.mid.offers,a.before.offers);
 assert.equal(a.mid.gold,a.before.gold);
});
