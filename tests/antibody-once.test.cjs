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

function boot(qty = 2) {
  const elements = new Map();
  const storage = new Map();
  function element() {
    const listeners = {};
    return {
      children: [], classList: { add() {}, remove() {}, toggle() {} }, style: {},
      addEventListener(type, handler) { listeners[type] = handler; },
      click() { listeners.click?.(); },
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
    setTimeout() {}, clearTimeout() {}, requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    state.biomeId = "saltflats";
    state.party = [instantiateHunter("arin")];
    const arin = state.party[0];
    for (let i = 0; i < ${qty}; i++) addIngredientToBag("salt_scallop");
    for (let i = 0; i < 3; i++) decayIngredientFreshness();
    const spoiledUid = state.bag[0].uid;
  `);
  return run;
}

const snapshot = (run) => JSON.parse(run(`JSON.stringify({
  hp: arin.hp, maxHp: arin.maxHp, def: arin.def, fullness: arin.fullness,
  eaten: arin.eaten, upset: arin.upsetStomach, qty: state.bag[0]?.qty || 0,
  antibodies: arin.passives.filter((p) => p.id === "antibody").length,
})`));

function feedFromBag(run, rng) {
  run(`
    state.selectedBagUid = spoiledUid;
    renderBagTab();
    Math.random = ${rng};
    document.getElementById("detail-feed-btns").children.at(-1).click();
  `);
}

test("the first successful roll grants one antibody, +28 max HP and +4 DEF, not current HP", () => {
  const run = boot();
  feedFromBag(run, "() => 0.399");
  assert.deepEqual(snapshot(run), {
    hp: 180, maxHp: 208, def: 12, fullness: 1, eaten: 1, upset: false, qty: 1, antibodies: 1,
  });
});

test("the first roll at the 40% boundary still consumes food and causes existing stomach upset", () => {
  const run = boot();
  run("arin.hp = 140");
  feedFromBag(run, "() => 0.4");
  assert.deepEqual(snapshot(run), {
    hp: 104, maxHp: 180, def: 8, fullness: 1, eaten: 1, upset: true, qty: 1, antibodies: 0,
  });
});

test("immune hunters dispose of a second item without reroll or stat gain, still obeying fullness", () => {
  const run = boot(3);
  feedFromBag(run, "() => 0.399");
  feedFromBag(run, '() => { throw Error("immune feeding should not draw RNG"); }');
  const expected = {
    hp: 180, maxHp: 208, def: 12, fullness: 2, eaten: 2, upset: false, qty: 1, antibodies: 1,
  };
  assert.deepEqual(snapshot(run), expected);
  feedFromBag(run, "() => 0.99");
  assert.deepEqual(snapshot(run), expected);
});

test("twenty additional spoiled items never repeat the one-time body-stat reward", () => {
  const run = boot(21);
  feedFromBag(run, "() => 0.399");
  for (let i = 0; i < 20; i++) {
    run("if (arin.fullness === 2) enterPrepStage(state.stage + 1)");
    feedFromBag(run, "() => 0.99");
  }
  assert.deepEqual(snapshot(run), {
    hp: 180, maxHp: 208, def: 12, fullness: 1, eaten: 21, upset: false, qty: 0, antibodies: 1,
  });
});

test("an antibody already in a saved run still disposes safely and existing stats are preserved", () => {
  const run = boot();
  run(`
    arin.passives.push({ id: "antibody", label: "🧬 독항체" });
    arin.maxHp = 460;
    arin.def = 48;
    saveRunState();
    loadRunState();
    Math.random = () => 0.99;
    feedMember("arin", spoiledUid);
  `);
  const saved = JSON.parse(run("localStorage.getItem(STORAGE_RUN_KEY)"));
  assert.equal(saved.party[0].maxHp, 460);
  assert.equal(saved.party[0].def, 48);
  assert.equal(saved.party[0].hp, 180);
  assert.equal(saved.party[0].eaten, 1);
  assert.equal(saved.bag[0].qty, 1);
});

test("acquired antibody still grants actual sulfur-environment poison immunity", () => {
  const run = boot();
  feedFromBag(run, "() => 0.399");
  const [immuneHp, ordinaryHp] = JSON.parse(run(`
    state.biomeId = "sulfurbadlands";
    const nonImmune = instantiateHunter("mina");
    state.party.push(nonImmune);
    state.enemies = spawnEnemiesForSubWave(state.stage, 1);
    state.biomeTickClock = 5;
    stepCombat(0);
    JSON.stringify([arin.hp, nonImmune.hp]);
  `));
  assert.equal(immuneHp, 180);
  assert.equal(ordinaryHp, 129);
});
