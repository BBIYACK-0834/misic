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

    function cookBroth(id){
      const a=gain("quartz_plate"),b=gain("prism_roe");
      addToPot(a.uid);addToPot(b.uid);cookNow();
      const soup=state.bag.find(x=>x.augment?.id==="aug_fortify"&&!x.isSpoiled);
      if(!soup)throw Error("native soup must exist");
      if(id) feedMember(id,soup.uid);
      return soup;
    }
    function burnFixture(zone,stacks,immune=false,speed=1,minimumFixture=false){
      if(immune){
        camp(8,"prismcavern");
        const food=gain("onsen_yolk");convertToSpoiled(food);
        Math.random=()=>0.1;feedMember("bardo",food.uid);
      }
      for(let i=0;i<stacks;i++){
        camp(9+i,"prismcavern");cookBroth("bardo");
      }
      camp(Math.max(13,9+stacks),zone);
      beginBattle();
      state.speed=speed;
      const p=state.party[0],enemies=state.enemies;
      if(minimumFixture)p.maxHp=65;
      p.hp=p.maxHp;p.atb=0;
      enemies.forEach(e=>e.atb=0);
      const trait=getBiomeTrait();
      state.biomeTickClock=(trait.hazardInterval||10)-0.01;
      const baseline=[p.hp,...enemies.map(e=>e.hp)];
      stepCombat(1/30);
      return {loss:baseline.map((hp,i)=>hp-(i===0?p.hp:enemies[i-1].hp)),
        raw:[p.maxHp,...enemies.map(e=>e.maxHp)].map(hp=>Math.max(2,Math.round(hp*(trait.hazardPct||0)))),
        stacks:getPassiveStacks(p,"aug_fortify"),hp:p.maxHp,stage:state.stage,
        immunity:hasPassive(p,"antibody"),texts:state.floatTexts.map(o=>o.text),trait:trait.desc};
    }
  `);
  return { run, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}
test("one part of real cooked broth reduces only allied volcanic burn by 2 HP", () => {
  const g=boot(),v=g.result('burnFixture("magmariver",1)');
  assert.equal(v.stacks,1);assert.equal(v.loss[0],v.raw[0]-2);
  assert.deepEqual(v.loss.slice(1),v.raw.slice(1));
  assert.match(v.trait,/탕국 장갑.*최대 절반/);
  assert.ok(v.texts.includes("🔥-"+v.loss[0]));
});
test("soup mitigation stacks but cannot erase more than half, and the minimum remains 2", () => {
  const g=boot(),v=g.result('burnFixture("magmariver",7,false,3)');
  assert.equal(v.stacks,7);assert.equal(v.loss[0],Math.ceil(v.raw[0]/2));
  const min=boot().result('burnFixture("magmariver",1,false,1,true)');
  assert.equal(min.loss[0],2);
  assert.deepEqual(v.loss.slice(1),v.raw.slice(1));
});
test("no broth, sulfur poison and normal biomes keep stock rules", () => {
  let g=boot(),v=g.result('burnFixture("magmariver",0)');
  assert.deepEqual(v.loss,v.raw);
  g=boot();v=g.result('burnFixture("sulfurbadlands",2)');
  assert.deepEqual(v.loss,v.raw);
  g=boot();v=g.result('burnFixture("sulfurbadlands",2,true)');
  assert.ok(v.immunity);assert.equal(v.loss[0],0);
  assert.ok(v.texts.includes("🧬독면역"));assert.deepEqual(v.loss.slice(1),v.raw.slice(1));
  g=boot();v=g.result('burnFixture("caldera",2)');
  assert.ok(v.loss.every(d=>d===0));
});
test("broth still subtracts existing 2 HP per stack on an ordinary direct enemy attack", () => {
  const g=boot(),v=g.result(`(()=>{
    camp(8,"prismcavern");cookBroth("bardo");
    camp(12,"magmariver");beginBattle();
    const p=state.party[0], e=state.enemies[0];
    e.atk=25;Math.random=()=>0.5;
    const hp=p.hp;
    enemyAct(e);
    return [hp-p.hp,Math.max(2,Math.max(3,25-p.def)-2)];
  })()`);
  assert.equal(v[0],v[1]);
});
