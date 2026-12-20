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

    function parsedMeter() {
      return [...el.dpsRows.innerHTML.matchAll(/dps-row-head"><span>([^<]*)<\/span><span>([⚔️💚]+)([0-9]+)<\/span>/gu)]
        .map(x=>[x[1],x[2],+x[3]]);
    }
    function setupMeter() {
      camp(2,"saltflats");serve("bardo","salt_scallop");serve("bardo","salt_scallop");
      camp(3,"saltflats");serve("bardo","salt_scallop");
      state.gold=90;state.shopCandidates=["kain"];if(!shopAction("kain"))throw Error("expected shop buy");
      camp(5,"saltflats");state.shopCandidates=["mina"];setSeed(0xd30a814);
      el.btnStartBattle.click();
      let guard=480;
      while(state.phase==="battle"&&state.battleStats.bardo.dmg<=0&&guard-->0)stepCombat(1/30);
      if(!(state.battleStats.bardo.dmg>0)||state.phase!=="battle"||state.party[0].hp<=0)throw Error("expected living Bardo recorded in battle");
    }
    function swapMeter() {
      const before={cash:state.gold,dmg:state.battleStats.bardo.dmg,heal:state.battleStats.bardo.heal,eaten:state.party[0].eaten,meter:parsedMeter()};
      if(!shopAction("mina","inherit"))throw Error("expected real shop offer");
      el.inheritList.children[0].click();
      return {before,after:{cash:state.gold,stats:state.battleStats.bardo,names:state.party.map(p=>p.id),meter:parsedMeter()}};
    }
    function settleMeter() {
      state.visitedEvents.add(state.stage+1);
      state.enemies.forEach(e=>{e.hp=0;});
      stepCombat(1/30);testSettle();
      return {party:state.party.map(p=>p.id),meter:parsedMeter(),f:state.stage,stat:state.battleStats.bardo};
    }
  `);
  return { run, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}
test("actual 20G mid-fight transfer preserves the trained donor's recorded row with an explicit label", () => {
  const g=boot();g.run("setupMeter()");
  const x=g.result("swapMeter()");
  assert.equal(x.before.eaten,3);
  assert.equal(x.before.cash-x.after.cash,20);
  assert.deepEqual(x.after.names,["mina","kain"]);
  assert.equal(x.after.stats.dmg,x.before.dmg);
  assert.deepEqual(x.after.meter.find(r=>r[0]==="바르도 · 이전 편성"),["바르도 · 이전 편성","⚔️",x.before.dmg]);
  assert.equal(x.after.meter.filter(r=>r[0].startsWith("바르도")).length,1);
  assert.ok(x.after.meter.some(r=>r[0]==="미나"));
});
test("former contribution is retained after actual next-camp settlement and cleared at the next battle", () => {
  const g=boot();g.run("setupMeter();swapMeter();");
  const end=g.result("settleMeter()");
  assert.equal(end.f,6);
  assert.ok(end.meter.some(r=>r[0]==="바르도 · 이전 편성"&&r[2]===end.stat.dmg));
  g.run("el.btnStartBattle.click()");
  assert.equal(g.result('Object.hasOwn(state.battleStats,"bardo")'),false);
  assert.ok(g.result("parsedMeter()").every(r=>!r[0].includes("이전 편성")));
});
test("settling a real recorded casualty keeps their meter entry without reenlisting them", () => {
  const g=boot();g.run("setupMeter();state.party.find(p=>p.id==='bardo').hp=0;");
  const x=g.result("settleMeter()");
  assert.deepEqual(x.party,["kain"]);
  assert.ok(x.meter.some(r=>r[0]==="바르도 · 이전 편성"&&r[2]===x.stat.dmg));
  assert.equal(g.result("state.fallenCount"),1);
});
test("new run resets meter and avoids duplicate same-name or zero-only former entries", () => {
  const g=boot();g.run('setupMeter();swapMeter();state.battleStats.arin={dmg:0,heal:0};renderDpsMeter();');
  assert.ok(g.result("parsedMeter()").every(r=>!r[0].startsWith("아린")));
  g.run("state.party.push(instantiateHunter('bardo'));renderDpsMeter();");
  assert.equal(g.result("parsedMeter()").filter(r=>r[0]==="바르도").length,1);
  assert.ok(g.result("parsedMeter()").every(r=>!r[0].includes("이전 편성")));
  g.run("startNewRun();");
  assert.deepEqual(g.result("Object.keys(state.battleStats)"),[]);
  assert.deepEqual(g.result("parsedMeter()"),[["바르도","⚔️",0]]);
});
test("history view uses the same dominant contribution, without RNG or saved-run mutation", () => {
  const g=boot();
  g.run('setupMeter();swapMeter();state.battleStats.bardo.heal=93;');
  const v=g.result(`(()=>{
    const start=localStorage.getItem(STORAGE_RUN_KEY), before=JSON.stringify(state);
    let draws=0;Math.random=()=>{draws++;return .9;};renderDpsMeter();
    return {meter:parsedMeter(),unchanged:before===JSON.stringify(state)&&start===localStorage.getItem(STORAGE_RUN_KEY),draws};
  })()`);
  assert.equal(v.draws,0);assert.equal(v.unchanged,true);
  assert.deepEqual(v.meter.find(r=>r[0]==="바르도 · 이전 편성"),["바르도 · 이전 편성","💚",93]);
});
