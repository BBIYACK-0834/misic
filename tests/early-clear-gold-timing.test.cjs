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
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }

    function directPayout(floor,zone,params={}) {
      state.mode=params.mode||"classic";
      for(let f=1;f<=floor+1;f++){state.visitedEvents.add(f);state.biomeTransitionDone.add(f);}
      camp(floor,zone);
      state.gold=21;
      const oldHp=state.party[0].hp;
      el.btnStartBattle.click();
      if(params.dead)state.party[0].hp=0;
      if(params.last&&floor%10===0)state.subWave=2;
      const before={gold:state.gold, hp:state.party[0].hp};
      state.enemies.forEach(e=>{e.hp=0;});
      stepCombat(1/30);
      const snap={floor:state.stage,before,delta:state.gold-before.gold,phase:state.phase,subWave:state.subWave,oldHp};
      if(snap.phase==="transition"){testSettle();snap.settlement=el.logTicker.textContent;}
      return snap;
    }
    function pureBaseGold(floor,zone){
      const trait=BIOMES[zone].trait;
      return Math.round((6+Math.floor(floor/4))*(1+Math.floor((floor-1)/10)*.35)*(trait.goldMult||1));
    }
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

function get(g,floor,zone,options={}){
  return g.result("directPayout("+[floor,zone,options].map(v=>JSON.stringify(v)).join(",")+")");
}
test("through the seventh floor the same per-region clear gold arrives, while the third-fighter window gets +4G", () => {
  const g=boot(), regions=g.result("Object.keys(BIOMES)");
  for(const zone of regions) {
    let net=0;
    const offsets=[];
    for(let f=1;f<=8;f++){
      const base=g.result("pureBaseGold("+f+","+JSON.stringify(zone)+")");
      const actual=get(g,f,zone).delta;
      net+=actual-base;offsets.push(net);
    }
    assert.deepEqual(offsets,[0,0,2,4,4,2,0,0],zone);
  }
});
test("regular early payout and log for Saltflats use actual once-rounded region bonuses", () => {
  const g=boot();
  assert.equal(get(g,3,"saltflats").delta,9);
  assert.equal(get(g,4,"saltflats").delta,10);
  assert.equal(get(g,6,"saltflats").delta,6);
  assert.match(get(g,7,"saltflats").settlement,/\(\+6G\)/);
});
test("first boss wave still gives no payout; final normal boss and late milestones pay unchanged", () => {
  const g=boot();
  const first=get(g,10,"saltflats");
  assert.equal(first.phase,"battle");assert.equal(first.subWave,2);assert.equal(first.delta,0);
  for (const f of [10,50,100,150,199,200,201,250]){
    const out=get(g,f,"saltflats",{last:true,mode:"endless"});
    assert.equal(out.delta,g.result("pureBaseGold("+f+','+JSON.stringify("saltflats")+")"),f);
  }
  const end=get(g,200,"saltflats",{last:true,mode:"classic"});
  assert.equal(end.phase,"ended");assert.equal(end.delta,0);
});
test("defeat leaves payout unchanged and the Storm Eye battle-start gold remains separate", () => {
  const g=boot();
  assert.deepEqual([get(g,3,"caldera",{dead:true}).phase,get(g,3,"caldera",{dead:true}).delta],["ended",0]);
  const storm=get(boot(),4,"monsoonarch");
  assert.equal(storm.before.gold,26);assert.equal(storm.delta,11);
});
