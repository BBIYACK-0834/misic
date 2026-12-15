const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) =>
  fs.readFileSync(path.join(root, file), "utf8")
);

function boot() {
  const elements = new Map(), storage = new Map(), timers = new Map();
  let id = 0;
  function element() {
    const events = new Map();
    return {
      classList: { add() {}, remove() {}, toggle() {} }, textContent: "", value: "", style: {},
      addEventListener: (type, fn) => events.set(type, fn),
      click() { events.get("click")?.(); },
      setAttribute(name, value) { this[name] = value; },
      getContext: () => ({}), querySelector: () => element(), querySelectorAll: () => [], appendChild() {},
    };
  }
  const ctx = vm.createContext({
    document: {
      createElement: element, querySelectorAll: () => [],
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
    setTimeout(fn) { timers.set(++id, fn); return id; },
    clearTimeout: (key) => timers.delete(key),
    requestAnimationFrame() {}, window: {},
  });
  const run = (code) => vm.runInContext(code, ctx);
  run("Math.random = () => 0.9");
  scripts.forEach(run);
  return { run, tick() { for (const [key, fn] of [...timers]) if (timers.delete(key)) fn(); } };
}

test("auto toggle stays armed at a boss, while manual start still works", () => {
  const { run, tick } = boot();
  run("enterPrepStage(10); el.btnAuto.click()");
  tick();
  assert.equal(run("state.phase"), "prep");
  assert.equal(run("el.btnAuto['aria-pressed']"), "true");
  assert.match(run("el.hudStatus.textContent"), /보스 층/);
  run("el.btnStartBattle.click()");
  assert.equal(run("state.phase"), "battle");
});

test("new biome waits even after the biome was already chosen", () => {
  const { run, tick } = boot();
  run("state.biomeTransitionDone.add(11); enterPrepStage(11); el.btnAuto.click()");
  tick();
  assert.equal(run("state.phase"), "prep");
  assert.match(run("el.hudStatus.textContent"), /새 사냥터/);
});

test("event continue closes the event without launching battle", () => {
  const { run, tick } = boot();
  run('state.stage = 3; state.autoAdvance = true; openSurvivalEvent(3); el.btnEventContinue.click()');
  tick();
  assert.equal(run("state.phase"), "prep");
  assert.match(run("el.hudStatus.textContent"), /이벤트 직후/);
  run("enterPrepStage(4)");
  tick();
  assert.equal(run("state.phase"), "battle");
});

test("a bag that fills during the countdown blocks auto start", () => {
  const { run, tick } = boot();
  run(`state.autoAdvance = true;
    Object.keys(INGREDIENTS).slice(0, 7).forEach((key) => addIngredientToBag(key));
    state.bag[0].qty = state.bag[1].qty = 2;
    enterPrepStage(2);
    state.potUids = [state.bag[0].uid, state.bag[1].uid];
    cookNow();`);
  assert.equal(run("state.bag.length"), 8);
  tick();
  assert.equal(run("state.phase"), "prep");
  assert.match(run("el.hudStatus.textContent"), /가방 가득 참/);
});

test("after clearing a full bag, the current floor still needs manual launch", () => {
  const { run, tick } = boot();
  run("state.bag.length = MAX_BAG_SLOTS; el.btnAuto.click(); state.bag = []; updateHud()");
  tick();
  assert.equal(run("state.phase"), "prep");
  assert.match(run("el.hudStatus.textContent"), /가방 정리 완료/);
});

test("turning auto OFF cancels the pending start", () => {
  const { run, tick } = boot();
  run("state.autoAdvance = true; enterPrepStage(2); el.btnAuto.click()");
  tick();
  assert.equal(run("state.phase"), "prep");
  assert.equal(run("state.autoAdvance"), false);
});
