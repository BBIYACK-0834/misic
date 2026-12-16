const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot() {
  const elements = new Map(), storage = new Map(), timers = new Map();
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
    state.biomeId = "saltflats";
    const hero = state.party[0];
    function makeDish(a = "frost_nerve", b = "aged_loin") {
      [a, b].forEach((id) => addIngredientToBag(id));
      state.potUids = [a, b].map((id) => state.bag.find((item) => item.baseId === id).uid);
      cookNow();
      return state.bag.find((item) => item.uid === state.selectedBagUid);
    }
    function eatRaw(id = "salt_scallop") {
      addIngredientToBag(id);
      feedMember("bardo", state.bag.find((item) => item.baseId === id && !item.isSpoiled).uid);
    }
    function clearFloor() {
      beginBattle();
      state.enemies.forEach((e) => { e.hp = 0; }); // Staged victory to exercise genuine transitions.
      stepCombat(1 / 30);
    }
    function spoiled() {
      return state.bag.filter((item) => item.isSpoiled);
    }
  `);
  return {
    run,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    advance() {
      run("clearFloor()");
      const [id, timer] = [...timers].find(([, t]) => t.delay === 750);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("an actual 1F recipe that expired at 3F costs its stated one fullness after a raw meal", () => {
  const game = boot();
  game.run("makeDish();");
  game.advance();
  game.run("eatRaw();");
  game.advance();
  game.run("eatRaw(); hero.hp = 120;");
  assert.deepEqual(game.read("[state.stage, hero.fullness, hero.eaten, spoiled()[0].isDish]"), [3, 1, 2, true]);
  assert.match(game.run("spoiled()[0].desc"), /포만1/);
  assert.ok(game.run("state.shopCandidates.includes('mina') && state.gold >= 20"));
  game.run('openInheritModal("mina");');
  assert.match(game.run("el.inheritList.children[0].className"), /locked/);
  game.run('el.btnCancelInherit.click(); feedMember("bardo", spoiled()[0].uid);');
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, hero.hp, hero.upsetStomach, spoiled().length]"), [2, 3, 74, true, 0]);
  const gold = game.run("state.gold");
  game.run('openInheritModal("mina");');
  assert.doesNotMatch(game.run("el.inheritList.children[0].className"), /locked/);
  game.run("el.inheritList.children[0].click();");
  assert.deepEqual(game.read("[state.party[0].id, state.gold]"), ["mina", gold - 20]);
});

test("two expired cooked dishes can clear two bag slots and avoid overflow without extra fullness", () => {
  const game = boot();
  game.run("makeDish();");
  game.advance();
  game.run('makeDish("ember_husk", "aged_loin");');
  game.advance();
  game.advance();
  game.run(`
    ["salt_scallop", "smoked_eel", "aged_loin", "frost_nerve", "ember_husk", "onsen_yolk"].forEach((id) => addIngredientToBag(id));
    hero.hp = 120;
    const gold = state.gold;
  `);
  assert.deepEqual(game.read("[state.stage, state.bag.length, spoiled().length]"), [4, 8, 2]);
  game.run('spoiled().forEach((item) => feedMember("bardo", item.uid));');
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, hero.hp, state.bag.length, spoiled().length]"), [2, 2, 42, 6, 0]);
  game.run('addIngredientToBag("chitin_marrow"); addIngredientToBag("starlight_gel");');
  assert.deepEqual(game.read("[state.bag.length, state.bag.slice(-2).map((item) => item.baseId), state.gold - gold]"),
    [8, ["chitin_marrow", "starlight_gel"], 0]);
});

test("fresh cooked dishes still require both slots and cannot follow a raw meal", () => {
  const game = boot();
  game.run('const dish = makeDish(); eatRaw(); feedMember("bardo", dish.uid);');
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, state.bag.includes(dish)]"), [1, 1, true]);
  game.advance();
  game.run('feedMember("bardo", dish.uid);');
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, getPassiveStacks(hero, 'aug_shock'), state.bag.includes(dish)]"), [2, 2, 1, false]);
});

test("raw spoilage still costs one and the same HP risk consumes its item", () => {
  const game = boot();
  game.run('addIngredientToBag("onsen_yolk");');
  game.advance();
  game.advance();
  game.run('eatRaw(); hero.hp = 120; feedMember("bardo", spoiled()[0].uid);');
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, hero.hp, hero.upsetStomach, spoiled().length]"), [2, 2, 77, true, 0]);
});

test("with a full stomach no spoiled dish is consumed or rolled", () => {
  const game = boot();
  game.run("makeDish();");
  game.advance();
  game.advance();
  game.run(`
    eatRaw();
    eatRaw();
    Math.random = () => { throw new Error("Full hunter should not roll."); };
    feedMember("bardo", spoiled()[0].uid);
  `);
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, spoiled().length]"), [2, 2, 1]);
});

test("the 40% awakening branch still works and expired dishes never grant the fresh augment", () => {
  const game = boot();
  game.run("makeDish();");
  game.advance();
  game.advance();
  game.run('Math.random = () => 0.39; feedMember("bardo", spoiled()[0].uid);');
  assert.deepEqual(game.read("[hero.fullness, hero.eaten, hero.maxHp, hero.def, hasPassive(hero, 'antibody'), getPassiveStacks(hero, 'aug_shock'), spoiled().length]"),
    [1, 1, 223, 10, true, 0, 0]);
});
