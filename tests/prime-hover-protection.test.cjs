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
      getBoundingClientRect(){return this.box || {left:0,top:0,width:this.width,height:this.height};},
      dispatch(name, data){return events.get(name)?.(data);},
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
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const setup = String.raw`
function pointerAt(drop,type){
  const box=canvas.getBoundingClientRect();
  canvas.dispatch(type,{clientX:box.left+drop.x*box.width/canvas.width,clientY:box.top+drop.y*box.height/canvas.height});
}

function prepare({slots=8,f=31,z="abyssreef",prime=true,matching="",mode="endless",scaled=false}={}){
 initialize(z,24604);state.mode=mode;
 // A real old-tier ingredient can provide an inexpensive slot to open.
 const spare=gain("salt_scallop");decayIngredientFreshness();decayIngredientFreshness();
 camp(f,z);
 if(matching){const item=gain("glow_liver",matching!=="regular");if(matching==="age")item.freshness--;if(matching==="tier")item.tierLv--;}
 for(const id of Object.keys(INGREDIENTS)){
  if(state.bag.length>=slots)break;
  if(["glow_liver","salt_scallop"].includes(id))continue;
  gain(id);
 }
 state.groundDrops=state.groundDrops.filter(x=>!x.collected);
 state.gold=12;el.btnStartBattle.click();
 if(scaled)canvas.box={left:118,top:42,width:530,height:170};
 spawnGroundDrop("glow_liver",580,250,prime);
 return {d:state.groundDrops.at(-1),spare,sale:getSellPrice(spare),slots:state.bag.length};
}
function beforeAfter(config, step){
 const {d,spare,sale,slots}=prepare(config);
 const rngBefore=state.uidCounter;
 pointerAt(d,"mousemove");
 const hover=[d.collected,state.gold,el.logTicker.textContent];
 if(step==="click")pointerAt(d,"click");
 if(step==="save"){sellItem(spare.uid);pointerAt(d,"mousemove");}
 let held=state.bag.find(x=>x.baseId==="glow_liver");
 return {slots,hover,after:[d.collected,state.gold],held:held?[held.qty,held.freshness,held.isPrime,getSellPrice(held),held.tierLv]:null,
    sale,remaining:state.bag.length,crew:readParty(),cursorUidDelta:state.uidCounter-rngBefore};
}
`;

function game() {
  const h = boot();
  h.run(setup);
  return h;
}

function run(config, action = "") {
  return game().result(`beforeAfter(${JSON.stringify(config)}, ${JSON.stringify(action)})`);
}

test("scaled canvas hover holds a full-bag prime and explicit click sells for the stock amount", () => {
  const r = run({ scaled: true }, "click");
  assert.deepEqual(r.hover.slice(0, 2), [false, 12]);
  assert.match(r.hover[2], /심해 발광 간.*보류.*정산/);
  assert.deepEqual(r.after, [true, 51]);
  assert.equal(r.held, null);
});

test("selling one 10G item opens a slot for the prime instead of taking its 39G automatic sale", () => {
  const r = run({}, "save");
  assert.deepEqual(r.hover.slice(0, 2), [false, 12]);
  assert.deepEqual(r.after, [true, 22]);
  assert.equal(r.sale, 10);
  assert.equal(r.remaining, 8);
  assert.deepEqual(r.held, [1, 3, true, 92, 4]);
});

test("regular overflow, actual available space, matching stack, and Classic final floor keep original pickup", () => {
  for (const [config, cash, held] of [
    [{ prime: false }, 41, null],
    [{ slots: 7 }, 12, [1, 3, true, 92, 4]],
    [{ matching: "same" }, 12, [2, 3, true, 92, 4]],
    [{ f: 200, mode: "classic" }, 157, null],
  ]) {
    const r = run(config);
    assert.deepEqual(r.after, [true, cash]);
    assert.deepEqual(r.held, held);
  }
});

test("different raw grade, age and tier do not count as a free stack", () => {
  for (const matching of ["regular", "age", "tier"]) {
    assert.deepEqual(run({ matching }).hover.slice(0, 2), [false, 12]);
  }
});

test("matching Marco, course and dry-region freshness remains stackable at capacity", () => {
  const r = game().result(`(() => {
    initialize("ambercanyon",8932);state.gold=500;state.shopCandidates=["marco","serin","bram"];shopAction("marco");
    for(const x of FULL_COURSE_SLOTS.slice(0,6))state.fullCourse[x.id]="already found";
    camp(41,"ambercanyon");
    const pile=gain("glow_liver",true);
    for(const id of Object.keys(INGREDIENTS)){if(state.bag.length>=8)break;if(id!=="glow_liver")gain(id);}
    el.btnStartBattle.click();spawnGroundDrop("glow_liver",580,250,true);
    const d=state.groundDrops.at(-1),gold=state.gold;pointerAt(d,"mousemove");
    return [pile.qty,pile.freshness,d.collected,state.gold-gold,state.bag.length];
  })()`);
  assert.deepEqual(r, [2, 6, true, 0, 8]);
});

test("victory settlement collects an unclaimed protected drop exactly once", () => {
  const r = game().result(`(() => {
    const {d}=prepare({});pointerAt(d,"mousemove");const pre=state.gold;
    state.enemies.forEach(e=>{e.hp=0;e.dropped=true;});
    stepCombat(1/30);const win=state.phase;
    testSettle();
    return [pre,win,state.gold,d.collected,state.stage];
  })()`);
  assert.deepEqual(r, [12, "transition", 78, true, 32]);
});

test("defeat does not trigger victory auto-collection or quietly deposit the protected item", () => {
  const r = game().result(`(() => {
    const {d}=prepare({});pointerAt(d,"mousemove");
    state.party.forEach(p=>{p.hp=0;});
    stepCombat(1/30);
    return [state.phase,state.gold,d.collected];
  })()`);
  assert.deepEqual(r, ["ended", 12, false]);
});
