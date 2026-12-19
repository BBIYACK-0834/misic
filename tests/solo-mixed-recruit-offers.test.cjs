const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map();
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
    setTimeout() {}, clearTimeout() {},
    requestAnimationFrame() {}, window: { confirm: () => true },
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }

    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
    }
    function shopAction(id){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-buy-btn").click();
      return true;
    }
    function marketDraw(seed,solo=true,stock=false) {
      setSeed(seed);
      let rngCalls=0;
      const orig=Math.random;
      Math.random=()=>{rngCalls++;return orig();};
      if(!solo)state.party.push(instantiateHunter("luna",1,2));
      if(stock){
        const owned=state.party.map(p=>p.id);
        const avail=Object.values(HUNTER_POOL).filter(h=>!owned.includes(h.id));
        state.shopCandidates=[...avail].sort(()=>Math.random()-.5).slice(0,3).map(h=>h.id);
      }else rollShopCandidates();
      return {offers:[...state.shopCandidates],roles:state.shopCandidates.map(id=>HUNTER_POOL[id].rangeType),rngCalls};
    }
  `);
  return { result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const seeds = Array.from({length: 512}, (_, i) => (0x34825190 + (i + 71) * 0x7ed19) >>> 0);
test("solo offer retains stock order of first two and uses no extra RNG calls", () => {
  const A=boot(), B=boot();
  let replaced=0;
  for (const seed of seeds) {
    const a=A.result("marketDraw("+seed+",true,true)");
    const b=B.result("marketDraw("+seed+")");
    assert.equal(a.rngCalls,b.rngCalls);
    assert.deepEqual(a.offers.slice(0,2),b.offers.slice(0,2));
    assert.equal(new Set(b.offers).size,3);
    assert.ok(!b.offers.includes("bardo"));
    assert.equal(new Set(b.roles).size,2);
    if(new Set(a.roles).size===2)assert.deepEqual(a,b);
    else { replaced++; assert.notEqual(a.offers[2],b.offers[2]); }
  }
  assert.ok(replaced>0);
});
test("two living party members copy the original offer and RNG across seeds", () => {
  for(const seed of seeds.slice(0,32)) {
    const a=boot().result("marketDraw("+seed+",false,true)");
    const b=boot().result("marketDraw("+seed+",false)");
    assert.deepEqual(a,b);
    assert.ok(!b.offers.includes("luna"));
  }
});
test("replacement is applied by actual reroll control, once, at unchanged fee", () => {
  const g=boot();
  const result=g.result(`(() => {
    initialize("saltflats",0x742192);state.gold=33;state.freeRerollAvailable=false;
    switchTab("shop");el.btnShopReroll.click();
    return {gold:state.gold,count:state.shopCandidates.length,roles:state.shopCandidates.map(id=>HUNTER_POOL[id].rangeType)};
  })()`);
  assert.equal(result.gold,23);
  assert.equal(result.count,3);
  assert.equal(new Set(result.roles).size,2);
});
test("already mixed offers retain exact cards, and purchasing the added card debits the existing price", () => {
  const A=boot(),B=boot();
  const seed=seeds.find(s=>new Set(A.result("marketDraw("+s+",true,true)").roles).size===1);
  const x=B.result(`(() => {
    initialize("cloudsea",161);state.gold=25;
    setSeed(`+seed+`);rollShopCandidates();
    const id=state.shopCandidates[2];const prior=state.party[0].hp;
    const bought=shopAction(id);
    const p=state.party.find(p=>p.id===id);
    return {id,bought,prior,start:p?.hp,stock:HUNTER_POOL[id].hp,
      atb:p?.atb,gold:state.gold,count:state.party.length,left:state.shopCandidates.length};
  })()`);
  assert.ok(x.bought);
  assert.equal(x.gold,0);assert.equal(x.count,2);assert.equal(x.left,2);
  assert.equal(x.start,x.stock);assert.equal(x.atb,60);assert.equal(x.prior,195);
});
test("no ranged or no melee fixture directs a valid fallback when the pool is short", () => {
  const B=boot();
  const x=B.result(`(() => {
    for(const k of Object.keys(HUNTER_POOL))if(!["bardo","bram","luna","arin"].includes(k))delete HUNTER_POOL[k];
    const first=marketDraw(0x4611f);
    delete HUNTER_POOL.arin;
    const second=marketDraw(0x4611f);
    return [first,second];
  })()`);
  assert.equal(x[0].offers.length,3); assert.equal(x[1].offers.length,2);
  assert.ok(x.flatMap(v=>v.roles).every(r=>r==="melee"));
});
