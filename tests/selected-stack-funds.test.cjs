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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
  run(`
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

    function chooseStack({zone="saltflats",floor=4,gold=11,fresh=1,prime=false,count=3,id="salt_scallop"}={}) {
      camp(floor,zone);state.gold=gold;state.shopCandidates=["mina","serin"];
      const a=gain(id,prime);
      for(let i=1;i<count;i++)gain(id,prime);
      a.freshness=fresh;
      state.selectedBagUid=a.uid;switchTab("bag");
      return a;
    }
    function saleView() {
      const a=state.bag.find(p=>p.uid===state.selectedBagUid);
      return {b:a?{uid:a.uid,n:a.qty,price:getSellPrice(a)}:null,gold:state.gold,party:state.party.map(p=>p.id),
        quotes:el.bagDetailPanel.innerHTML,log:el.logTicker.textContent,saved:localStorage.getItem(STORAGE_RUN_KEY)};
    }
  `);
  return { run, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}
test("one selected-stack click sells the minimum and preserves a portion without buying anybody", () => {
  const b=boot();b.run("chooseStack()");
  const prior=b.result("saleView()");
  assert.match(prior.quotes,/영입비 마련: 2개 팔기 \(\+16G\)/);
  assert.equal(prior.gold,11);
  b.run('document.getElementById("btn-sell-recruit-funding").click()');
  const after=b.result("saleView()");
  assert.equal(after.gold,27);
  assert.equal(after.b.n,1);
  assert.deepEqual(after.party,["bardo"]);
  assert.match(after.log,/×2.*16G/);
  assert.doesNotMatch(after.quotes,/영입비 마련/);
  assert.equal(JSON.parse(after.saved).gold,27);
});
test("regular clicks and exact-quantity sale produce equal snapshots and saved raw stacks at regional tier price", () => {
  const a=boot(),b=boot();
  for(const g of [a,b])g.run('chooseStack({zone:"abyssreef",floor:11,gold:0,fresh:1,prime:true});');
  const view=b.result("saleView()");
  assert.match(view.quotes,/영입비 마련: 2개 팔기/);
  const price=view.b.price;
  assert.ok(price>=13);
  a.run('document.getElementById("btn-sell-sel").click();document.getElementById("btn-sell-sel").click();');
  b.run('document.getElementById("btn-sell-recruit-funding").click();');
  const [x,y]=[a,b].map(g=>g.result("saleView()"));
  assert.equal(y.gold,price*2);assert.deepEqual(x.b,y.b);
  assert.equal(x.saved,y.saved);
  assert.deepEqual(x.party,y.party);
});
test("stale cash, changed freshness, and a started fight do not sell the displayed bundle", () => {
  for(const change of [
    "state.gold=25;",
    "state.bag[0].freshness=2;",
    "beginBattle();",
    'state.shopCandidates=["bardo"];',
    "consumeOneFromStack(state.bag[0].uid);consumeOneFromStack(state.bag[0].uid);",
    "state.selectedBagUid=null;",
  ]){
    const g=boot();g.run("const x=chooseStack();"+change);
    const before=g.result("[state.gold,x.qty]");
    g.run('document.getElementById("btn-sell-recruit-funding").click();');
    assert.deepEqual(g.result("[state.gold,x.qty]"),before,change);
    assert.match(g.result("el.logTicker.textContent"),/견적이 바뀌었습니다/);
  }
});
test("does not suggest a batch for a single needed unit, an insufficient stack, curses or cooked food", () => {
  const cases=[
    'chooseStack({gold:20})',
    'chooseStack({count:2,gold:0})',
    'chooseStack();convertToSpoiled(state.bag[0]);renderBagTab()',
    'chooseStack();state.bag[0].isDish=true;renderBagTab()',
  ];
  for(const recipe of cases){
    const g=boot();g.run(recipe);
    assert.doesNotMatch(g.result("saleView().quotes"),/영입비 마련/,recipe);
  }
});
test("a 1-unit sale still works during battle and cannot sell a curse or spoof a multi-dish quantity", () => {
  const g=boot();g.run('chooseStack();beginBattle();');
  const b=g.result("saleView()");
  g.run('sellItem(state.selectedBagUid)');
  const c=g.result("saleView()");
  assert.equal(c.gold,b.gold+b.b.price);assert.equal(c.b.n,2);
  g.run('state.bag[0].isDish=true;sellItem(state.selectedBagUid,2);');
  assert.equal(g.result("saleView().gold"),c.gold);
  g.run('convertToSpoiled(state.bag[0]);sellItem(state.selectedBagUid);');
  assert.equal(g.result("saleView().gold"),c.gold);
});
