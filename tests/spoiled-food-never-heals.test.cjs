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

function boot() {
  const elements = new Map(), storage = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    return {
      width: 1060, height: 340, setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener() {}, getContext: () => ({}), querySelector: () => element(),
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
    requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    state.biomeId = "saltflats";
    const hero = state.party[0];
    function ageRaw() {
      addIngredientToBag("smoked_eel");
      for (let i = 0; i < 3; i++) decayIngredientFreshness();
    }
    function eatRotten(hp, roll = 0.9) {
      hero.hp = hp;
      Math.random = () => roll;
      feedMember("bardo", state.bag.find((b) => b.isSpoiled).uid);
    }
    function feedScallop() {
      addIngredientToBag("salt_scallop");
      feedMember("bardo", state.bag.find((i) => i.baseId === "salt_scallop" && !i.isSpoiled).uid);
    }
    function prepareLastEnemy(floor, hp) {
      enterPrepStage(floor - 3);
      addIngredientToBag("smoked_eel");
      for (let stage = floor - 3; stage <= floor; stage++) {
        if (stage > floor - 3) {
          decayIngredientFreshness();
          enterPrepStage(stage);
        }
        if (floor === 10 || (stage > floor - 3 && stage < floor)) feedScallop();
      }
      eatRotten(hp);
      beginBattle();
      if (floor === 10) {
        state.enemies.forEach((e) => { e.hp = 0; });
        stepCombat(1 / 30);
      }
      const [target, ...others] = state.enemies;
      others.forEach((e) => { e.hp = 0; });
      Object.assign(target, { hp: 35, atb: 99, x: 180, y: 240 });
      Object.assign(hero, { atb: 99, x: 150, y: 240 });
      return target;
    }
    function play() {
      for (let frame = 0; state.phase === "battle" && frame < 240; frame++) stepCombat(1 / 30);
    }
  `);
  return {
    run,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id, timer] = [...timers].find(([, t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("failed spoiled food never raises 1–8 HP, still costs the food and still causes slow", () => {
  for (let hp = 1; hp <= 8; hp++) {
    const game = boot();
    game.run(`ageRaw(); eatRotten(${hp}, 0.4);`);
    assert.deepEqual(game.read("[hero.hp, hero.upsetStomach, hero.eaten, hero.fullness, state.bag.length]"),
      [hp, true, 1, 1, 0]);
    assert.match(game.run("el.logTicker.textContent"), /HP 변화 없음/);
    assert.equal(game.run("state.floatTexts.at(-1).text"), "🤢 배탈!");
  }
});

test("above the floor, clamped damage and both messages report the actual 1 or 9 HP loss", () => {
  for (const [hp, loss] of [[9, 1], [17, 9]]) {
    const game = boot();
    game.run(`ageRaw(); eatRotten(${hp});`);
    assert.equal(game.run("hero.hp"), 8);
    assert.match(game.run("el.logTicker.textContent"), new RegExp(`HP -${loss},`));
    assert.equal(game.run("state.floatTexts.at(-1).text"), `🤢 배탈! -${loss}`);
  }
});

test("ordinary unsuccessful feeding keeps its twenty-percent loss when above the floor", () => {
  const game = boot();
  game.run("ageRaw(); eatRotten(120);");
  assert.deepEqual(game.read("[hero.hp, hero.maxHp, hero.upsetStomach]"), [81, 195, true]);
  assert.match(game.run("el.logTicker.textContent"), /HP -39,/);
});

test("first antibody awakening and an already immune hunter still bypass this damage", () => {
  const awakening = boot();
  awakening.run("ageRaw(); eatRotten(3, 0.399);");
  assert.deepEqual(awakening.read("[hero.hp, hero.maxHp, hero.def, hero.upsetStomach, hasPassive(hero, 'antibody')]"),
    [3, 223, 10, false, true]);

  const immune = boot();
  immune.run(`
    ageRaw();
    hero.hp = 2;
    hero.passives.push({id: "antibody", label: "독항체"});
    Math.random = () => { throw new Error("an immune member should not roll for poisoning"); };
    feedMember("bardo", state.bag[0].uid);
  `);
  assert.deepEqual(immune.read("[hero.hp, hero.upsetStomach, hero.eaten, hero.fullness, state.bag.length]"),
    [2, false, 1, 1, 0]);
});

test("defeated hunter is still not fed, revived or counted as having eaten", () => {
  const game = boot();
  game.run("ageRaw(); eatRotten(0);");
  assert.deepEqual(game.read("[hero.hp, hero.upsetStomach, hero.eaten, hero.fullness, state.bag.length]"),
    [0, false, 0, 0, 1]);
});

test("5F regular fight no longer receives extra survivability from deliberately failing food at 1 HP", () => {
  const game = boot();
  game.run("const target = prepareLastEnemy(5, 1); play();");
  assert.deepEqual(game.read("[hero.def, hero.hp, state.phase]"), [18, 0, "ended"]);
  assert.ok(game.run("target.hp > 0"));
});

test("10F actual boss attack is lethal at 1 HP without reverse healing; ordinary boss clear still fully heals", () => {
  const losing = boot();
  losing.run("const target = prepareLastEnemy(10, 1); play();");
  assert.deepEqual(losing.read("[state.stage, state.subWave, hero.def, hero.hp, state.phase]"),
    [10, 2, 30, 0, "ended"]);
  assert.ok(losing.run("target.hp > 0"));

  const winning = boot();
  winning.run("prepareLastEnemy(10, 120); play();");
  assert.equal(winning.run("state.phase"), "transition");
  winning.fire(750);
  assert.deepEqual(winning.read("[state.stage, hero.hp, hero.maxHp, hero.upsetStomach]"), [11, 267, 267, false]);
});
