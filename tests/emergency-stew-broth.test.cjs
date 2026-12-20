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
function focusedScenario(cfg={}){
 const zone=cfg.zone||"saltflats", floor=cfg.floor||6;
 initialize(zone,0xbf4545);
 if(cfg.who){
   state.gold=25;
   state.shopCandidates=[cfg.who,"kain","luna"];
   shopAction(cfg.who);
 }
 camp(floor,zone);
 if(cfg.who!=="mina"&&cfg.who!=="bram"){
  state.gold=25;state.shopCandidates=["kain","marco","luna"];shopAction("kain");
 }
 const p=state.party.find(h=>h.id===(cfg.who||"bardo"));
 const other=state.party.find(h=>h!==p);
 gain("salt_scallop");gain(cfg.otherRecipe?"aged_loin":"salt_scallop");
 if(cfg.endOfShelf){decayIngredientFreshness();decayIngredientFreshness();}
 addToPot(state.bag[0].uid);
 addToPot(state.bag.at(-1).uid);
 el.btnCookNow.click();
 const food=state.bag.find(x=>x.uid===state.selectedBagUid);
 if(!food?.isDish)throw Error("missing made dish");
 if(cfg.count)food.qty=cfg.count; // legal normalized stack fixture
 if(cfg.spoil)convertToSpoiled(food);
 if(cfg.raw!==false)serve(p.id,"aged_loin");
 if(cfg.fullness!==undefined)p.fullness=cfg.fullness;
 p.hp=cfg.hp??(p.maxHp-(cfg.hurtBy??65));
 other.hp=other.maxHp-33;
 state.selectedBagUid=food.uid;
 if(cfg.battle)el.btnStartBattle.click();
 if(cfg.phase)state.phase=cfg.phase;
 const read=()=>({
  p:{hp:p.hp,max:p.maxHp,atk:p.atk,def:p.def,spd:p.spd,crit:p.crit,full:p.fullness,eaten:p.eaten,passives:[...p.passives],ledger:[p.foodHp,p.foodAtk,p.foodDef,p.foodSpd,p.foodCrit]},
  other:other.hp,bag:state.bag.filter(x=>x.uid===food.uid).map(x=>[x.qty,x.freshness,x.isSpoiled]),cooks:state.cooksLeftThisStage,gold:state.gold,
 });
 const before=read();
 document.getElementById("detail-feed-btns").children.length=0;
 renderBagTab();
 const box=document.getElementById("detail-feed-btns");
 const optional=box.children.findLast(b=>b.textContent.includes(p.name+" 국물만"));
 const full=box.children.findLast(b=>b.textContent.includes(p.name+" 먹이기"));
 const invoke=()=>{
  if(cfg.fullMeal)full.click();
  else if(cfg.direct)drinkEmergencyBroth(p.id,food.uid);
  else optional?.click();
 };
 if(cfg.stale){p.fullness=2;}
 if(cfg.action!==false)invoke();
 if(cfg.double)invoke();
 return {before,after:read(),shown:!!optional,dish:{pct:food.healPct,price:getSellPrice(food),name:food.baseDishName,quality:food.qualityLabel},log:el.logTicker.textContent};
}
`;
function ix(cfg={}){
 const h=boot();h.run(code);
 return h.result("focusedScenario("+JSON.stringify(cfg)+")");
}
test("native cook and bag click consume exactly one real emergency stew for half-healing, never permanent stats",()=>{
 const r=ix({count:2});
 assert(r.shown);
 const expected=Math.round(r.before.p.max*r.dish.pct*.5);
 assert.equal(r.after.p.hp-r.before.p.hp,expected);
 assert.deepEqual(r.after.p,{...r.before.p,hp:r.before.p.hp+expected,full:2,eaten:r.before.p.eaten+1});
 assert.deepEqual(r.after.bag,[[1,r.before.bag[0][1],false]]);
 assert.equal(r.before.other,r.after.other);assert.equal(r.before.cooks,r.after.cooks);assert.equal(r.before.gold,r.after.gold);
});
test("half serving uses the regional healing multiplier, caps actual recovery and does not trigger Mina",()=>{
 const r=ix({who:"mina",zone:"sapforest"});
 assert.equal(r.after.p.hp-r.before.p.hp,Math.round(r.before.p.max*r.dish.pct*1.25*.5));
 assert.equal(r.after.other,r.before.other);
 const s=ix({hurtBy:6});
 assert.equal(s.after.p.hp-s.before.p.hp,6);
 assert(s.log.includes("+6 HP"));
});
test("one-star emergency stew uses the stored dish recovery rate instead of assuming every portion is 25%",()=>{
  const r=ix({endOfShelf:true});
  assert.equal(r.dish.quality,"★");
  assert.equal(r.after.p.hp-r.before.p.hp,Math.round(r.before.p.max*r.dish.pct*.5));
});
test("full-health button is harmless; defeated or inapplicable recipients never change food/state",()=>{
 for(const cfg of [{hurtBy:0},{hp:0},{fullness:2},{fullness:0},{spoil:true},{otherRecipe:true},{phase:"event"},{phase:"transition"},{phase:"ended"}]){
  const r=ix({...cfg,direct:true});
  assert.deepEqual(r.before,r.after,JSON.stringify(cfg));
  if(cfg.hurtBy!==0)assert(!r.shown,JSON.stringify(cfg));
 }
});
test("stale and double clicks cannot consume the group again, native battle click still works",()=>{
 const r=ix({count:2,stale:true});
 assert.deepEqual(r.after,{...r.before,p:{...r.before.p,full:2}});
 const a=ix({count:2,battle:true,double:true}),b=ix({count:2,battle:true});
 assert.deepEqual(a,b);
 assert.equal(a.after.bag[0][0],1);
 assert(a.after.p.hp>a.before.p.hp);
});
test("a normal whole stew still requires two fullness and applies its existing permanent stats",()=>{
 const a=ix({raw:false,fullMeal:true});
 assert(!a.shown);
 assert(a.after.p.max>a.before.p.max);
 assert(a.after.p.atk>a.before.p.atk);
 assert.equal(a.after.p.full,2);
 assert.deepEqual(a.after.bag,[]);
 const b=ix({fullMeal:true});
 assert.deepEqual(b.before,b.after);
});
test("the nondefault option never consumes data merely by rendering",()=>{
 const r=ix({action:false});
 assert(r.shown);
 assert.deepEqual(r.before,r.after);
});
