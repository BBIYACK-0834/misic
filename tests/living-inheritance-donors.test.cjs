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

function boot({ donorMeals = 3, survivorMeals = 0 } = {}) {
  const elements = new Map();
  const storage = new Map();
  const timers = [];
  function element() {
    const listeners = {};
    const queries = new Map();
    let contents = "";
    return {
      children: [], classList: { add() {}, remove() {}, toggle() {} }, style: {},
      set innerHTML(value) {
        contents = value;
        this.children.length = 0;
        queries.clear();
      },
      get innerHTML() { return contents; },
      addEventListener(type, handler) { listeners[type] = handler; },
      click() { if (!this.disabled) listeners.click?.(); },
      getContext: () => ({}),
      querySelector(selector) {
        if (!queries.has(selector)) {
          const child = element();
          child.disabled = contents.includes(`${selector.slice(1)}" disabled`);
          queries.set(selector, child);
        }
        return queries.get(selector);
      },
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
    setTimeout: (fn) => timers.push(fn),
    clearTimeout() {}, requestAnimationFrame() {}, window: {},
    timers,
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const [file, code] of scripts) run(code, file);
  run(`
    state.biomeId = "saltflats";
    const donor = instantiateHunter("bardo", 1, 1);
    const survivor = instantiateHunter("mina", 0, 1);
    state.party = [donor, survivor];
    state.stage = 4;
    state.gold = 60;
    for (const [hunter, meals] of [[donor, ${donorMeals}], [survivor, ${survivorMeals}]]) {
      for (let i = 0; i < meals; i++) {
        if (hunter.fullness === MAX_FULLNESS) enterPrepStage(state.stage + 1);
        addIngredientToBag("salt_scallop");
        feedMember(hunter.id, state.bag[0].uid);
      }
    }
    state.shopCandidates = ["arin"];
    switchTab("shop");
    el.btnStartBattle.click();
  `);
  return run;
}

function snapshot(run) {
  return JSON.parse(run(`JSON.stringify({
    party: state.party.map((p) => [p.id, p.hp]),
    discarded: state.fallenCount,
    gold: state.gold,
    candidates: state.shopCandidates,
  })`));
}

function knockOutDonor(run) {
  run(`
    donor.hp = 1;
    const hitter = state.enemies[0];
    hitter.x = donor.x;
    hitter.y = donor.y;
    enemyAct(hitter);
  `);
  assert.equal(run("donor.hp"), 0);
  assert.equal(run("survivor.hp"), 132);
}

function openFromShop(run) {
  run('el.shopCards.children[0].querySelector(".shop-inherit-btn").click()');
}

test("fresh shop view disables inheritance when the only fed hunter has fallen", () => {
  const run = boot();
  knockOutDonor(run);
  run('switchTab("shop")');
  assert.equal(run('el.shopCards.children[0].querySelector(".shop-inherit-btn").disabled'), true);
  assert.match(run("el.shopCards.children[0].innerHTML"), /생존 · 먹방 3회/);
});

test("a fallen donor stays visibly locked even if another donor keeps the shop option available", () => {
  const run = boot({ survivorMeals: 3 });
  knockOutDonor(run);
  run('switchTab("shop")');
  openFromShop(run);
  assert.match(run("el.inheritList.children[0].className"), /locked/);
  assert.match(run("el.inheritList.children[0].innerHTML"), /쓰러진 헌터는 계승할 수 없습니다/);
  const before = snapshot(run);
  run("el.inheritList.children[0].click()");
  assert.deepEqual(snapshot(run), before);
  run("el.inheritList.children[1].click()");
  assert.deepEqual(snapshot(run).party.map(([id]) => id), ["bardo", "arin"]);
  assert.equal(run("state.gold"), 40);
});

test("an open modal revalidates a donor killed before clicking, without taking gold or rewriting saves", () => {
  const run = boot();
  openFromShop(run);
  run("const oldCard = el.inheritList.children[0];");
  knockOutDonor(run);
  const before = snapshot(run);
  const saved = run("localStorage.getItem(STORAGE_RUN_KEY)");
  run("oldCard.click()");
  assert.deepEqual(snapshot(run), before);
  assert.match(run("el.inheritList.children[0].className"), /locked/);
  assert.equal(run("state.party[0] === donor"), true);
  assert.equal(run("donor.foodHp"), 54);
  assert.equal(run("localStorage.getItem(STORAGE_RUN_KEY)"), saved);
});

test("the victory transition still counts and removes the fallen donor instead of saving them", () => {
  const run = boot();
  openFromShop(run);
  run("const stale = el.inheritList.children[0];");
  knockOutDonor(run);
  run("state.enemies.forEach((e) => { e.hp = 0; }); stepCombat(0);");
  assert.equal(run("state.phase"), "transition");
  const afterVictoryReward = run("state.gold");
  run("stale.click(); timers.shift()();");
  assert.deepEqual(snapshot(run).party, [["mina", 132]]);
  assert.equal(run("state.fallenCount"), 1);
  assert.equal(run("state.gold"), afterVictoryReward);
  const saved = JSON.parse(run("localStorage.getItem(STORAGE_RUN_KEY)"));
  assert.deepEqual(saved.party.map((p) => p.id), ["mina"]);
});

test("a living three-meal donor at 1 HP can still pass on its stats and legacy mid-battle", () => {
  const run = boot();
  run("donor.hp = 1");
  openFromShop(run);
  run("el.inheritList.children[0].click()");
  assert.deepEqual(snapshot(run).party, [["arin", 207], ["mina", 132]]);
  assert.equal(run("state.gold"), 40);
  assert.equal(run("state.fallenCount"), 0);
  assert.equal(run('hasPassive(state.party[0], "leg_crit")'), true);
});

test("a living but underfed donor cannot bypass the existing three-meal requirement at execution", () => {
  const run = boot({ donorMeals: 2 });
  const before = snapshot(run);
  run('executeInheritance("bardo", "arin", 20)');
  assert.deepEqual(snapshot(run), before);
  assert.match(run("el.inheritList.children[0].innerHTML"), /현재 2회/);
});
