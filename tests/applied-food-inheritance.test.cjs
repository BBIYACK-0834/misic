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
  return run;
}

function read(run, code) {
  return JSON.parse(run(`JSON.stringify(${code})`));
}

function setup(id, floor = 1) {
  const run = boot();
  run(`
    state.party = [instantiateHunter(${JSON.stringify(id)})];
    state.stage = ${floor};
    state.gold = 90;
  `);
  return run;
}

function feed(run, ingredient, count) {
  run(`
    for (let i = 0; i < ${count}; i++) {
      const hunter = state.party[0];
      if (hunter.fullness === MAX_FULLNESS) enterPrepStage(state.stage + 1);
      addIngredientToBag(${JSON.stringify(ingredient)});
      feedMember(hunter.id, state.bag[0].uid);
    }
  `);
}

function inheritFromModal(run, target) {
  run(`
    state.shopCandidates = [${JSON.stringify(target)}];
    openInheritModal(${JSON.stringify(target)});
    el.inheritList.children.at(-1).click();
  `);
  assert.equal(run("state.party[0].id"), target);
}

for (const floor of [4, 31]) {
  test(`${floor}F Kain cannot pass on any DEF loss that his own DEF floor already absorbed`, () => {
    const run = setup("kain", floor);
    feed(run, "star_suctionpad", 3);
    assert.deepEqual(read(run, "[state.party[0].def, state.party[0].foodDef, state.party[0].eaten]"), [0, -2, 3]);
    inheritFromModal(run, "arin");
    assert.deepEqual(read(run, "[state.party[0].def, state.party[0].foodDef, state.gold]"), [7, -1, 70]);
    assert.equal(run('hasPassive(state.party[0], "leg_burn")'), true);
  });
}

test("upper SPD and crit caps do not create excess gains on inheritance", () => {
  const run = setup("bardo");
  feed(run, "photon_tail", 15);
  assert.deepEqual(read(run, "[state.party[0].spd, state.party[0].crit, state.party[0].foodSpd, state.party[0].foodCrit]"), [2.4, 0.85, 1.35, 0.80]);
  inheritFromModal(run, "arin");
  assert.deepEqual(read(run, "[state.party[0].spd, state.party[0].crit, state.party[0].foodSpd, state.party[0].foodCrit]"), [1.68, 0.45, 0.68, 0.4]);
});

test("a legal two-generation chain tracks only the DEF the intermediate hunter could receive", () => {
  const run = setup("arin", 31);
  feed(run, "star_suctionpad", 3);
  assert.equal(run("state.party[0].def"), 0);
  inheritFromModal(run, "kain");
  assert.deepEqual(read(run, "[state.party[0].def, state.party[0].foodDef]"), [0, -2]);
  feed(run, "smoked_eel", 3);
  inheritFromModal(run, "bram");
  assert.deepEqual(read(run, "[state.party[0].def, state.party[0].foodDef, state.gold]"), [4, -1, 50]);
  assert.equal(run('hasPassive(state.party[0], "leg_armor") && hasPassive(state.party[0], "leg_burn")'), true);
});

test("ordinary feeding still transfers half the real gains plus passive, and a fresh hunter starts at full HP", () => {
  const run = setup("bardo");
  feed(run, "salt_scallop", 2);
  feed(run, "smoked_eel", 1);
  assert.deepEqual(read(run, "[state.party[0].hp, state.party[0].maxHp, state.party[0].foodHp, state.party[0].foodAtk, state.party[0].foodDef, state.party[0].foodSpd]"), [195, 225, 30, 4, 12, 0.01]);
  inheritFromModal(run, "arin");
  assert.deepEqual(read(run, "[state.party[0].hp, state.party[0].maxHp, state.party[0].atk, state.party[0].def, state.party[0].spd]"), [195, 195, 20, 14, 1.01]);
  assert.equal(run('hasPassive(state.party[0], "leg_crit")'), true);
});

test("a negative max HP stat stops accumulating at the floor and the next hunter still starts full", () => {
  const run = setup("kain", 200);
  feed(run, "talon_heart", 3);
  assert.deepEqual(read(run, "[state.party[0].maxHp, state.party[0].hp, state.party[0].foodHp]"), [40, 40, -70]);
  inheritFromModal(run, "arin");
  assert.deepEqual(read(run, "[state.party[0].maxHp, state.party[0].hp, state.party[0].foodHp]"), [145, 145, -35]);
});

test("a legacy saved ledger loads without automatic migration", () => {
  const run = setup("kain");
  run(`
    Object.assign(state.party[0], { def: 0, foodDef: -15, foodSpd: 2.3 });
    saveRunState();
    loadRunState();
  `);
  assert.deepEqual(read(run, "[state.party[0].def, state.party[0].foodDef, state.party[0].foodSpd]"), [0, -15, 2.3]);
});

test("a recovery dish still heals against the updated max HP in the same feed", () => {
  const run = setup("bardo");
  run(`
    state.party[0].hp = 70;
    addIngredientToBag("salt_scallop");
    addIngredientToBag("onsen_yolk");
    for (const item of state.bag) addToPot(item.uid);
    el.btnCookNow.click();
    feedMember("bardo", state.selectedBagUid);
  `);
  assert.deepEqual(read(run, "[state.party[0].maxHp, state.party[0].hp, state.party[0].foodHp]"), [229, 173, 34]);
});
