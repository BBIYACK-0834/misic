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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime])};
    }
    function settle(event=null) {
      const rolls=event===null?[]:[.1,event];
      Math.random=()=>rolls.shift()??.9;
      testSettle();
    }
    function dismiss() {
      Math.random=()=>.9;
      el.btnEventContinue.click();
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function feedAll(id) {
      for(const item of [...state.bag]) for(let i=item.qty;i>0;i--)feedMember(id,item.uid);
      if(state.bag.length)throw Error("expected actual F1/F2 food to fit the stomach budget");
    }
    function bag() {return state.bag.map(x=>[x.baseId||x.baseDishName,x.isPrime||false,x.freshness,getSellPrice(x),x.qty]);}
    function route(seed1,seed2,seed3,draw) {
      Math.random=()=>0;startNewRun();
      const first=fight(seed1); if(first.phase!=="transition")return {skip:"F1 lost"};
      settle();
      feedAll("bardo");
      const second=fight(seed2);if(second.phase!=="transition")return {skip:"F2 lost"};
      settle(.6);
      if(!el.eventTitle.textContent.includes("지하 식량고"))throw Error("F3 Tomb needed");
      el.eventChoices.children[1].click();dismiss();
      if(!choose("serin"))throw Error("first hire failed");
      feedAll("bardo");
      const third=fight(seed3);if(third.phase!=="transition")return {skip:"F3 lost"};
      settle(.05);
      if(!el.eventTitle.textContent.includes("도굴단 습격"))throw Error("F4 Raiders needed");
      const before=bag();
      if(before.length!==2||before.some(x=>x[4]!==1)||!before.some(x=>x[1])||!before.some(x=>!x[1]))return {skip:"F3 no mixed-grade two-portion loot"};
      Math.random=()=>draw;
      const balance=state.gold;
      el.eventChoices.children[0].click();
      const leftover=bag(), event=el.eventOutcomeText.textContent;
      dismiss();
      const sell=state.bag[0];
      sellItem(sell.uid);
      const after=state.gold,cost=getNextRecruitCost();
      const hired=choose("mina");
      return {first,second,third,before,leftover,event,balance,after,cost,hired,roster:state.party.map(x=>[x.id,x.hp])};
    }
    function action(choice,draws) {
      const ev=SURVIVAL_EVENTS.find(x=>x.id==="raiders");
      let count=0;
      Math.random=()=>draws[count++]??.9;
      const text=ev.choices[choice].run();
      return {text,count,bag:bag(),gold:state.gold,hp:state.party.map(p=>p.hp)};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if (require.main===module) {
  const prices = `
    camp(4);addIngredientToBag("salt_scallop",true);addIngredientToBag("smoked_eel");
    state.bag[0].freshness=3;state.bag[1].freshness=2;
  `;

  test("three live floors lead to a real 4F surrender that retains the 45G third-hunter option",()=>{
    const r=boot().read("route(2654435761,197155665,1013904223,.1)");
    assert.deepEqual(r.third.drops,[["salt_scallop",true],["smoked_eel",false]]);
    assert.deepEqual(r.before,[["salt_scallop",true,3,22,1],["smoked_eel",false,2,14,1]]);
    assert.deepEqual(r.leftover,[["salt_scallop",true,3,22,1]]);
    assert.deepEqual([r.balance,r.after,r.cost,r.hired,r.roster],[26,48,45,true,[["bardo",183],["serin",115],["mina",132]]]);
  });

  test("surrender uses current sale price and consumes one portion with the old draw budget",()=>{
    const g=boot();g.run(prices+"state.bag[1].qty=2;");
    const r=g.read("action(0,[.1])");
    assert.deepEqual(r.bag,[["salt_scallop",true,3,22,1],["smoked_eel",false,2,14,1]]);
    assert.deepEqual([r.count,r.gold,r.hp],[1,15,[195]]);
  });

  test("equal-value current surrender still draws a random slot",()=>{
    for(const [draw,left] of [[.1,"smoked_eel"],[.9,"salt_scallop"]]){
      const g=boot();g.run(prices+"state.bag[0].sellPriceBase=14;");
      const r=g.read("action(0,["+draw+"])");
      assert.deepEqual([r.count,r.bag[0][0]],[1,left]);
    }
  });

  test("spoiled items are still thrown first without drawing or consuming another item",()=>{
    const g=boot();g.run(prices+"convertToSpoiled(state.bag[0]); convertToSpoiled(state.bag[1]);");
    const r=g.read("action(0,[.99])");
    assert.deepEqual([r.count,r.bag[0][0],r.bag[0][2],r.hp],[0,"smoked_eel",0,[195]]);
    assert.match(r.text,/배탈이 나 도망/);
  });

  test("empty handover keeps the existing HP loss and uses no RNG",()=>{
    const g=boot();
    g.run("camp(4)");
    const r=g.read("action(0,[.2])");
    assert.deepEqual([r.count,r.bag,r.gold,r.hp],[0,[],15,[166]]);
  });

  test("gambling loss still chooses any item and deals the same HP cost, not the cheap handover rule",()=>{
    const g=boot();g.run(prices);
    const r=g.read("action(1,[.9,.1])");
    assert.deepEqual([r.count,r.bag,r.gold,r.hp],[2,[["smoked_eel",false,2,14,1]],15,[156]]);
    assert.match(r.text,/관자.*강탈/);
  });

  test("fight success still pays 25G and its ordinary regional ingredient without changing HP",()=>{
    const g=boot();g.run(prices);
    const r=g.read("action(1,[.1,.9,.1])");
    assert.deepEqual([r.count,r.gold,r.hp],[3,40,[195]]);
    assert.ok(r.bag.some(x=>x[0]==="smoked_eel"&&x[2]===3));
  });

  test("current-ferment-sale value, not shortest shelf life, selects the item to retain",()=>{
    const g=boot();
    g.run('camp(34,"abyssreef");addIngredientToBag("glow_liver");addIngredientToBag("pearl_claw");state.bag[0].freshness=1;');
    const prior=g.read("bag()");
    assert.ok(prior[0][3]>prior[1][3]);
    const r=g.read("action(0,[.1])");
    assert.deepEqual(r.bag,[prior[0]]);
  });
}
