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
  Object.assign(ctx,{ testSettle:()=>fire(750) });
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
    function fights(seed,settle=true) {
      setSeed(seed);el.btnStartBattle.click();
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
  run(String.raw`
function markedItem(){
  return state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.cat==="ferment"&&x.freshness===2).sort((a,b)=>b.sellPriceBase-a.sellPriceBase||b.qty-a.qty||a.uid-b.uid)[0];
}
function clickCold(item,act=true){
  switchTab("bag");state.selectedBagUid=item.uid;renderBagTab();
  const box=el.bagDetailPanel.innerHTML;
  if(act&&box.includes("btn-cold-ferment-aging"))document.getElementById("btn-cold-ferment-aging").click();
  return box.includes("btn-cold-ferment-aging");
}
function observeDecay(attackSeed,chosen=null){
  const original=decayIngredientFreshness;
  let aging=null;
  function read(){
    return state.bag.map(x=>[x.uid,x.baseId||x.baseDishName,x.freshness,x.qty,!!x.isSpoiled,!!x.isPrime,getSellPrice(x),x.tierLv||1]);
  }
  decayIngredientFreshness=()=>{
    const from=read(),before=Math.random;const rolls=[];
    Math.random=()=>{const q=before();rolls.push(q);return q;};
    try{original();}finally{Math.random=before;}
    aging={from,to:read(),rolls,freeze:getBiomeTrait().freezeChance||0,chosen};
  };
  try{return {combat:fights(attackSeed),aging};}
  finally{decayIngredientFreshness=original;}
}
function targeted(zone,seed,max=6){
  initialize(zone,seed);
  const events=[];
  for(let j=0;j<max;j++){
    const f=state.stage,raw=markedItem();
    if(raw){
      const picked=[raw.uid,raw.baseId,raw.qty,!!raw.isPrime,raw.tierLv||1];
      const shown=clickCold(raw);
      const saved=localStorage.getItem(STORAGE_RUN_KEY);
      const data=observeDecay((seed+f*0xc01d29)>>>0,picked);
      return {f,picked,shown,saved,events,...data};
    }
    const data=observeDecay((seed+f*0xc01d29)>>>0);
    events.push([f,data.combat.phase,data.combat.enemyDrops]);
    if(data.combat.phase!=="transition")return null;
  }
  return null;
}
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

test("two native Aurora clears: a selected prime gel matures despite a cold win and leaves the other stacks alone",()=>{
  const h=boot();
  const value=h.result('targeted("aurorasea",2)');
  assert.equal(value.f,2);
  assert.equal(value.combat.phase,"transition");
  assert.equal(value.shown,true);
  assert.deepEqual(value.picked,[4,"starlight_gel",1,true,1]);
  assert.deepEqual(value.aging.rolls,[0.20107000251300633]);
  assert.equal(value.aging.freeze,.5);
  assert.deepEqual(value.aging.to.filter(x=>x[0]!==4),value.aging.from.filter(x=>x[0]!==4));
  assert.deepEqual(value.aging.from.find(x=>x[0]===4).slice(1,7),["starlight_gel",2,1,false,true,29]);
  assert.deepEqual(value.aging.to.find(x=>x[0]===4).slice(1,7),["starlight_gel",1,1,false,true,65]);
  assert.equal(JSON.parse(value.saved).coldFermentAging.uid,4);
  assert.equal(h.result("state.coldFermentAging"),null);
  assert.equal(JSON.parse(h.storage.get(h.run("STORAGE_RUN_KEY"))).coldFermentAging,undefined);
});

test("actual shop purchases at the next camp consume the normal 25G and 45G from a matured prime gel sale",()=>{
  const h=boot();
  const v=h.result(`(() => {
     const r=targeted("aurorasea",2),price=getSellPrice(state.bag.find(x=>x.uid===r.picked[0]));
     const before=state.gold;
     sellItem(r.picked[0]);
     const after=state.gold,first=state.shopCandidates[0];
     shopAction(first);
     const middle=state.gold;
     shopAction(state.shopCandidates[0]);
     return [state.stage,before,price,after,middle,state.gold,state.party.length];
  })()`);
  assert.deepEqual(v,[3,27,65,92,67,22,3]);
});

test("only one prep stack is reserved, cancellation works, and a natural aging roll is not applied twice",()=>{
  const h=boot();
  const v=h.result(`(() => {
    camp(3,"aurorasea");
    const a=gain("starlight_gel"), b=gain("ink_sac");
    b.freshness=2;
    clickCold(a);const first=getColdFermentAgingItem().uid;
    clickCold(b);const second=getColdFermentAgingItem().uid;
    clickCold(b);const cancelled=getColdFermentAgingItem();
    clickCold(a);
    let rolls=0;Math.random=()=>{rolls++;return .8;};
    decayIngredientFreshness();
    return {first,second,cancelled,rolls,aged:[a.freshness,b.freshness],plan:state.coldFermentAging};
  })()`);
  assert.notEqual(v.first,v.second);
  assert.equal(v.cancelled,null);
  assert.equal(v.rolls,1);
  assert.deepEqual(v.aged,[1,1]);
  assert.equal(v.plan,null);
});

test("reload retains a valid pending reservation and a sold ingredient cannot apply a dangling choice",()=>{
  const a=boot();
  a.run('camp(4,"aurorasea");const a= gain("starlight_gel"); const b=gain("ink_sac");b.freshness=2;clickCold(a);');
  const old=a.result('state.coldFermentAging');
  const b=boot(a.storage);
  assert.deepEqual(b.result('state.coldFermentAging'),old);
  b.run('sellItem(state.coldFermentAging.uid);Math.random=()=>.2;decayIngredientFreshness();');
  assert.deepEqual(b.result('[markedItem().baseId,markedItem().freshness,state.coldFermentAging]'),["ink_sac",2,null]);
});

test("no choice for cooked, spoiled, or already ripe stock; no cooling protection beyond the one selected clear",()=>{
  const h=boot();
  const v=h.result(`(() => {
    camp(3,"aurorasea");
    const gel=gain("starlight_gel");
    const other=gain("ferment_tongue");convertToSpoiled(other);
    const dishId=addDishToBag(TAG_RECIPES.find(x=>x.preserveType==="aging"),1,"★★");
    const dish=state.bag.find(x=>x.uid===dishId);dish.freshness=2;
    const outset=[clickCold(other,false),clickCold(dish,false)];
    clickCold(gel);
    Math.random=()=>.2;decayIngredientFreshness();
    const now=[gel.freshness,clickCold(gel,false),getColdFermentAgingItem()];
    Math.random=()=>.8;decayIngredientFreshness();
    return [outset,now,gel.isSpoiled,gel.freshness];
  })()`);
  assert.deepEqual(v,[[false,false],[1,false,null],true,0]);
});

test("same ingredient outside cold or outside preparation cannot schedule aging",()=>{
  const h=boot();
  const v=h.result(`(() => {
    camp(3,"sporemire");const a=gain("starlight_gel");let seen=clickCold(a,false);
    camp(4,"aurorasea");beginBattle();seen=seen||clickCold(a,false);
    return [seen,state.coldFermentAging];
  })()`);
  assert.deepEqual(v,[false,null]);
});

test("a carried ferment stack can use the same plan in Crevasse, with no changes to its cold native item",()=>{
  const h=boot();
  const got=h.result(`(() => {
    camp(11,"aurorasea");
    const stock=gain("starlight_gel");
    camp(12,"crevasse");
    const local=gain("aged_loin"),initial=local.freshness;
    const shown=clickCold(stock);
    Math.random=()=>.1;decayIngredientFreshness();
    return [shown,stock.freshness,initial,local.freshness,state.coldFermentAging];
  })()`);
  assert.deepEqual(got,[true,1,5,5,null]);
});
