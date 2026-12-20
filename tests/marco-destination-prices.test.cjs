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

  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

function scout(prep = "", budget = 23) {
  const g = boot();
  g.run(`
    initialize("caldera",122);
    state.gold=25;state.shopCandidates=["marco","serin","luna"];shopAction("marco");
    camp(10,"caldera");
    state.gold=${budget};
    state.visitedEvents.add(11);state.biomeTransitionDone.delete(11);
    pickCandidateBiomes=()=>[BIOMES.saltflats,BIOMES.abyssreef];
    ${prep}
  `);
  return g;
}

function advance(g) {
  g.run(`
    el.btnStartBattle.click();state.subWave=2;
    state.enemies=spawnEnemiesForSubWave(10,2,true);
    state.enemies.forEach(e=>{e.hp=0;e.dropped=true});
    stepCombat(1/30);
  `);
  g.fire(750);
  assert.equal(g.run("state.phase"),"biomeChoice");
  assert.equal(g.run("state.stage"),11);
}

test("boss settlement ages before preview and the premium can cross the real 45G hire threshold",()=>{
  const before = 'const gel=gain("ferment_tongue");gel.freshness=2;gel.sellPriceBase=10;state.groundDrops=[];';
  const [a,b]=[scout(before,18),scout(before,18)];
  for(const g of [a,b])advance(g);
  assert.deepEqual(a.result("state.bag.map(x=>[x.baseId,x.freshness])"),[["ferment_tongue",1]]);
  assert.equal(a.run("state.gold"),26);
  const markup=a.run("el.biomeChoiceCards.children.map(c=>c.innerHTML)");
  assert.match(markup[0],/전량 판매 \+18G \(합계 44G\) · 45G 영입비까지 1G 부족/);
  assert.match(markup[1],/전량 판매 \+22G \(합계 48G\) · 45G 영입비 충당 가능/);
  [a,b].forEach((g,i)=>g.run(`
    el.biomeChoiceCards.children[${i}].click();
    sellItem(state.bag[0].uid);
    const cost=getNextRecruitCost();if(state.gold>=cost)shopAction(state.shopCandidates[0]);
  `));
  assert.deepEqual([a.run("state.gold"),b.run("state.gold")],[44,3]);
  assert.deepEqual([a.run("state.party.length"),b.run("state.party.length")],[2,3]);
});

test("same pricing rounds each portion, includes aged and permanent dishes, excludes spoiled",()=>{
  const g=scout(`
    const raw=gain("salt_scallop");raw.qty=3;raw.freshness=2;raw.sellPriceBase=11;
    const aging=TAG_RECIPES.find(x=>x.preserveType==="aging"),permanent=TAG_RECIPES.find(x=>x.shelfLife==null);
    addDishToBag(aging,1,"★★");addDishToBag(permanent,1,"★★");
    const aged=state.bag.find(x=>x.isAgingDish);aged.freshness=1;aged.sellPrice=17;
    const stable=state.bag.find(x=>x.isPermanent);stable.sellPrice=19;
    const curse=gain("smoked_eel");convertToSpoiled(curse);curse.qty=99;
    openBiomeChoiceModal([BIOMES.saltflats,BIOMES.abyssreef]);
  `);
  assert.match(g.run("el.biomeChoiceCards.children[0].innerHTML"),/전량 판매 \+73G \(합계 96G\)/);
  assert.match(g.run("el.biomeChoiceCards.children[1].innerHTML"),/전량 판매 \+89G \(합계 112G\)/);
  g.run(`el.biomeChoiceCards.children[1].click();
    for(const x of [...state.bag])if(!x.isSpoiled)for(let n=x.qty;n>0;n--)sellItem(x.uid);`);
  assert.equal(g.run("state.gold"),112);
  assert.equal(g.run("state.bag[0].qty"),99);
});

test("quote paints without draws, spending, mutation or saving",()=>{
  const g=scout('gain("ferment_tongue",true);const before=JSON.stringify(snapshot()), saved=localStorage.getItem(STORAGE_RUN_KEY);');
  const verdict=g.result(`(()=>{
    const old=Math.random;let calls=0;Math.random=()=>{calls++;return .75;};
    const s=JSON.stringify({bag:state.bag,party:state.party,stage:state.stage,g:state.gold,bio:state.biomeId});
    openBiomeChoiceModal([BIOMES.ambercanyon,BIOMES.saltflats]);
    Math.random=old;
    return [calls,s===JSON.stringify({bag:state.bag,party:state.party,stage:state.stage,g:state.gold,bio:state.biomeId}),
      saved===localStorage.getItem(STORAGE_RUN_KEY),el.biomeChoiceCards.children.length];
  })()`);
  assert.deepEqual(verdict,[0,true,true,2]);
});

test("empty or curse-only bag hides receipt; full party shows value but no nonexistent hire",()=>{
  const g=scout();
  for(const setup of ["",'const bad=gain("salt_scallop");convertToSpoiled(bad);']){
    g.run(setup+"openBiomeChoiceModal([BIOMES.saltflats,BIOMES.abyssreef]);");
    assert.doesNotMatch(g.run("el.biomeChoiceCards.children[1].innerHTML"),/이동 직후/);
  }
  g.run(`gain("smoked_eel");state.party.push(instantiateHunter("luna"),instantiateHunter("mina"),instantiateHunter("kain"));
    openBiomeChoiceModal([BIOMES.saltflats,BIOMES.abyssreef]);`);
  const quote=g.run("el.biomeChoiceCards.children[1].innerHTML");
  assert.match(quote,/이동 직후/);assert.doesNotMatch(quote,/영입비/);
});

test("destination event remains distinct: quote explicitly does not predict it",()=>{
  const g=scout('gain("smoked_eel");state.stage=11;openBiomeChoiceModal([BIOMES.saltflats,BIOMES.abyssreef]);');
  assert.match(g.run("el.biomeChoiceCards.children[1].innerHTML"),/이동 직후, 이벤트 전/);
  g.run(`state.visitedEvents.delete(state.stage);state.biomeTransitionDone.add(state.stage);
    Math.random=()=>0;el.biomeChoiceCards.children[1].click();`);
  assert.equal(g.run("state.phase"),"event");
  assert.equal(g.run("state.biomeId"),"abyssreef");
  assert.equal(g.run("state.gold"),23);
});

test("matching destination totals add no clutter even with sellable food",()=>{
  const g=scout('gain("smoked_eel");openBiomeChoiceModal([BIOMES.saltflats,BIOMES.cloudsea]);');
  assert.equal(g.run("getBiomeChoiceSaleTotal(BIOMES.saltflats)"),17);
  assert.equal(g.run("el.biomeChoiceCards.children.length"),2);
  for(const markup of g.run("el.biomeChoiceCards.children.map(x=>x.innerHTML)")){
    assert.doesNotMatch(markup,/이동 직후/);
  }
});
