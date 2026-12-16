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
    const events = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelector: () => element(),
      querySelectorAll: () => [], appendChild(child) { this.children.push(child); },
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
    requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  run(`
    const hero = state.party[0];
    function camp(biome, floor) {
      state.biomeId = biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function equip() {
      ["frost_nerve","aged_loin"].forEach((id) => addIngredientToBag(id));
      state.potUids = ["frost_nerve","aged_loin"].map((id) => state.bag.find((i) => i.baseId === id).uid);
      cookNow();
      feedMember("bardo", state.selectedBagUid);
    }
    function prepare(biome = "saltflats", floor = 6) {
      camp(biome, floor);
      equip();
      beginBattle();
    }
    function chargeShock(hp = hero.hp) {
      const [first, second, ...rest] = state.enemies;
      Object.assign(first, {x:hero.x+25,y:hero.y,hp:70,atb:0});
      Object.assign(second, {x:hero.x+100,y:hero.y,hp:60,atb:0});
      rest.forEach((e) => { e.hp = 0; e.dropped = true; });
      Object.assign(hero, {hp, hitCount:3, atb:100});
      stepCombat(1/30);
      return [first.hp, second.hp];
    }
    function nextEnemyHit(enemy = state.enemies[0], atk = enemy.atk) {
      state.party.forEach((p) => { p.atb = 0; });
      Object.assign(enemy,{x:hero.x+20,y:hero.y,atb:100,atk});
      state.enemies.filter((u)=>u!==enemy).forEach((u)=>{u.atb=0;});
      stepCombat(1/30);
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id, timer] = [...timers].find(([, t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("a real 6F fourth hit makes a shield, not HP or healing meter credit; ordinary camp keeps only real HP", () => {
  const game = boot();
  game.run('prepare();');
  assert.deepEqual(game.read("[hero.maxHp, getPassiveStacks(hero,'aug_shock')]"), [208, 1]);
  assert.deepEqual(game.read("chargeShock(85)"), [34, 52]);
  assert.deepEqual(game.read("[hero.hp, hero.shockShield, state.battleStats.bardo.heal, state.battleStats.bardo.dmg]"), [85, 8, 0, 44]);
  assert.match(game.run("el.partyGrid.children[0].innerHTML"), /보호막 8/);
  game.run(`
    const [first,second] = state.enemies;
    first.hp = 3; hero.atb = 100; stepCombat(1/30);
    Object.assign(second,{x:hero.x+30,y:hero.y,hp:3,atb:0});
    hero.atb = 100; stepCombat(1/30);
    stepCombat(1/30);
  `);
  assert.deepEqual(game.read("[state.phase, hero.hp, hero.shockShield]"), ["transition", 85, 0]);
  game.fire(750);
  assert.deepEqual(game.read("[state.stage, hero.hp, hero.shockShield]"), [7, 85, 0]);
});

test("a full-HP cast protects against the next real hit, then depleted shield cannot protect twice", () => {
  const game = boot();
  game.run("prepare(); chargeShock(hero.maxHp);");
  assert.deepEqual(game.read("[hero.hp, hero.shockShield, state.battleStats.bardo.heal]"), [208, 8, 0]);
  game.run("nextEnemyHit();");
  assert.deepEqual(game.read("[hero.hp, hero.shockShield]"), [202, 0]); // 14-point real hit, with 8 blocked.
  assert.ok(game.read("state.floatTexts.map((t)=>t.text)").includes("🛡️ 흡수 8"));
  game.run("nextEnemyHit();");
  assert.deepEqual(game.read("[hero.hp, hero.shockShield]"), [188, 0]);
});

test("an unspent barrier refreshes instead of stacking, and a blocked hit still triggers one Frostguard reflection", () => {
  const game = boot();
  game.run(`
    prepare(); chargeShock(85); chargeShock();
    addOrStackPassive(hero, {id:"aug_frostguard"});
    const before = state.enemies[0].hp;
    const heroDamage = state.battleStats.bardo.dmg;
    nextEnemyHit(state.enemies[0], 0); // Engine minimum incoming hit is 3 in this fixture.
  `);
  assert.deepEqual(game.read("[hero.hp, hero.shockShield, before-state.enemies[0].hp, state.battleStats.bardo.dmg-heroDamage, state.battleStats.bardo.heal]"), [85, 5, 4, 4, 0]);
});

test("shield continues into actual 10F reinforcement and expires at final boss victory; boss heal stays full", () => {
  const game = boot();
  game.run(`
    prepare("saltflats",10); chargeShock(85);
    state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(1/30);
  `);
  assert.deepEqual(game.read("[state.phase,state.subWave,hero.hp,hero.shockShield]"), ["battle",2,85,8]);
  game.run("state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(1/30);");
  game.fire(750);
  assert.deepEqual(game.read("[state.stage,hero.hp,hero.shockShield]"), [11,208,0]);
});

test("environmental lava bypasses the shield, and loss clears the shield", () => {
  const game = boot();
  game.run(`
    prepare("magmariver");
    chargeShock(12);
    state.biomeTickClock = 3.99; stepCombat(1/30);
  `);
  assert.deepEqual(game.read("[hero.hp,hero.shockShield]"), [6,8]);
  game.run("state.biomeTickClock = 3.99; stepCombat(1/30);");
  assert.deepEqual(game.read("[state.phase,hero.hp,hero.shockShield]"), ["ended",0,0]);
});

test("new recruits have no shield; saved/reloaded runs omit the barrier before the next fight", () => {
  const game = boot();
  game.run("prepare(); chargeShock(85); state.gold=100; buyHunter('kain');");
  const key = game.run("STORAGE_RUN_KEY");
  assert.equal(game.run("state.party[1].shockShield"), 0);
  const saved = JSON.parse(game.storage.get(key));
  assert.equal(Object.hasOwn(saved.party[0], "shockShield"), false);
  // Also reject any transient field already present in a fixture/older run.
  saved.party[0].shockShield = 7;
  game.storage.set(key, JSON.stringify(saved));
  const reload = boot(game.storage);
  assert.deepEqual(reload.read("[state.phase,hero.hp,hero.shockShield]"), ["prep",85,0]);
  reload.run("beginBattle();");
  assert.deepEqual(reload.read("[hero.hp,hero.shockShield]"), [85,0]);
});

test("real Serin healing still raises current HP and credits the healing meter", () => {
  const game = boot();
  game.run(`
    camp("saltflats",6);
    state.gold = 100;
    buyHunter("serin");
    beginBattle();
    hero.hp = 85;
    const healer = state.party.find((p) => p.humanType === "serin");
    Object.assign(healer,{atb:100});
    hero.atb = 0;
    stepCombat(1/30);
  `);
  assert.deepEqual(game.read("[hero.hp, hero.shockShield || 0, state.battleStats.serin.heal]"), [114,0,29]);
});
