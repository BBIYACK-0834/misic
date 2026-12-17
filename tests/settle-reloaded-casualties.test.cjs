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
    function setSeed(seed) {
      Math.random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    }
    function sellDisplayed(uid) {
      switchTab("bag");
      const slot=state.bag.findIndex(i=>i.uid===uid);
      if(slot<0)throw Error("Not in bag");
      el.invGrid.children[slot].click();
      document.getElementById("btn-sell-sel").click();
    }
    function buyDisplayed(id) {
      switchTab("shop");
      const slot=state.shopCandidates.indexOf(id);
      if(slot===-1) return false;
      el.shopCards.children[slot].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function arrange(id,c,r) {
      const p=state.party.find(u=>u.id===id);
      if(p.gridCol===c&&p.gridRow===r)return;
      state.selectedHunterId=null;
      selectFormationCell(p.gridCol,p.gridRow);
      selectFormationCell(c,r);
    }
    function stepUntil(stop,limit=4500) {
      let n=0;
      if(canvas.width!==1060||canvas.height!==340)throw Error("invalid arena");
      while(n<limit&&state.phase==="battle"&&!stop()){
        n++;
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid unit geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return n;
    }
    function snapshot() {
      return [state.stage,state.phase,state.gold,getNextRecruitCost(),state.fallenCount,
        state.party.map(p=>[p.id,p.hp,p.maxHp,p.eaten]),state.bag.map(i=>[i.baseId,i.qty,getSellPrice(i)]),
        state.enemies.map(e=>[e.id,e.hp]),[...state.shopCandidates]];
    }
    function initialCamp() {
      Math.random=()=>0;
      startNewRun();
      if(state.biomeId!=="saltflats")throw Error("Incorrect initial biome");
    }
    function battleAtCamp(seed,stop=()=>false) {
      setSeed(seed);el.btnStartBattle.click();
      return stepUntil(stop);
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    settle() {
      const settlement = [...timers].reverse().find(([, item]) => item.delay === 750);
      if (!settlement) throw new Error("No real victory settlement to execute");
      timers.delete(settlement[0]);
      settlement[1].fn();
    },
  };
}
module.exports={boot};

function naturalCasualty(seed = 1) {
  const g=boot();
  g.run("initialCamp();");
  for(let floor=1;floor<=4;floor++){
    if(floor===2){
      g.run('sellDisplayed(state.bag[0].uid);');
      if(!g.run('buyDisplayed("mina")')) return null;
      g.run('arrange("bardo",0,2);arrange("mina",1,0);');
    }
    g.run(`battleAtCamp(${seed+93*floor})`);
    if(g.run('state.phase')!=="transition")return null;
    g.run("Math.random=()=>.99;");
    g.settle();
    if(g.run("state.fallenCount"))return null;
  }
  const frames=g.run(`battleAtCamp(${seed+93*5},()=>state.party.some(p=>p.hp<=0))`);
  if(!g.run('state.phase==="battle"&&state.party.some(p=>p.hp<=0)&&state.party.some(p=>p.hp>0)'))return null;
  return {g,frames};
}
function midCombatSale(seed = 1) {
  const candidate=naturalCasualty(seed);
  if(!candidate)return null;
  const {g}=candidate;
  const payment=g.read(`(()=>{
    const item=state.bag.find(i=>!i.isSpoiled&&state.gold+getSellPrice(i)>=25&&state.gold+getSellPrice(i)<45);
    if(!item)return null;
    const quote=[item.baseId,getSellPrice(item)];
    sellDisplayed(item.uid);
    return quote;
  })()`);
  return payment ? {...candidate,payment} : null;
}
module.exports.midCombatSale=midCombatSale;

if(require.main===module){
  test("real 5F mid-fight sale preserves price and casualty exactly, then opens the actual second hire",()=>{
    const {g,frames,payment}=midCombatSale();
    assert.equal(frames,267);
    assert.deepEqual(payment,["salt_scallop",8]);
    assert.deepEqual(g.read("snapshot().slice(0,6)"),[5,"battle",40,45,0,[["bardo",0,195,0],["mina",39,132,0]]]);
    const before=JSON.parse(g.storage.get(g.run("STORAGE_RUN_KEY")));
    assert.deepEqual(before.party.map(p=>[p.id,p.hp]),[["bardo",0],["mina",39]]);
    const original=boot(new Map(g.storage));
    assert.deepEqual(original.read("snapshot().slice(0,6)"),[5,"prep",40,25,1,[["mina",39,132,0]]]);
    assert.deepEqual(original.read("snapshot()[7]"),[["e-5-1-0",107],["e-5-1-1",86]]);
    assert.equal(original.run('buyDisplayed("serin")'),true);
    assert.deepEqual(original.read('snapshot().slice(2,6)'),[15,45,1,[["mina",39,132,0],["serin",115,115,0]]]);
  });

  test("the casualty was pending only in the saved roster and cannot be counted twice on reload",()=>{
    const {g}=midCombatSale();
    const first=boot(g.storage),second=boot(first.storage);
    assert.equal(second.run("state.fallenCount"),1);
    const key=second.run("STORAGE_RUN_KEY"), normalized=JSON.parse(g.storage.get(key));
    assert.equal(normalized.fallenCount,1);
    assert.deepEqual(normalized.party.map(p=>[p.id,p.hp]),[["mina",39]]);
    assert.deepEqual(second.read("snapshot().slice(0,7)"),first.read("snapshot().slice(0,7)"));
  });

  test("live battle and normal victory still remove (and count) the same casualty at settlement",()=>{
    const {g}=naturalCasualty();
    assert.equal(g.run("state.fallenCount"),0);
    assert.equal(g.run("state.party.length"),2);
    assert.equal(g.run('(stepUntil(()=>false),state.phase)'),"transition");
    g.run("Math.random=()=>.99;");g.settle();
    assert.deepEqual(g.read("snapshot().slice(0,6)"),[6,"prep",40,25,1,[["mina",39,132,0]]]);
    const resumed=boot(g.storage);
    assert.deepEqual(resumed.read("snapshot().slice(0,6)"),[6,"prep",40,25,1,[["mina",39,132,0]]]);
  });

  test("a checkpoint with no living hunters restores normal defeat and cannot resume",()=>{
    const {g}=midCombatSale();
    const key=g.run("STORAGE_RUN_KEY");
    const old=JSON.parse(g.storage.get(key));
    old.fallenCount=2;
    for(const hunter of old.party)hunter.hp=0;
    g.storage.set(key,JSON.stringify(old));
    const resumed=boot(g.storage);
    assert.equal(resumed.run("state.phase"),"ended");
    assert.match(resumed.run("el.endTitle.textContent"),/5F에서 파티 전멸/);
    const summary=resumed.run("el.endStats.innerHTML");
    assert.match(summary,/전사 이탈: 4명/);
    assert.match(summary,/바르도/);
    assert.match(summary,/미나/);
    assert.equal(g.storage.has(key),false);
    resumed.run("el.btnStartBattle.click();");
    assert.equal(resumed.run("state.phase"),"ended");
    resumed.run("el.btnModalReset.click();");
    assert.deepEqual(resumed.read("snapshot().slice(0,6)"),[1,"prep",15,25,0,[["bardo",195,195,0]]]);
  });

  test("valid saved survivors retain health, stats and prior death history, and older files need no new field",()=>{
    const {g}=midCombatSale();
    const key=g.run("STORAGE_RUN_KEY");
    const old=JSON.parse(g.storage.get(key));
    const survivor={...old.party.find(p=>p.id==="mina"),hp:1,foodHp:17,atk:32,eaten:3};
    const dead=old.party[0];
    const second={...dead,id:"kain",humanType:"kain",hp:0};
    g.storage.set(key,JSON.stringify({...old,party:[dead,survivor,second],fallenCount:4}));
    const resumed=boot(g.storage);
    assert.deepEqual(resumed.read("snapshot().slice(0,6)"),[5,"prep",40,25,6,[["mina",1,132,3]]]);
    assert.deepEqual(resumed.read("[state.party[0].foodHp,state.party[0].atk]"),[17,32]);
    assert.equal(boot(g.storage).run("state.fallenCount"),6);
  });

  test("the base rules still allow a new hire of the lost identity without restoring stored growth",()=>{
    const {g}=midCombatSale();
    const key=g.run("STORAGE_RUN_KEY");
    const old=JSON.parse(g.storage.get(key));
    Object.assign(old.party[0],{atk:100,eaten:7,foodAtk:76});
    g.storage.set(key,JSON.stringify(old));
    const resumed=boot(g.storage);
    // A preserved offer may predate the casualty. Ask the actual shop for fresh offers.
    resumed.run('el.btnShopReroll.click();');
    assert.equal(resumed.run('buyDisplayed("bardo")'),true);
    assert.deepEqual(resumed.read('state.party.map(p=>[p.id,p.hp,p.atk,p.eaten,p.foodAtk])'),
      [["mina",39,27,0,0],["bardo",195,24,0,0]]);
    assert.equal(resumed.run("state.fallenCount"),1);
  });

  test("a pre-casualty save still restores the earlier living checkpoint rather than inferring a then-unsaved death",()=>{
    const {g}=naturalCasualty();
    assert.equal(g.run("state.party[0].hp"),0);
    const resumed=boot(g.storage);
    assert.deepEqual(resumed.read("snapshot().slice(0,6)"),
      [5,"prep",32,45,0,[["bardo",76,195,0],["mina",73,132,0]]]);
  });
}
