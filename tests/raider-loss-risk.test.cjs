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

function raid(setup="",zone="saltflats"){
  const g=boot();
  g.run(`
    initialize("${zone}",1234);
    state.gold=25;state.shopCandidates=["serin","luna","marco"];shopAction("serin");
    state.gold=20;
    ${setup}
    state.visitedEvents.delete(4);
    Math.random=()=>0;enterPrepStage(4);
  `);
  assert.equal(g.run("state.phase"),"event");
  assert.equal(g.run("el.eventTitle.textContent"),"어둠의 도굴단 습격!");
  assert.deepEqual(g.result("[canvas.width,canvas.height]"),[1060,340]);
  return g;
}

const oldScallop="const scallop=gain('salt_scallop');scallop.freshness=1;";
const realSoup="const recipe=TAG_RECIPES.find(r=>r.name==='온천수 수란 탕');addDishToBag(recipe,1,'★★');";
const mark=(g,index)=>g.run(`el.eventChoices.children[${index}].innerHTML`);

test("both real escape outcomes can cross the next hire threshold shown by the loss range",()=>{
  const [cheap,valuable]=[raid(oldScallop+realSoup),raid(oldScallop+realSoup)];
  assert.match(mark(cheap,0),/<br><span>넘기는 음식 1개: 판매가 8–43G · 회복 요리도 대상/);
  assert.match(mark(cheap,1),/실패 시 잃는 음식 1개: 판매가 8–43G · 회복 요리도 대상/);
  for(const [g,roll] of [[cheap,.1],[valuable,.9]]){
    g.run(`Math.random=()=>${roll};el.eventChoices.children[0].click();el.btnEventContinue.click();
      sellItem(state.bag[0].uid);
    `);
  }
  assert.deepEqual([cheap.run("state.gold"),valuable.run("state.gold")],[63,28]);
  cheap.run("shopAction(state.shopCandidates[0]);");
  valuable.run("shopAction(state.shopCandidates[0]);");
  assert.deepEqual([cheap.run("state.party.length"),valuable.run("state.party.length")],[3,2]);
});

test("curse is sure surrender only; failed fight can take the live heal dish",()=>{
  const setup=oldScallop+realSoup+"convertToSpoiled(scallop);";
  const flee=raid(setup),fight=raid(setup);
  assert.match(mark(flee,0),/넘기는 음식 1개: 상한 음식 · 판매가 0G/);
  assert.doesNotMatch(mark(flee,0),/회복 요리도 대상/);
  assert.match(mark(fight,1),/실패 시 잃는 음식 1개: 판매가 0–43G · 회복 요리도 대상/);
  flee.run("Math.random=()=>.99;el.eventChoices.children[0].click();");
  fight.run("Math.random=()=>.99;el.eventChoices.children[1].click();");
  assert.equal(flee.run("state.bag[0].baseDishName"),"온천수 수란 탕");
  assert.equal(fight.run("state.bag[0].isSpoiled"),true);
  assert.equal(flee.run("state.gold"),20);
  assert.equal(fight.run("state.gold"),20);
});

test("the current regional per-portion price applies, not ingredient count times value",()=>{
  const g=raid(oldScallop+realSoup+"scallop.qty=8;","abyssreef");
  assert.match(mark(g,0),/넘기는 음식 1개: 판매가 10–52G/);
  g.run("Math.random=()=>0;el.eventChoices.children[0].click();");
  assert.equal(g.run("state.bag.find(x=>x.baseId==='salt_scallop').qty"),7);
  assert.equal(g.run("state.bag.find(x=>x.baseDishName==='온천수 수란 탕').qty"),1);
});

test("victory still grants native 25G and local food, and no injury occurs",()=>{
  const g=raid(realSoup);
  assert.match(mark(g,1),/실패 시 잃는 음식 1개: 판매가 43G · 회복 요리도 대상/);
  const originalHP=g.result("state.party.map(x=>x.hp)");
  g.run("Math.random=()=>0;el.eventChoices.children[1].click();");
  assert.equal(g.run("state.gold"),45);
  assert.equal(g.run("state.bag.length"),2);
  assert.deepEqual(g.result("state.party.map(x=>x.hp)"),originalHP);
});

test("bag emptied or only contains a rotten recovery dish never claims fresh healing is at risk",()=>{
  const g=raid(),rot=raid(realSoup+"convertToSpoiled(state.bag[0]);");
  [0,1].forEach(i=>assert.doesNotMatch(mark(g,i),/판매가/));
  assert.match(mark(rot,1),/실패 시 잃는 음식 1개: 판매가 0G/);
  assert.doesNotMatch(mark(rot,1),/회복 요리도 대상/);
});

test("quote selection makes no random draw or save and other event cards stay free of it",()=>{
  const g=raid(realSoup);
  const pure=g.result(`(()=>{
    const before=JSON.stringify(snapshot()),saved=localStorage.getItem(STORAGE_RUN_KEY);
    let draws=0; Math.random=()=>{draws++;return .30;};
    formatRaiderInventoryRisk(true);formatRaiderInventoryRisk(false);
    const unchanged=before===JSON.stringify(snapshot())&&saved===localStorage.getItem(STORAGE_RUN_KEY);
    return {draws,unchanged};
  })()`);
  assert.deepEqual(pure,{draws:0,unchanged:true});
  g.run("openSurvivalEvent(state.stage);");
  assert.match(g.run("el.eventTitle.textContent"),/이상 폭염/);
  [0,1].forEach(i=>assert.doesNotMatch(mark(g,i),/실패 시 잃는 음식 1개|넘기는 음식 1개/));
});
