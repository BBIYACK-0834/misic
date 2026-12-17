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
  run(`
    function setRolls(...rolls) {
      Math.random = () => rolls.shift() ?? 0.9;
    }
    function setSeed(seed) {
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    }
    function beginScout(biome = "saltflats") {
      state.biomeId = biome;
      enterPrepStage(1);
    }
    function playFloor(seed, limit = 2400) {
      setSeed(seed);
      beginBattle();
      const framesAtStart = state.stage;
      let frames = 0;
      while (state.phase === "battle" && frames < limit) {
        stepCombat(1 / 30);
        if (![...state.party, ...state.enemies].every(u => Number.isFinite(u.x) && Number.isFinite(u.y))) {
          throw new Error("Non-finite combat coordinates");
        }
        // Cosmetic arrays are consumed by requestAnimationFrame in the browser.
        state.hitSparks.length = 0;
        state.projectiles.length = 0;
        state.floatTexts.length = 0;
        state.slashEffects.length = 0;
        frames++;
      }
      return [state.phase,frames,framesAtStart];
    }
    function showEvent(id) {
      const i = SURVIVAL_EVENTS.findIndex(ev => ev.id === id);
      if (i < 0) throw new Error("Unknown event");
      setRolls((i + 0.5) / SURVIVAL_EVENTS.length);
      openSurvivalEvent(state.stage);
    }
    function stageTomb(floor, biome) {
      state.stage = floor;
      state.biomeId = biome;
      state.biomeTransitionDone.add(floor);
      showEvent("tomb");
    }
    function chooseTomb(roll = 0.1, localDraw = 0, globalDraw = 0) {
      setRolls(roll, localDraw, .4, globalDraw);
      el.eventChoices.children[0].click();
    }
    function bagPreview() {
      return state.bag.map(i => [i.baseId, !!i.isPrime, i.qty, i.freshness, getSellPrice(i)]);
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    settle() {
      const settlement = [...timers].reverse().find(([, item]) => item.delay === 750);
      if (!settlement) throw new Error("No real victory settlement to execute");
      timers.delete(settlement[0]);
      settlement[1].fn();
    },
  };
}

module.exports = { boot };

if (require.main === module) {
  test("deep Tomb success gives identical base-ID draws, +30G and exactly two special portions", () => {
    const game = boot();
    game.run('stageTomb(11,"bamboogale");');
    assert.match(game.run("el.eventChoices.children[0].innerHTML"), /✨특상 식재료 2개/);
    game.run('chooseTomb(0.1,0.8,0);');
    assert.deepEqual(game.read("state.bag.map(i => [i.baseId,i.isPrime,i.qty,i.tierLv])"), [
      ["bamboo_marrow",true,1,2],["salt_scallop",true,1,2],
    ]);
    assert.deepEqual(game.read("[state.gold,state.party[0].hp]"),[45,195]);
    assert.equal((game.run("el.eventOutcomeText.textContent").match(/✨특상/g)||[]).length,2);
  });

  test("same ingredients merge as two special portions, not as the existing ordinary portion", () => {
    const game = boot();
    game.run('stageTomb(3,"saltflats"); addIngredientToBag("salt_scallop"); chooseTomb();');
    assert.deepEqual(game.read('state.bag.map(i=>[i.baseId,i.isPrime,i.qty,i.freshness,i.def,getSellPrice(i)])'),[
      ["salt_scallop",false,1,3,6,16],["salt_scallop",true,2,4,8,22],
    ]);
  });

  test("full bag uses normal overflow rules and keeps two special-grade values", () => {
    const game = boot();
    game.run('stageTomb(3,"saltflats"); Object.keys(INGREDIENTS).slice(2,10).forEach(i=>addIngredientToBag(i)); chooseTomb();');
    assert.deepEqual(game.read('[state.bag.length,state.bag.every(i=>!i.isPrime && i.qty===1),state.gold]'),[8,true,67]);
  });

  test("roll boundary .599999 succeeds, .6 still loses 25% of max HP", () => {
    const a = boot(), b = boot();
    a.run('stageTomb(3,"saltflats"); chooseTomb(.599999);');
    b.run('stageTomb(3,"saltflats"); chooseTomb(.6);');
    assert.deepEqual(a.read("[state.gold,state.party[0].hp,state.bag.reduce((n,i)=>n+i.qty,0)]"),[45,195,2]);
    assert.deepEqual(b.read("[state.gold,state.party[0].hp,state.bag.length]"),[15,146,0]);
  });

  test("safe choice still gives only 15G, preserving health and the same-floor Continue action", () => {
    const game = boot();
    game.run('stageTomb(3,"saltflats"); el.eventChoices.children[1].click();');
    assert.deepEqual(game.read('[state.gold,state.party[0].hp,state.bag.length,state.phase]'),[30,195,0,"event"]);
    game.run('el.btnEventContinue.click();');
    assert.deepEqual(game.read('[state.gold,state.party[0].hp,state.bag.length,state.phase,state.stage]'),[30,195,0,"prep",3]);
  });

  test("real 3F Tomb proceeds after 1F/2F clears fund a third recruit with one sale", () => {
    const game = boot();
    game.run("beginScout();");
    assert.deepEqual(game.read("playFloor(5)"),["transition",291,1]);
    game.settle();
    assert.deepEqual(game.read("playFloor(96)"),["transition",343,2]);
    game.run("setRolls(.10,.625);");
    game.settle();
    assert.match(game.run("el.eventTitle.textContent"),/식량고 도굴/);
    assert.deepEqual(game.read("[state.stage,state.party[0].hp,state.gold]"),[3,133,29]);
    game.run(`chooseTomb(.10,0,7.5/Object.keys(INGREDIENTS).length);
      el.btnEventContinue.click(); setSeed(9234); rerollShop(); buyHunter(state.shopCandidates[0]);`);
    assert.deepEqual(game.read("[state.gold,getNextRecruitCost(),state.party.length]"),[24,45,2]);
    game.run('sellItem(state.bag.find(i=>i.baseId==="salt_scallop" && i.freshness>=3).uid);');
    assert.deepEqual(game.read("[state.gold,state.bag.some(i=>i.baseId==='chitin_marrow'),getNextRecruitCost()]"),[46,true,45]);
    game.run('buyHunter(state.shopCandidates[0]);');
    assert.deepEqual(game.read("[state.gold,state.party.length]"),[1,3]);
  });

  test("other survival events retain ordinary ingredients, quantity and currency", () => {
    const game = boot();
    game.run('state.biomeId="saltflats"; showEvent("raiders"); setRolls(0.1,0,0); el.eventChoices.children[1].click();');
    assert.deepEqual(game.read("[state.gold,state.bag.map(i=>[i.baseId,i.isPrime,i.qty])]"),[40,[["salt_scallop",false,1]]]);
    game.run('el.btnEventContinue.click(); state.stage=4; showEvent("waterfall_encounter"); setRolls(0,0,0,0); el.eventChoices.children[1].click();');
    assert.deepEqual(game.read("[state.gold,state.bag.map(i=>[i.baseId,i.isPrime,i.qty])]"),[50,[["salt_scallop",false,2]]]);
  });
}
