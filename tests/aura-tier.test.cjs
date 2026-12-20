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

function auraCamp(floor,biome){
  const g=boot();
  g.run(`
    initialize("${biome}",618);
    state.gold=100;state.shopCandidates=["serin","mina","marco"];shopAction("serin");
    for(let i=1;i<=3;i++){camp(i,"${biome}");serve("serin","glow_liver",false);}
    camp(${floor},"${biome}");state.shopCandidates=["arin","mina","bram"];shopAction("arin","inherit");
    el.inheritList.children[1].click();
    state.party.forEach(p=>p.hp=1);
  `);
  assert.equal(g.run("hasPassive(state.party[1],'leg_aura')"),true);
  assert.equal(g.run("state.party[0].hp"),1);
  return g;
}

test("legitimate Serin inheritance leaves early 35 intact and applies exact floor multipliers",()=>{
  for(const [floor,amount] of [[1,35],[10,35],[11,47],[21,60],[51,96],[201,280]]){
    const g=auraCamp(floor,"saltflats");
    if(floor>200)g.run('state.mode="endless"');
    g.run("state.party.forEach(p=>p.maxHp=400);el.btnStartBattle.click();");
    assert.deepEqual(g.result("state.party.map(p=>p.hp)"),[1+amount,1+amount],`F${floor}`);
  }
});

test("existing Sapforest multiplier rounds once after the floor multiplier",()=>{
  const g=auraCamp(11,"sapforest");
  g.run("el.btnStartBattle.click();");
  assert.deepEqual(g.result("state.party.map(p=>p.hp)"),[60,60]);
});

test("two sources or two IDs still provide one aura, and near-full/dead recipient rules stay put",()=>{
  const g=auraCamp(21,"saltflats");
  g.run(`
    state.party.push(instantiateHunter("mina",0,1));
    state.party[0].hp=state.party[0].maxHp-4;
    state.party[0].passives.push({id:"res_tycoon"});
    state.party[1].passives.push({id:"res_tycoon"});
    state.party[2].hp=0;
    el.btnStartBattle.click();
  `);
  assert.deepEqual(g.result("state.party.map(p=>p.hp)"),[195,61,0]);
});

test("unrelated feast and biome start gold are unchanged when there is no aura",()=>{
  const g=auraCamp(51,"monsoonarch");
  g.run(`
    state.party[1].passives=[];
    state.party[0].passives.push({id:"aug_feast",stacks:1});
    state.gold=10;
    el.btnStartBattle.click();
  `);
  assert.deepEqual(g.result("state.party.map(p=>p.hp)"),[13,1]);
  assert.equal(g.run("state.gold"),15);
});

test("valid opening kick does not repeat at boss wave 2",()=>{
  const g=auraCamp(20,"saltflats");
  g.run("el.btnStartBattle.click();state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);");
  assert.deepEqual(g.result("[state.subWave,...state.party.map(p=>p.hp)]"),[2,48,48]);
  assert.deepEqual(g.result("[canvas.width,canvas.height]"),[1060,340]);
});

test("pre-change save displays the true new aura label without replacing earned passives",()=>{
  const g=auraCamp(11,"saltflats");
  g.run(`
    state.party[1].passives.push({id:"leg_swift",label:"정찰 원본"});
    getPassive(state.party[1],"leg_aura").label="활력 향기(전투 시작 파티 HP+35)";
    saveRunState();
  `);
  const older=boot(g.storage);
  assert.match(older.run('getPassive(state.party[1],"leg_aura").label'),/35 × 식재료 층 배율/);
  assert.equal(older.run('getPassive(state.party[1],"leg_swift").label'),"정찰 원본");
  assert.deepEqual(older.result('state.party[1].passives.map(p=>p.id)'),["leg_aura","leg_swift"]);
});
