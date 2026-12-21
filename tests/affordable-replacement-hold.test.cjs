const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    let html = "";
    const classes = new Set(["hidden"]), events = new Map(), queries = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; queries.clear(); },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelectorAll: () => [],
      querySelector(selector) {
        if (!queries.has(selector)) queries.set(selector, element());
        return queries.get(selector);
      },
      appendChild(child) { this.children.push(child); },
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
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>[...timers].some(([,t])=>t.delay===350) && (fire(350),true) });
  return { run, result: (expr) => JSON.parse(run("JSON.stringify((" + expr + "))")) };
}

function settleVictory({gold = 20, stage = 4, fallen = 1, auto = true, full = false, settleEvent = false} = {}) {
  const g = boot();
  g.run(`
    startNewRun();
    state.biomeId = "saltflats";
    for (const f of [${stage}, ${stage+1}]) state.visitedEvents.add(f);
    enterPrepStage(${stage});
    state.phase = "battle";
    state.autoAdvance = ${auto};
    state.gold = ${gold};
    state.party.push(instantiateHunter("kain", 0, 1));
    if (${fallen} === 2) state.party.push(instantiateHunter("marco", 0, 2));
    for (let i = 1; i <= ${fallen}; i++) state.party[i].hp = 0;
    if (${full}) {
      state.bag = Object.values(INGREDIENTS).slice(0, MAX_BAG_SLOTS).map((item, i) => ({
        baseId: item.id, uid: 200 + i, qty: 1, name: item.name, icon: item.icon,
        freshness: 3, isDish: false, isPrime: false, isSpoiled: false
      }));
    }
    if (${settleEvent}) {
      state.visitedEvents.delete(${stage+1});
      Math.random = () => 0;
    }
    state.enemies.forEach((enemy) => { enemy.hp = 0; });
    state.subWave = state.maxSubWaves;
    stepCombat(1/30);
    testSettle();
  `);
  return g;
}

test("ordinary win settles two permanently lost hunters before holding for an affordable replacement", () => {
  const g = settleVictory({fallen: 2});
  assert.equal(g.run("state.phase"), "prep");
  assert.equal(g.run("state.stage"), 5);
  assert.equal(g.run("state.gold"), 28); // Saltflats 4F victory gold 8G.
  assert.equal(g.run("state.fallenCount"), 2);
  assert.deepEqual(g.result("state.party.map(p => p.id)"), ["bardo"]);
  assert.match(g.run("el.prepMsg.textContent"), /전사 2명.*25G/);
  assert.equal(g.run("state.autoAdvance"), true);
  assert.equal(g.run("testAuto()"), false);
  assert.equal(g.run("el.btnStartBattle.disabled"), false);
});

test("the same camp allows real replacement purchase or explicit next battle", () => {
  const g = settleVictory();
  g.run(`
    switchTab("shop");
    el.shopCards.children[0].querySelector(".shop-buy-btn").click();
  `);
  assert.equal(g.run("state.gold"), 3);
  assert.equal(g.run("state.party.length"), 2);
  assert.equal(g.run("state.party[1].hp === state.party[1].maxHp"), true);
  assert.equal(g.run("testAuto()"), false);
  g.run("el.btnStartBattle.click()");
  assert.equal(g.run("state.phase"), "battle");
  const skip = settleVictory();
  skip.run("el.btnStartBattle.click()");
  assert.equal(skip.run("state.phase"), "battle");
  assert.equal(skip.run("state.party.length"), 1);
  assert.equal(skip.run("state.gold"), 28);
});

test("an unfunded replacement or victory without losses still uses the normal timer", () => {
  const cheap = settleVictory({gold: 16});
  assert.equal(cheap.run("state.gold"), 24);
  assert.match(cheap.run("el.prepMsg.textContent"), /5F 준비/);
  assert.equal(cheap.run("testAuto()"), true);
  assert.equal(cheap.run("state.phase"), "battle");
  const exact = settleVictory({gold: 17});
  assert.equal(exact.run("state.gold"), 25);
  assert.match(exact.run("el.prepMsg.textContent"), /25G/);
  assert.equal(exact.run("testAuto()"), false);
  const none = settleVictory({fallen: 0,gold: 60});
  assert.equal(none.run("testAuto()"), true);
  assert.equal(none.run("state.phase"), "battle");
});

test("manual mode, boss preparation, and full bag retain the normal existing messages and stops", () => {
  for (const [input, expected] of [[{auto:false}, /5F 준비/], [{full:true}, /5F 준비/],
    [{stage:9}, /10F 보스 층/]]) {
    const g = settleVictory(input);
    assert.match(g.run("el.prepMsg.textContent"), expected);
    assert.equal(g.run("testAuto()"), false);
  }
});

test("event modal and later camp keep stock continuation instead of a stale replacement hold", () => {
  const g = settleVictory({settleEvent: true});
  assert.equal(g.run("state.phase"), "event");
  assert.equal(g.run("testAuto()"), false);
  g.run("el.eventChoices.children[0].click(); el.btnEventContinue.click()");
  assert.equal(g.run("state.phase"), "prep");
  assert.equal(g.run("testAuto()"), true);
  assert.equal(g.run("state.phase"), "battle");
});

test("unrelated later floors or new runs never inherit the casualty hold", () => {
  const g = settleVictory();
  g.run("state.visitedEvents.add(6); enterPrepStage(6)");
  assert.equal(g.run("testAuto()"), true);
  const newRun = settleVictory();
  newRun.run("startNewRun()");
  assert.equal(newRun.run("state.stage"), 1);
  assert.equal(newRun.run("state.fallenCount"), 0);
  assert.equal(newRun.run("testAuto()"), true);
});
