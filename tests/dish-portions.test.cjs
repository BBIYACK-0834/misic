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
    const bardo = state.party[0];
    function camp(floor, biome = "saltflats") {
      state.biomeId = biome;
      state.visitedEvents.add(floor);
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function raw(a,b) {
      [a,b].forEach((id) => addIngredientToBag(id));
      state.potUids = [a,b].map((id) => state.bag.find((i) => i.baseId === id && !i.isSpoiled).uid);
    }
    function make(a,b) {
      raw(a,b);
      cookNow();
      return state.bag.find((i) => i.uid === state.selectedBagUid);
    }
    function makeSkewer() {
      return make("frost_nerve", "obsidian_rib");
    }
    const frontDish = () => state.bag.find((i) => i.isDish);
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
  };
}

test("a matching 51F permanent recipe stays in one slot but keeps its own resale value", () => {
  const game = boot();
  game.run("camp(1); const old = makeSkewer(); camp(51); const next = makeSkewer(); const gold = state.gold;");
  assert.deepEqual(game.read("[old.uid, old.qty, old.atk, getSellPrice(old), state.bag.length]"), [game.run("next.uid"), 2, 8, 58, 1]);
  assert.match(game.run("el.bagDetailPanel.innerHTML"), /먼저 담은 것부터/);
  game.run("sellItem(old.uid);");
  assert.deepEqual(game.read("[old.qty, old.atk, getSellPrice(old), state.gold - gold]"), [1, 21, 161, 58]);
  assert.doesNotMatch(game.run("el.bagDetailPanel.innerHTML"), /먼저 담은 것부터/);
  game.run("sellItem(old.uid);");
  assert.deepEqual(game.read("[state.bag.length, state.gold - gold]"), [0, 219]);
});

test("cooking the later batch at full capacity still occupies one slot and feeding after reload uses both effects", () => {
  const first = boot();
  first.run(`
    camp(1); makeSkewer(); camp(51);
    raw("frost_nerve","obsidian_rib");
    raw("frost_nerve","obsidian_rib");
    ["salt_scallop","smoked_eel","aged_loin","ember_husk","onsen_yolk"].forEach((id) => addIngredientToBag(id));
  `);
  assert.equal(first.run("state.bag.length"), 8);
  first.run("cookNow();");
  assert.deepEqual(first.read("[state.bag.length, frontDish().qty, state.cooksLeftThisStage]"), [8, 2, 0]);
  const reload = boot(first.storage);
  reload.run('const d = frontDish(); feedMember("bardo", d.uid);');
  assert.deepEqual(reload.read("[bardo.atk, d.atk, d.qty]"), [32, 21, 1]);
  reload.run('camp(52); feedMember("bardo", d.uid);');
  assert.deepEqual(reload.read("[bardo.atk, getPassiveStacks(bardo, 'aug_pierce'), state.bag.filter((i)=>i.isDish).length]"), [53, 2, 0]);
});

test("matching-price 1F and 2F emergency stews still keep different ingredient-derived effects after cooling", () => {
  const game = boot();
  game.run(`
    camp(1, "crevasse"); make("salt_scallop","salt_scallop");
    Math.random = () => 0.1; decayIngredientFreshness();
    Math.random = () => 0.9; camp(2, "crevasse"); make("chitin_marrow","chitin_marrow");
    const d = frontDish();
  `);
  assert.deepEqual(game.read("[d.qty, d.qualityLabel, d.hp, d.def, d.freshness]"), [2, "★★★", 40, 15, 3]);
  game.run('feedMember("bardo", d.uid);');
  assert.deepEqual(game.read("[bardo.maxHp, d.qty, d.hp, d.def, d.freshness]"), [235, 1, 54, 18, 3]);
  game.run('camp(3, "crevasse"); feedMember("bardo", d.uid);');
  assert.deepEqual(game.read("[bardo.maxHp, bardo.def, state.bag.length]"), [289, 39, 0]);
});

test("aging and final spoilage apply to the whole slot, never resurrecting a later batch", () => {
  const game = boot();
  game.run(`
    camp(10, "crevasse"); make("ferment_tongue","salt_scallop");
    Math.random = () => 0.1; decayIngredientFreshness();
    Math.random = () => 0.9; camp(11); make("ferment_tongue","salt_scallop");
    const d = frontDish();
    for(let i = 0; i < 3; i++) decayIngredientFreshness();
  `);
  assert.deepEqual(game.read("[d.qty, d.freshness, isFermentPeak(d), d.dishBatches?.length]"), [2, 1, true, 2]);
  game.run("decayIngredientFreshness();");
  assert.deepEqual(game.read("[d.qty, d.freshness, d.isSpoiled, getSellPrice(d)]"), [2, 0, true, 0]);
  assert.equal(game.run("Object.hasOwn(d, 'dishBatches')"), false);
  game.run('feedMember("bardo", d.uid);');
  assert.deepEqual(game.read("[d.qty, d.isSpoiled, d.name.startsWith('상한 '), getSellPrice(d)]"), [1, true, true, 0]);
});

test("identical new portions continue using the legacy homogeneous stack", () => {
  const game = boot();
  game.run("camp(1); makeSkewer(); camp(2); makeSkewer();");
  assert.deepEqual(game.read("[state.bag.length, frontDish().qty, frontDish().atk, getSellPrice(frontDish())]"), [1, 2, 8, 58]);
  assert.equal(game.run("Object.hasOwn(frontDish(), 'dishBatches')"), false);
});

test("an old uniform save loads as uniform, mixes only when needed, then clears without leaving stale data", () => {
  const legacy = boot();
  legacy.run("camp(1); makeSkewer(); camp(2); makeSkewer();");
  const key = legacy.run("STORAGE_RUN_KEY");
  const snapshot = JSON.parse(legacy.storage.get(key));
  assert.equal(Object.hasOwn(snapshot.bag[0], "dishBatches"), false);
  delete snapshot.bag[0].isPermanent; // Older v6 permanent recipe encoding.
  legacy.storage.set(key, JSON.stringify(snapshot));

  const game = boot(legacy.storage);
  assert.deepEqual(game.read("[frontDish().qty, frontDish().isPermanent, getSellPrice(frontDish())]"), [2, true, 58]);
  game.run("camp(51); makeSkewer(); camp(52); makeSkewer(); const d = frontDish();");
  assert.deepEqual(game.read("d.dishBatches?.map(({qty,effect}) => [qty,effect.sellPrice])"), [[2,58],[2,161]]);
  assert.deepEqual(game.read(`
    [0,1,2,3].map(() => { const price = getSellPrice(d); sellItem(d.uid); return price; })
  `), [58,58,161,161]);
  assert.equal(game.run("state.bag.length"), 0);
  game.run("camp(53); makeSkewer();");
  assert.deepEqual(game.read("[frontDish().uid !== d.uid, frontDish().qty, frontDish().atk, Object.hasOwn(frontDish(), 'dishBatches')]"),
    [true, 1, 21, false]);
});

test("normalizing matching live slots retains the first slot identity and both portions", () => {
  const game = boot();
  game.run(`
    camp(1); const old = makeSkewer();
    state.bag = []; // Fixture: two separately stored portions that now share a stack key.
    camp(51); const next = makeSkewer();
    state.bag.unshift(old);
    normalizeBagStacks();
  `);
  assert.deepEqual(game.read("[state.bag.length, frontDish().uid === old.uid, frontDish().qty, frontDish().atk]"), [1, true, 2, 8]);
  game.run("sellItem(old.uid);");
  assert.deepEqual(game.read("[state.bag.length, frontDish().atk, getSellPrice(frontDish())]"), [1, 21, 161]);
});
