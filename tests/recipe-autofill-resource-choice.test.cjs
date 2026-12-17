const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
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
  Object.assign(ctx,{ testSettle(){
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function battle(seed) {
      setSeed(seed);beginBattle();
      let f=0;
      while(state.phase==="battle"&&f++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return state.phase;
    }
    function knownCold() {
      state.discoveredDishes.add("결정 젤리 냉채"); // one recipe unlocked in a prior expedition
      localStorage.setItem(STORAGE_CODEX_KEY,JSON.stringify([...state.discoveredDishes]));
    }
    function naturalPrep(seed1,seed2) {
      Math.random=()=>0;
      startNewRun();
      knownCold();
      if(battle(seed1)!=="transition")return {skip:"F1 lost"};
      Math.random=()=>.9;testSettle();
      const opening=state.bag.map(x=>[x.baseId,x.isPrime,x.freshness]);
      if(!opening.some(e=>e[0]==="salt_scallop"&&e[1])||
         !opening.some(e=>e[0]==="smoked_eel"&&!e[1]))return {skip:"requires F1 premium scallop and regular eel"};
      if(battle(seed2)!=="transition")return {skip:"F2 lost"};
      const rolls=[.1,.6];Math.random=()=>rolls.shift()??.9;
      testSettle();
      if(state.phase!=="event"||!el.eventTitle.textContent.includes("지하 식량고"))throw Error("Expected F3 Tomb");
      el.eventChoices.children[1].click();
      Math.random=()=>.9;
      el.btnEventContinue.click();
      const pre=state.bag.map(x=>[x.baseId,x.isPrime,x.freshness,getSellPrice(x)]);
      for(const key of ["smoked_eel","salt_scallop"]){
        if(!pre.some(x=>x[0]===key&&!x[1]&&x[2]===2))return {skip:"requires F2 regular "+key};
      }
      const spent=state.bag.find(x=>x.baseId==="smoked_eel"&&!x.isPrime&&x.freshness===1);
      if(!spent)throw Error("Missing the paid first-floor eel");
      sellItem(spent.uid);
      if(!choose("serin"))throw Error("First hire not offered or not affordable");
      return {pre,cash:state.gold,hp:state.party.map(p=>p.hp)};
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0 || state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function autoSelect() {
      switchTab("cook");
      const row=el.recipeList.children.find(r=>r.innerHTML.includes("결정 젤리 냉채"));
      if(!row)throw Error("Known recipe row missing");
      row.click();
      return state.potUids.map(uid=>state.bag.find(x=>x.uid===uid))
        .map(x=>[x.baseId,x.isPrime,x.freshness,x.qty,getSellPrice(x)]);
    }
    function sellOtherScallop() {
      const remaining=state.bag.find(x=>x.baseId==="salt_scallop");
      if(!remaining)throw Error("No remaining scallop");
      const price=getSellPrice(remaining);
      sellItem(remaining.uid);
      return price;
    }
    function route(seed1,seed2) {
      const first=naturalPrep(seed1,seed2);
      if(first.skip)return first;
      const picked=autoSelect();
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.baseDishName==="결정 젤리 냉채");
      const output=[dish.qualityLabel,dish.hp,dish.atk,dish.def,dish.spdDelta,dish.sellPrice,dish.freshness,dish.augment.id];
      const sold=sellOtherScallop(),after=state.gold,cost=getNextRecruitCost();
      const hired=choose(state.shopCandidates[0]);
      return {first,picked,output,sold,after,cost,hired,party:state.party.map(p=>p.id)};
    }
    function camp(floor,biome) {
      state.biomeId=biome;state.biomeTransitionDone.add(floor);state.visitedEvents.add(floor);
      Math.random=()=>.9;enterPrepStage(floor);knownCold();
    }
    function raw(id,prime,overrides={}) {
      addIngredientToBag(id,prime);
      const item=state.bag.at(-1);
      Object.assign(item,overrides);
      return item;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if (require.main===module) {
  test("actual 1–3F route keeps premium raw value without changing the known finished dish",()=>{
    const g=boot();
    const r=g.read("route(2380164160,4028027968)");
    assert.equal(r.first.cash,28);
    assert.deepEqual(r.first.hp,[133,115]);
    assert.deepEqual(r.picked,[["smoked_eel",false,2,1,14],["salt_scallop",false,2,1,13]]);
    assert.deepEqual(r.output,["★★",28,0,4,.04,45,3,"aug_frostguard"]);
    assert.deepEqual([r.sold,r.after,r.cost,r.hired,r.party],[18,46,45,true,["bardo","serin","mina"]]);
  });

  test("manual input selection still allows either grade of ingredient and pays no extra reward",()=>{
    const g=boot();
    g.run(`
      naturalPrep(2380164160,4028027968);
      const eel=state.bag.find(x=>x.baseId==="smoked_eel");
      const selected=state.bag.find(x=>x.baseId==="salt_scallop"&&x.isPrime);
      addToPot(eel.uid);addToPot(selected.uid);cookNow();
    `);
    assert.deepEqual(g.read("[state.gold,sellOtherScallop(),state.gold]"),[28,13,41]);
    const manualCommon=boot();
    manualCommon.run(`
      naturalPrep(2380164160,4028027968);
      const eel=state.bag.find(x=>x.baseId==="smoked_eel");
      const selected=state.bag.find(x=>x.baseId==="salt_scallop"&&!x.isPrime);
      addToPot(eel.uid);addToPot(selected.uid);cookNow();
    `);
    assert.deepEqual(manualCommon.read("[state.gold,sellOtherScallop(),state.gold]"),[28,18,46]);
  });

  test("autofill does not lower grade to obtain a cheaper ingredient",()=>{
    const g=boot();
    g.run(`camp(13,"saltflats");raw("smoked_eel",true,{freshness:4});raw("salt_scallop",true,{freshness:3});raw("chitin_marrow",false,{freshness:1});`);
    assert.deepEqual(g.read("autoSelect().map(x=>x[0])"),["smoked_eel","salt_scallop"]);
  });

  test("a lower-priced but later-expiring raw item is not spent on the player's behalf",()=>{
    const g=boot();
    g.run(`camp(13,"saltflats");raw("smoked_eel",true,{freshness:4});raw("salt_scallop",true,{freshness:3});raw("chitin_marrow",false,{freshness:4});`);
    assert.deepEqual(g.read("autoSelect().map(x=>x[0])"),["smoked_eel","salt_scallop"]);
  });

  test("autofill preserves each input tier even when a cheaper lower-tier item has equal grade",()=>{
    const g=boot();
    g.run(`camp(13,"saltflats");raw("smoked_eel",true,{freshness:4});raw("salt_scallop",true,{freshness:3});raw("chitin_marrow",false,{freshness:3,tierLv:1,sellPriceBase:17});`);
    assert.deepEqual(g.read("autoSelect().map(x=>x[0])"),["smoked_eel","salt_scallop"]);
  });

  test("full bag substitute cannot leave behind an additional ingredient slot",()=>{
    const g=boot();
    g.run(`
      camp(13,"saltflats");raw("smoked_eel",true,{freshness:3,qty:2});raw("salt_scallop",true,{freshness:3});
      raw("chitin_marrow",false,{freshness:3,qty:2});
      for (const id of ["aged_loin","ember_husk","glow_liver","pressure_jowl","ink_sac"]) raw(id,false);
    `);
    assert.equal(g.run("state.bag.length"),8);
    assert.deepEqual(g.read("autoSelect().map(x=>x[0])"),["smoked_eel","salt_scallop"]);
    g.run("el.btnCookNow.click();");
    assert.equal(g.run("state.bag.length"),8);
  });

  test("even a cheaper total cannot consume a more valuable replacement in either slot",()=>{
    const g=boot();
    g.run(`
      camp(13,"saltflats");raw("smoked_eel",true,{freshness:3,sellPriceBase:30});raw("salt_scallop",true,{freshness:3,sellPriceBase:30});
      raw("frost_nerve",false,{freshness:2,sellPriceBase:40});raw("chitin_marrow",false,{freshness:3,sellPriceBase:20});
    `);
    assert.deepEqual(g.read("autoSelect().map(x=>x[0])"),["smoked_eel","chitin_marrow"]);
  });

  test("a fully tied pair preserves the earlier input; an incomplete recipe does not clear manual slots",()=>{
    const a=boot(),b=boot();
    a.run(`camp(13,"saltflats");raw("smoked_eel",true,{freshness:3});raw("salt_scallop",true,{freshness:3,sellPriceBase:23});raw("chitin_marrow",false,{freshness:3,sellPriceBase:23});`);
    assert.deepEqual(a.read("autoSelect().map(x=>x[0])"),["smoked_eel","salt_scallop"]);
    b.run(`camp(13,"saltflats");const sel=raw("smoked_eel",false);addToPot(sel.uid);switchTab("cook");el.recipeList.children[0].click();`);
    assert.deepEqual(b.read("state.potUids"),[b.run("sel.uid"),null]);
  });
}
