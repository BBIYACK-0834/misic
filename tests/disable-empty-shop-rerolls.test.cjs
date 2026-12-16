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
    function camp(floor) {
      state.biomeId = "saltflats";
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
      switchTab("shop");
    }
    function hireFirst() {
      const size = state.party.length;
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      if (state.party.length !== size + 1) throw new Error("Normal hire did not run");
    }
    function reachPartySize(size, free = false) {
      if (free) state.fullCourse = {hors:"훈제 등살",soup:"온천수 수란 탕",fish:"결정 관자",meat:"저온숙성 안심"};
      state.gold = 262;
      camp(31);
      for (let i = 1; i < Math.min(4,size); ++i) hireFirst();
      camp(32);
      if (size === 5) hireFirst();
    }
    function eat(ingredient) {
      addIngredientToBag(ingredient);
      const i = state.bag.find((item) => item.baseId === ingredient && !item.isSpoiled);
      feedMember("bardo",i.uid);
    }
    function snapshot() {
      return {
        gold: state.gold,
        free: state.freeRerollAvailable,
        visible: [...state.shopCandidates].sort(),
        candidates: state.shopCandidates.length,
        owned: state.party.map((p) => p.id).sort(),
        disabled: el.btnShopReroll.disabled,
      };
    }
  `);
  return {run, snapshot: () => JSON.parse(run("JSON.stringify(snapshot())")), storage};
}

test("a paid-full 33F roster can't spend half the inheritance price only reordering its three options", (t) => {
  const game = boot();
  game.run(`
    reachPartySize(5);
    eat("salt_scallop"); eat("smoked_eel");
    camp(33); eat("salt_scallop");
  `);
  const before = game.snapshot();
  assert.equal(before.gold,22);
  assert.equal(before.candidates,3);
  assert.equal(before.owned.length,5);
  assert.equal(game.run("state.party[0].eaten"),3);

  game.run("el.btnShopReroll.click();");
  const after = game.snapshot();
  const buttonText = game.run("el.btnShopReroll.textContent");
  game.run('el.shopCards.children[0].querySelector(".shop-inherit-btn").click(); el.inheritList.children[0]?.click();');
  const inherited = game.snapshot();
  t.diagnostic("33F gold before/reroll/inherit, same options, Bardo replaced: " + JSON.stringify(
    [before.gold,after.gold,inherited.gold,JSON.stringify(before.visible) === JSON.stringify(after.visible),!inherited.owned.includes("bardo")],
  ));
  assert.deepEqual(after,before);
  assert.match(buttonText,/새 후보 없음/);
  assert.equal(after.disabled,true);
  assert.equal(inherited.gold,2);
  assert.equal(game.run("state.party.length"),5);
  assert.ok(!game.run("state.party.some((p) => p.id === 'bardo')"));
});

test("an exhausted offer pool doesn't consume even the free reroll or save a new transaction", () => {
  const game = boot();
  game.run("reachPartySize(5,true); camp(33);");
  const before = game.snapshot();
  const saved = game.storage.get("gourmet_rogue_run_v6");
  assert.equal(before.free,true);
  game.run("el.btnShopReroll.click(); rerollShop();"); // even a stale action obeys the guard.
  assert.deepEqual(game.snapshot(),before);
  assert.equal(game.storage.get("gourmet_rogue_run_v6"),saved);
  assert.equal(before.disabled,true);
});

test("after the fifth hire removes one card, the paid reroll can fill two offers to three", () => {
  const game = boot();
  game.run("reachPartySize(5);");
  const before = game.snapshot();
  assert.equal(before.owned.length,5);
  assert.equal(before.candidates,2);
  assert.equal(before.disabled,false);
  game.run("el.btnShopReroll.click();");
  const after = game.snapshot();
  assert.equal(after.gold,12);
  assert.equal(after.candidates,3);
  assert.ok(before.visible.every((id) => after.visible.includes(id)));
  assert.equal(after.disabled,true);
});

test("a genuinely new option after the fifth hire may still use a free reroll once", () => {
  const game = boot();
  game.run("reachPartySize(5,true);");
  const before = game.snapshot();
  assert.equal(before.free,true);
  assert.equal(before.candidates,2);
  game.run("el.btnShopReroll.click();");
  const after = game.snapshot();
  assert.equal(after.gold,before.gold);
  assert.equal(after.free,false);
  assert.equal(after.candidates,3);
  assert.equal(after.disabled,true);
});

test("four hunters still have a wider pool than the three offers, with normal paid pricing", () => {
  const game = boot();
  game.run("reachPartySize(4);");
  const before = game.snapshot();
  assert.equal(before.owned.length,4);
  assert.equal(before.candidates,3);
  assert.equal(before.disabled,false);
  game.run("el.btnShopReroll.click();");
  const after = game.snapshot();
  assert.equal(after.gold,before.gold-10);
  assert.equal(after.candidates,3);
  assert.equal(after.disabled,false);
  assert.ok(after.visible.every((id) => !after.owned.includes(id)));
});

test("normal permadeath reopens rerolls in the next camp because an alternative exists again", () => {
  const game = boot();
  game.run("reachPartySize(5); camp(33);");
  assert.equal(game.snapshot().disabled,true);
  game.run("state.party.at(-1).hp = 0; onBattleVictory(); timers.at(-1)();");
  assert.equal(game.run("state.stage"),34);
  const after = game.snapshot();
  assert.equal(after.owned.length,4);
  assert.equal(after.candidates,3);
  assert.equal(after.disabled,false);
});

test("one-slot early scarcity still blocks a paid reroll with 9G but permits a real free roll", () => {
  const game = boot();
  game.run("camp(1); state.gold=9; renderShopTab();");
  assert.equal(game.snapshot().disabled,true);
  game.run("el.btnShopReroll.click(); rerollShop();");
  assert.equal(game.snapshot().gold,9);
  game.run("state.freeRerollAvailable = true; renderShopTab(); el.btnShopReroll.click();");
  assert.equal(game.snapshot().gold,9);
  assert.equal(game.snapshot().free,false);
  assert.equal(game.snapshot().candidates,3);
});
