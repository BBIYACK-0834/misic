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
    function openFinalWave(floor, mode="endless") {
      state.mode=mode;
      state.biomeId="saltflats";
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      state.party=[instantiateHunter("kain",1,1)];
      Math.random=()=>0.9;
      enterPrepStage(floor);
      beginBattle();
      const firstWave=state.enemies.map(e=>[e.isBoss||false,e.sprite,e.hp,e.atk]);
      // Simulate completion of the opening wave while exercising its real reinforcement transition.
      state.enemies.forEach(e=>e.hp=0);
      stepCombat(1/30);
      return firstWave;
    }
    function completeBossAfterClearedGuards(floor, lootRoll=0.1, mode="endless") {
      openFinalWave(floor,mode);
      const [boss,...guards]=state.enemies;
      guards.forEach(e=>e.hp=0);
      boss.hp=1;
      const hunter=state.party[0];
      Object.assign(hunter,{x:boss.x-60,y:boss.y});
      Math.random=()=>lootRoll;
      partyAct(hunter);
      const dropped=state.groundDrops.find(d=>!d.collected);
      if(!dropped) throw Error("fixture did not generate a drop");
      const loot=[dropped.ingId,dropped.isPrime];
      stepCombat(1/30);
      Math.random=()=>0.99;
      if(state.phase==="transition") settle();
      return loot;
    }
    function isolatedFirstBossHit(floor, hunterX=780) {
      openFinalWave(floor);
      const [boss,...guards]=state.enemies;
      guards.forEach(e=>e.hp=0);
      const hunter=state.party[0];
      Object.assign(hunter,{x:hunterX,y:240});
      const before=hunter.hp;
      let after=before, hitFrame=0;
      for(let frame=1;frame<=200 && after===before;frame++){
        stepCombat(1/30);
        if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y))) throw Error("non-finite battle position");
        after=hunter.hp;
        hitFrame=frame;
      }
      const text=state.floatTexts.filter(t=>t.text.startsWith("-")).at(-1)?.text;
      const bossShot=state.projectiles.some(p=>p.tx===hunter.x && p.ty===hunter.y-14);
      return [hitFrame,text,bossShot];
    }
    function bossView() {
      const [b,...guards]=state.enemies;
      return {sprite:b.sprite,name:b.name,hp:b.hp,atk:b.atk,def:b.def,spd:b.spd,range:b.attackRange,
        drops:[b.dropTable.common,b.dropTable.rare],guards:guards.map(e=>[e.sprite,e.hp,e.atk]),wave:state.subWave};
    }
  `);
  ctx.settle=()=>{
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry) throw new Error("No victory settlement.");
    timers.delete(entry[0]); entry[1].fn();
  };
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

module.exports={boot};

if(require.main===module) {
  test("the four original 50–200F bosses keep their exact authored identity and stats in Classic and Endless", () => {
    for(const mode of ["classic","endless"]){
      const game=boot();
      const original=game.read(`[50,100,150,200].map(floor=>{
        openFinalWave(floor,"${mode}");
        const {sprite,name,hp,atk,range,guards,wave}=bossView();
        return [sprite,name.includes("["+floor+"F"),hp,atk,range,guards.length,wave];
      })`);
      assert.deepEqual(original,[
        ["kingboar",true,780,28,96,4,2],["hydra",true,960,32,330,4,2],
        ["kraken",true,1180,36,330,4,2],["mammoth",true,1450,40,96,4,2]
      ]);
    }
  });

  test("the first two Endless cycles reuse authored major bosses, not the regional guardian", () => {
    const game=boot();
    const next=game.read(`[250,300,350,400,450,500,550,600].map(floor=>{
      openFinalWave(floor);
      const {sprite,name,range,guards}=bossView();
      if(!name.includes("["+floor+"F 대보스]")) return [name,guards.length];
      return [sprite,range,guards.length];
    })`);
    const one=[["kingboar",96,4],["hydra",330,4],["kraken",330,4],["mammoth",96,4]];
    assert.deepEqual(next,[...one,...one]);
  });

  test("major Wave 1 stays ordinary and Wave 2 keeps the late HP/ATK curve and exact baseline guards", () => {
    const game=boot();
    game.run("const wave1=openFinalWave(300);");
    assert.equal(game.run("wave1.length"),6);
    assert.equal(game.run("wave1.every(e=>!e[0])"),true);
    assert.deepEqual(game.read(`[bossView().hp,bossView().atk,bossView().guards]`),[
      9486,233,[["scorpion",97089,14071],["eel",78211,16416],["scorpion",97089,14071],["eel",78211,16416]]
    ]);
    assert.deepEqual(game.read("[(openFinalWave(250),bossView().hp),bossView().atk,(openFinalWave(350),bossView().hp),bossView().atk,(openFinalWave(400),bossView().hp),bossView().atk]"),
      [7956,197,11016,270,12546,306]);
  });

  test("ordinary 210/260F area bosses and 249F one-wave fights are unchanged", () => {
    const game=boot();
    const observed=game.read(`[210,260].map(floor=>{
      openFinalWave(floor);
      const {sprite,name,hp,atk,drops,guards}=bossView();
      return [sprite,name.includes("구역보스"),hp,atk,drops,guards.length];
    })`);
    assert.deepEqual(observed,[
      ["kingboar",true,6732,168,["aged_loin","glow_liver"],2],
      ["kingboar",true,8262,204,["aged_loin","glow_liver"],2]
    ]);
    assert.deepEqual(game.read("[getSubWaveCount(249),spawnEnemiesForSubWave(249,1).some(e=>e.isBoss)]"),[1,false]);
  });

  test("isolated 300F actual first attack is a Hydra projectile, not melee, with the same nominal hit magnitude", (t) => {
    const game=boot();
    const hit=game.read("isolatedFirstBossHit(300)");
    t.diagnostic("first contact at 30fps, damage float, boss projectile: "+JSON.stringify(hit));
    assert.deepEqual(hit,[24,"-232",true]);
    assert.deepEqual(game.read("isolatedFirstBossHit(300,965)"),[24,"-232",true]);
  });

  test("300F real rare and common loot routes retain floor-clear gold and replace sale outcomes", (t) => {
    const cases=[[0.1,"frost_nerve",2,178],[0.65,"onsen_yolk",1,101]];
    for(const [roll,ingredient,fresh,price] of cases){
      const game=boot();
      const drop=game.read(`completeBossAfterClearedGuards(300,${roll})`);
      const oldWallet=game.run("state.gold");
      const item=game.read("state.bag.map(i=>[i.baseId,i.freshness,getSellPrice(i)])");
      game.run("sellItem(state.bag[0].uid);");
      const afterSale=game.run("state.gold");
      t.diagnostic("actual 301F bag and pre/post-sale wallet: "+JSON.stringify([item,oldWallet,afterSale]));
      assert.deepEqual(drop,[ingredient,false]);
      assert.deepEqual(item,[[ingredient,fresh,price]]);
      assert.deepEqual([oldWallet,afterSale],[1054,1054+price]);
      assert.equal(game.run("state.stage"),301);
    }
  });

  test("the repeated 400F mammoth is not a finale, while Classic 200F still awards the actual trophy", () => {
    const endless=boot();
    endless.run("completeBossAfterClearedGuards(400,0.1);");
    assert.deepEqual(endless.read("[state.phase,state.stage,state.discoveredDishes.has('결정수 보석육')]"),["prep",401,false]);
    const classic=boot();
    classic.run("completeBossAfterClearedGuards(200,0.1,'classic');");
    assert.deepEqual(classic.read("[state.phase,state.stage,state.discoveredDishes.has('결정수 보석육')]"),["ended",200,true]);
  });
}
