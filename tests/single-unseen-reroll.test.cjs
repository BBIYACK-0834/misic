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
  run(`
    function quote() {
      return [state.gold,state.freeRerollAvailable,state.shopCandidates.slice(),
        getNextRecruitCost(),state.party.map(p=>p.id)];
    }
    function buy(id) {
      switchTab("shop");
      const slot=state.shopCandidates.indexOf(id);
      if(slot<0)return false;
      el.shopCards.children[slot].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function prepShop(floor=6,free=false) {
      state.biomeId="saltflats";
      state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      if(free) state.fullCourse={hors:"🍢 기름진 훈제 등살",fish:"🐚 결정화된 꼬리 관자",soup:"🍳 온천수 수란 탕",meat:"🍳 탄화 향신 꼬치"};
      enterPrepStage(floor);
      state.gold=250;
      for(const id of ["mina","bram","arin"]){
        state.shopCandidates=[id];
        if(!buy(id))throw Error("paid roster failed");
      }
      Math.random=()=>.99;
      rollShopCandidates();
      switchTab("shop");
      saveRunState();
    }
    function setSeed(seed) {
      let draws=0;
      Math.random=()=>{draws++;seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
      return ()=>draws;
    }
    function rollButton(value) {
      const old=state.shopCandidates.slice();
      let n=0;
      Math.random=()=>{n++;return value;};
      el.btnShopReroll.click();
      return [old,state.shopCandidates.slice(),state.gold,state.freeRerollAvailable,n];
    }
    function rollSeed(seed) {
      const count=setSeed(seed);
      el.btnShopReroll.click();
      return [state.shopCandidates.slice(),state.gold,count(),state.freeRerollAvailable];
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  const key="gourmet_rogue_run_v6";

  test("a paid four-eligible reroll exposes the missing hunter and permits the actual 100G fifth hire",()=>{
    const g=boot();g.run("prepShop()");
    const before=g.read("quote()");
    assert.deepEqual(before,[110,false,["serin","kain","luna"],100,["bardo","mina","bram","arin"]]);
    assert.deepEqual(g.read("rollButton(.99)"),[before[2],["serin","kain","marco"],100,false,3]);
    assert.equal(JSON.parse(g.storage.get(key)).gold,100);
    assert.equal(g.run('buy("marco")'),true);
    assert.deepEqual(g.read("quote()"),[0,false,["serin","kain"],null,["bardo","mina","bram","arin","marco"]]);
  });

  test("reordering the same identities still reveals the only missing candidate without another roll",()=>{
    const g=boot();g.run("prepShop()");
    const original=g.read("state.shopCandidates.slice()");
    const raw=g.read(`(()=>{const c=setSeed(23);rollShopCandidates();return [state.shopCandidates,c()]})()`);
    assert.deepEqual(raw,[["luna","kain","serin"],5]);
    g.run(`state.shopCandidates=${JSON.stringify(original)};renderShopTab();`);
    assert.deepEqual(g.read("rollSeed(23)"),[["luna","kain","marco"],100,5,false]);
  });

  test("the guarantee uses the existing free charge exactly once instead of offering a free retry",()=>{
    const g=boot();g.run("prepShop(6,true)");
    const before=g.read("quote()");
    assert.equal(g.run("getCourseFilledCount()"),4);
    assert.equal(before[1],true);
    assert.deepEqual(g.read("rollButton(.99)"),[before[2],["serin","kain","marco"],110,false,3]);
    assert.equal(JSON.parse(g.storage.get(key)).freeRerollAvailable,false);
    const next=g.read("rollButton(.99)");
    assert.deepEqual(next.slice(1),[["serin","kain","luna"],100,false,3]);
  });

  test("when the original draw already changes an offer, keep that draw and its order",()=>{
    const g=boot();g.run("prepShop()");
    assert.deepEqual(g.read("rollButton(.01)"),[["serin","kain","luna"],["marco","luna","kain"],100,false,3]);
  });

  test("initial shop draws and wider pools retain the original draw behavior",()=>{
    const g=boot();g.run('prepShop();const seen=state.shopCandidates.slice();Math.random=()=>.99;rollShopCandidates();');
    assert.deepEqual(g.read("[seen,state.shopCandidates]"),[["serin","kain","luna"],["serin","kain","luna"]]);
    g.run('state.party.pop();rollShopCandidates();renderShopTab();');
    const before=g.read("quote()");
    assert.equal(before[4].length,3);
    assert.deepEqual(g.read("rollButton(.99)"),[before[2],before[2],100,false,4]);
  });

  test("a replacement reroll after fifth hire and unaffordable rerolls keep their old rules",()=>{
    const g=boot();g.run('prepShop();buy("serin");renderShopTab();');
    assert.deepEqual(g.read("quote().slice(0,4)"),[10,false,["kain","luna"],null]);
    assert.deepEqual(g.read("rollButton(.99)"),[["kain","luna"],["kain","luna","marco"],0,false,2]);
    const before=g.read("quote()");
    g.run('Math.random=()=>{throw Error("unaffordable reroll drew RNG");};rerollShop();');
    assert.deepEqual(g.read("quote()"),before);
  });
}
