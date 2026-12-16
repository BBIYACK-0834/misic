const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) =>
  [file, fs.readFileSync(path.join(root, file), "utf8")]
);

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    const events = new Map();
    return {
      width: 1060, height: 340, setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelector: () => element(),
      querySelectorAll: () => [], appendChild() {},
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
  for (const [file, code] of scripts) run(code, file);
  run(`
    const bardo = state.party[0];
    function camp(floor, biome) {
      state.biomeId = biome;
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function cookAndEat(id, a, b) {
      [a, b].forEach((ing) => addIngredientToBag(ing));
      state.potUids = [a, b].map((ing) => state.bag.find((i) => i.baseId === ing).uid);
      cookNow();
      feedMember(id, state.selectedBagUid);
    }
    function feedScallop(id) {
      addIngredientToBag("salt_scallop");
      feedMember(id, state.bag.find((i) => i.baseId === "salt_scallop").uid);
    }
    function stack(biome, a, b) {
      for (let i = 51; i <= 53; i++) {
        camp(i, biome);
        cookAndEat("bardo", a, b);
      }
      camp(55, biome);
      beginBattle();
    }
    function chargedAttack(unit, targets) {
      const [first, second] = state.enemies;
      Object.assign(first, { hp: 140, maxHp: 140, x: unit.x + 20, y: unit.y, def: 5, atb: 0 });
      Object.assign(second, { hp: targets, maxHp: Math.max(140, targets), x: unit.x + 65, y: unit.y, atb: 0 });
      state.enemies.slice(2).forEach((e) => { e.hp = 0; });
      Math.random = () => 0.1;
      unit.atb = 100;
      stepCombat(1 / 30);
      return [first.hp, second.hp];
    }
    function chargedEnemyAttack(unit, hp) {
      const [e] = state.enemies;
      Object.assign(e, { hp, maxHp: Math.max(100, hp), x: unit.x + 20, y: unit.y, atb: 100 });
      state.enemies.slice(1).forEach((other) => { other.hp = 0; });
      state.party.forEach((u) => { u.atb = 0; });
      Math.random = () => 0.1;
      stepCombat(1 / 30);
      return e.hp;
    }
    function fortress(biome) {
      state.gold = 100;
      buyHunter("arin");
      camp(51, biome);
      feedScallop("arin");
      feedScallop("arin");
      camp(52, biome);
      feedScallop("arin");
      executeInheritance("arin", "mina", 20);
      feedScallop("mina");
      feedScallop("mina");
      camp(53, biome);
      feedScallop("mina");
      executeInheritance("mina", "kain", 20);
      camp(55, biome);
      beginBattle();
      const unit = state.party.find((p) => p.id === "kain");
      return unit;
    }
  `);
  return {
    run,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
  };
}

test("55F Meteorcrater buffs the damaging half of a real three-stack shock, not the heal", () => {
  const game = boot();
  game.run('stack("meteorcrater", "frost_nerve", "aged_loin"); bardo.hitCount = 3; bardo.hp = 100;');
  assert.deepEqual(game.read("[state.stage, bardo.maxHp, getPassiveStacks(bardo, 'aug_shock')]"), [55, 300, 3]);
  assert.deepEqual(game.read("chargedAttack(bardo, 39)"), [31, 0]);
  assert.deepEqual(game.read("[bardo.hp, state.groundDrops.length, state.battleStats.bardo.heal, state.battleStats.bardo.dmg]"), [136, 1, 36, 150]);
  assert.ok(game.read("state.floatTexts.map((t) => t.text)").includes("⚡-41"));
});

test("neutral three-stack shock keeps its original damage and healing", () => {
  const game = boot();
  game.run('stack("saltflats", "frost_nerve", "aged_loin"); bardo.hitCount = 3; bardo.hp = 100;');
  assert.deepEqual(game.read("chargedAttack(bardo, 39)"), [45, 3]);
  assert.deepEqual(game.read("[bardo.hp, state.groundDrops.length, state.battleStats.bardo.heal]"), [136, 0, 36]);
});

test("three real Frostguard dishes reflect Meteorcrater damage without changing the incoming hit", () => {
  const game = boot();
  game.run('stack("meteorcrater", "frost_nerve", "salt_scallop"); bardo.hp = bardo.maxHp;');
  assert.deepEqual(game.read("[bardo.def, getPassiveStacks(bardo, 'aug_frostguard')]"), [48, 3]);
  assert.equal(game.run("chargedEnemyAttack(bardo, 95)"), 0);
  assert.deepEqual(game.read("[bardo.maxHp - bardo.hp, state.battleStats.bardo.dmg, state.groundDrops.length]"), [148, 99, 1]);
  assert.ok(game.read("state.floatTexts.map((t) => t.text)").includes("❄️-99"));
});

test("neutral Frostguard retains the original 86 reflected damage", () => {
  const game = boot();
  game.run('stack("saltflats", "frost_nerve", "salt_scallop");');
  assert.equal(game.run("chargedEnemyAttack(bardo, 95)"), 9);
  assert.equal(game.run("state.battleStats.bardo.dmg"), 86);
});

test("Meteorcrater Fortress uses the same one-time modifier after genuine chained inheritance", () => {
  const game = boot();
  game.run('const unit = fortress("meteorcrater");');
  assert.equal(game.run("hasPassive(unit, 'res_fortress')"), true);
  const base = game.run("Math.round(unit.def * 2.8)");
  const boosted = Math.round(base * 1.15);
  assert.ok(boosted > base + 1);
  assert.equal(game.run(`chargedEnemyAttack(unit, ${base + 1})`), 0);
  assert.equal(game.run("state.battleStats.kain.dmg"), boosted);
  assert.ok(game.read("state.floatTexts.map((t) => t.text)").includes(`🛡️-${boosted}`));
});

test("ordinary hit and derived splash are not multiplied a second time", () => {
  function hit(biome) {
    const game = boot();
    game.run(`stack("${biome}", "glow_liver", "obsidian_rib");`);
    assert.equal(game.run("getPassiveStacks(bardo, 'aug_splash')"), 3);
    const [primary, splash] = game.read("chargedAttack(bardo, 140)");
    return [140 - primary, 140 - splash];
  }
  const [normalHit] = hit("saltflats");
  const [meteorcraterHit, meteorcraterSplash] = hit("meteorcrater");
  assert.equal(meteorcraterHit, Math.round(normalHit * 1.15));
  assert.equal(meteorcraterSplash, Math.round(meteorcraterHit * 0.36));
});

test("volcanic heat and sulfur poison remain environmental damage at their original percentages", () => {
  for (const [biome, clock, fraction] of [["magmariver", 3.99, 0.03], ["sulfurbadlands", 4.99, 0.02]]) {
    const game = boot();
    game.run(`camp(55, "${biome}"); beginBattle(); state.biomeTickClock = ${clock};`);
    const [pHp, eHp] = game.read("[bardo.hp, state.enemies[0].hp]");
    game.run("stepCombat(1 / 30);");
    assert.deepEqual(game.read("[bardo.hp, state.enemies[0].hp]"),
      [pHp - Math.round(pHp * fraction), eHp - Math.round(eHp * fraction)]);
    assert.deepEqual(game.read("state.battleStats.bardo"), { dmg: 0, heal: 0 });
  }
});
