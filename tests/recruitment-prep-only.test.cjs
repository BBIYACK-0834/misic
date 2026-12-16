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
    function camp(floor = 4, gold = 32, offer = "serin") {
      state.biomeId = "saltflats";
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      state.gold = gold;
      enterPrepStage(floor);
      state.shopCandidates = [offer];
      switchTab("shop");
    }
    function hireButton() {
      return el.shopCards.children[0].querySelector(".shop-buy-btn");
    }
    function hunterIds() { return state.party.map((p) => p.id); }
    function simulateShortOfGold(stage = 4, seed = 21) {
      let rng = seed >>> 0;
      Math.random = () => ((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
      state.party = [instantiateHunter("bardo")];
      camp(stage,16);
      state.party[0].hp = 95;
      const prepBlocked = hireButton().disabled;
      beginBattle();
      let sale = null, purchase = null;
      for(let frame=0; frame<1200 && state.phase==="battle"; frame++) {
        stepCombat(1/30);
        const drop = state.groundDrops.find((d)=>!d.collected);
        if (!sale && drop && state.phase==="battle" && state.party[0].hp>0 && state.enemies.some((e)=>e.hp>0)) {
          collectDrop(drop);
          const item = state.bag.find((i)=>i.baseId===drop.ingId);
          const proceeds = getSellPrice(item);
          sellItem(item.uid);
          sale = [state.gold,proceeds,item.baseId,item.isPrime,state.party[0].hp];
          hireButton().click();
          purchase = [state.gold, hunterIds()];
        }
      }
      return {prepBlocked,sale,purchase,phase:state.phase,party:state.party.map(p=>[p.id,p.hp,p.maxHp]),gold:state.gold};
    }
  `);
  return {
    run, storage,
    read(expr) { return JSON.parse(run("JSON.stringify(" + expr + ")")); },
  };
}

test("4F battle loot can be sold, but the proceeds cannot summon a healer into the ongoing fight", (t) => {
  const game = boot();
  const result = game.read("simulateShortOfGold()");
  t.diagnostic("4F live replay: " + JSON.stringify(result));
  assert.equal(result.prepBlocked,true);
  assert.deepEqual(result.sale?.slice(0,4),[32,16,"salt_scallop",false]);
  assert.deepEqual(result.purchase,[32,["bardo"]]);
  assert.deepEqual(result.party,[["bardo",0,195]]);
  assert.equal(result.phase,"ended");
});

test("battle entry immediately repaints a previously enabled hire, and stale clicks don't buy", () => {
  const game = boot();
  game.run("camp(); const old = hireButton();");
  assert.equal(game.run("old.disabled"),false);
  game.run("el.btnStartBattle.click();");
  assert.equal(game.run("state.phase"),"battle");
  assert.equal(game.run("hireButton().disabled"),true);
  assert.match(game.run("el.shopCards.children[0].innerHTML"),/준비 단계에서 영입/);
  const saved = game.storage.get("gourmet_rogue_run_v6");
  game.run("old.click(); buyHunter('serin');");
  assert.deepEqual(game.read("[state.gold,hunterIds()]"),[32,["bardo"]]);
  assert.equal(game.storage.get("gourmet_rogue_run_v6"),saved);
});

test("cash-rich preparation still hires a full-HP Serin at the same 25G cost and registers her for combat", () => {
  const game = boot();
  game.run("camp(4,25); hireButton().click();");
  assert.deepEqual(game.read("[state.gold,hunterIds(),state.party[1].hp,state.party[1].gridCol]"),
    [0,["bardo","serin"],115,0]);
  game.run("beginBattle();");
  assert.deepEqual(game.read("Object.keys(state.battleStats)"),["bardo","serin"]);
});

test("victory remains closed until the next preparation deck is rendered", () => {
  const game = boot();
  game.run("camp(); beginBattle(); state.enemies.forEach(e=>e.hp=0); stepCombat(1/30);");
  assert.equal(game.run("state.phase"),"transition");
  assert.equal(game.run("hireButton().disabled"),true);
  game.run("buyHunter('serin');");
  assert.deepEqual(game.read("hunterIds()"),["bardo"]);
  game.run("timers.at(-1)();");
  assert.equal(game.run("state.stage"),5);
  assert.equal(game.run("state.phase"),"prep");
  assert.equal(game.run("hireButton().disabled"),false);
});

test("an event (including result confirmation) repaints the hire and returns it in prep", () => {
  const game = boot();
  game.run("camp(); openSurvivalEvent(4);");
  assert.equal(game.run("state.phase"),"event");
  assert.equal(game.run("hireButton().disabled"),true);
  game.run("el.eventChoices.children[1].click();");
  assert.equal(game.run("hireButton().disabled"),true);
  game.run("el.btnEventContinue.click();");
  assert.equal(game.run("state.phase"),"prep");
  assert.equal(game.run("hireButton().disabled"),false);
});

test("biome selection repaints the hire and returns it in ordinary prep", () => {
  const game = boot();
  game.run("camp(11); openBiomeChoiceModal([BIOMES.caldera,BIOMES.cloudsea]);");
  assert.equal(game.run("state.phase"),"biomeChoice");
  assert.equal(game.run("hireButton().disabled"),true);
  game.run("el.biomeChoiceCards.children[0].click();");
  assert.equal(game.run("state.biomeId"),"caldera");
  assert.equal(game.run("state.phase"),"prep");
  assert.equal(game.run("hireButton().disabled"),false);
});

test("existing living-donor inheritance remains available during battle", () => {
  const game = boot();
  game.run(`
    camp(4);
    addIngredientToBag("salt_scallop");
    feedMember("bardo",state.bag[0].uid);
    addIngredientToBag("smoked_eel");
    feedMember("bardo",state.bag[0].uid);
    camp(5);
    addIngredientToBag("salt_scallop");
    feedMember("bardo",state.bag[0].uid);
    beginBattle();
    el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
    el.inheritList.children[0].click();
  `);
  assert.deepEqual(game.read("[state.phase,state.gold,hunterIds()]"),["battle",12,["serin"]]);
});
