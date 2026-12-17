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
    const classes = new Set(["hidden"]), events = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelector: () => element(), querySelectorAll: () => [],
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
    function ready(floor=200,mode="classic",biome="saltflats") {
      state.mode=mode;
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      state.gold=120;
      state.fallenCount=3;
      state.party=[
        instantiateHunter("bardo",1,1),
        instantiateHunter("kain",0,1),
        instantiateHunter("mina",1,0),
        instantiateHunter("arin",1,2),
      ];
      enterPrepStage(floor);
      beginBattle();
      if(floor%10===0) {
        state.enemies.forEach(e=>e.hp=0);
        stepCombat(1/30);
        if(state.subWave!==2 || !state.enemies[0].isBoss) throw new Error("Missing authored boss reinforcement");
      }
      // Controlled end-of-fight positions and two new deaths, not a full 200F run.
      Object.assign(state.party[0],{x:770,y:240,hp:83,atb:0});
      Object.assign(state.party[1],{x:820,y:240,hp:57,atb:100});
      state.party[2].hp=0;
      state.party[3].hp=0;
      const opponent=state.enemies[0];
      Object.assign(opponent,{hp:1,atb:0});
      if(floor%10!==0) Object.assign(opponent,{x:900,y:240});
      state.enemies.slice(1).forEach(e=>e.hp=0);
    }
    function lastHit() {
      stepCombat(1/30);
      if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
        throw new Error("Non-finite true canvas geometry");
      }
      if(state.enemies[0].hp!==0) throw new Error("Actual last strike failed");
      stepCombat(1/30);
    }
    function record() {
      return [state.mode,state.stage,state.phase,state.gold,state.fallenCount,state.party.map(p=>[p.id,p.hp])];
    }
  `);
  return {
    run, storage,
    read: (expr)=>JSON.parse(run("JSON.stringify(" + expr + ")")),
    pendingVictory: ()=>[...timers.values()].some(t=>t.delay===750),
    fireVictory() {
      const entry=[...timers].find(([,t])=>t.delay===750);
      assert.ok(entry,"expected ordinary settlement timer");
      const [id,timer]=entry;
      timers.delete(id);
      timer.fn();
    },
  };
}

test("the actual Classic 200F last hit records the floor's gold and its two new casualties", (t) => {
  const game=boot();
  game.run("ready(); const finalBoss = state.enemies[0].name; lastHit();");
  const record=game.read("record()");
  t.diagnostic("Classic 200F state (wallet) and end report: " + JSON.stringify([record,game.run("el.endStats.innerHTML")]).slice(0,340));
  assert.match(game.run("finalBoss"),/오리할콘 맘모스/);
  assert.deepEqual(record,["classic",200,"ended",120,5,[["bardo",83],["kain",57]]]);
  assert.match(game.run("el.endTitle.textContent"),/200F 정복/);
  const html=game.run("el.endStats.innerHTML");
  assert.match(html,/최종 골드: 613G/);
  assert.match(html,/전사 이탈: 5명/);
  assert.doesNotMatch(html,/수석 셰프 미나|빙결 파수꾼 아린/);
});

test("the instant finale still unlocks the trophy, clears the save, and doesn't open floor 201 or gather loot", () => {
  const game=boot();
  game.run("ready(); lastHit();");
  assert.equal(game.pendingVictory(),false);
  assert.equal(game.run("state.bag.length"),0);
  assert.ok(game.run("state.groundDrops.some(d=>!d.collected)"));
  assert.ok(JSON.parse(game.storage.get("gourmet_rogue_codex_v5")).includes("결정수 보석육"));
  assert.equal(game.storage.get("gourmet_rogue_run_v6"),undefined);
  game.run("el.btnModalReset.click();");
  assert.deepEqual(game.read("record()").slice(1,5),[1,"prep",15,0]);
});

test("the finale still uses the active region's authored gold multiplier", () => {
  const game=boot();
  game.run('ready(200,"classic","meteorcrater"); lastHit();');
  assert.equal(game.run("state.gold"),120);
  assert.match(game.run("el.endStats.innerHTML"),/최종 골드: 677G/); // +557 instead of +493.
});

test("the preceding ordinary floor still settles after the pause through the same casualty rules", () => {
  const game=boot();
  game.run("ready(199); lastHit();");
  assert.deepEqual(game.read("record()").slice(1,5),[199,"transition",604,3]);
  game.fireVictory();
  assert.deepEqual(game.read("record()"),["classic",200,"prep",604,5,[["bardo",83],["kain",57]]]);
  assert.ok(!game.run('state.discoveredDishes.has("결정수 보석육")'));
});

test("Endless 200F still plays the ordinary settlement, with boss healing and the next floor", () => {
  const game=boot();
  game.run('ready(200,"endless"); lastHit();');
  assert.deepEqual(game.read("record()").slice(0,5),["endless",200,"transition",613,3]);
  game.fireVictory();
  assert.deepEqual(game.read("record()"),["endless",201,"prep",613,5,[["bardo",195],["kain",110]]]);
  assert.ok(!game.run('state.discoveredDishes.has("결정수 보석육")'));
});

test("a final wave with no living hunters is still a defeat with no win award or trophy", () => {
  const game=boot();
  game.run("ready(); state.party.forEach(p=>p.hp=0); state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);");
  assert.match(game.run("el.endTitle.textContent"),/파티 전멸/);
  assert.equal(game.run("state.gold"),120);
  assert.ok(!game.run('state.discoveredDishes.has("결정수 보석육")'));
});

test("the final tally adds only the last casualty, not deaths already counted at 199F", () => {
  const game=boot();
  game.run("ready(199); lastHit();");
  game.fireVictory();
  assert.deepEqual(game.read("record()"),["classic",200,"prep",604,5,[["bardo",83],["kain",57]]]);
  game.run(`
    beginBattle();
    state.enemies.forEach(e=>e.hp=0);
    stepCombat(1/30);
    const [bardo,kain]=state.party;
    bardo.hp=0;
    Object.assign(kain,{x:820,y:240,atb:100});
    Object.assign(state.enemies[0],{hp:1,atb:0});
    state.enemies.slice(1).forEach(e=>e.hp=0);
    lastHit();
  `);
  assert.deepEqual(game.read("record()"),["classic",200,"ended",604,6,[["kain",57]]]);
  assert.match(game.run("el.endStats.innerHTML"),/최종 골드: 1097G .*전사 이탈: 6명/);
});
