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
    const classes = new Set(["hidden"]), events = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelector: () => element(), querySelectorAll: () => [],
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
    function camp(floor) {
      state.biomeId = "abyssreef";
      state.visitedEvents.add(floor);
      state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function harvestBeforeRaid() {
      Math.random = () => 0.4;
      camp(31);
      state.party.push(instantiateHunter("luna",1,0));
      beginBattle();
      const roster = state.enemies.map((e)=>e.sprite);
      if (roster.filter((id)=>id==="reefcrab").length !== 5) throw new Error("unexpected source roster");
      // Settle the authored enemies' real drops under controlled common/prime rolls.
      for (const e of state.enemies) {
        e.hp = 0;
        Math.random = () => e.sprite === "reefcrab" ? 0.4 : 0.1;
        checkMonsterDeath(e);
      }
      Math.random = () => 0.4;
      stepCombat(1/30); // real Luna victory bonus uses the same local crab due to the controlled roll.
    }
    function startRaid(button, nextDraws) {
      state.pendingEventResult = null; // fresh independent event in each replay.
      state.phase = "prep";
      Math.random = () => 0;
      openSurvivalEvent(state.stage);
      Math.random = () => nextDraws.length ? nextDraws.shift() : 0.4;
      el.eventChoices.children[button].click();
    }
    function snapshot() {
      return {
        hp:state.party.map(p=>p.hp),
        gold:state.gold,
        loot:state.bag.map(i=>[i.baseId,i.qty,i.freshness,!!i.isPrime,getSellPrice(i)]),
      };
    }
  `);
  return {
    run, storage, read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    continueVictory() {
      const [id,timer] = [...timers].find(([,t])=>t.delay === 750);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("actual 33F Raider defeat weights six common portions vs one aged prime instead of their two slots", (t) => {
  const game = boot();
  game.run("harvestBeforeRaid();");
  game.continueVictory();
  game.run(`
    // Hold stock one more floor without retaining any additional loot.
    decayIngredientFreshness();
    camp(33);
    const fullStock = JSON.stringify(state.bag), healthyParty = JSON.stringify(state.party);
    const initial = snapshot();
  `);
  assert.deepEqual(game.read("initial.loot"),[
    ["pearl_claw",6,1,false,25], ["glow_liver",1,1,true,166],
  ]);
  const [raids, hp, gold] = game.read(`(() => {
    const counts = {pearl:0,liver:0,lossGold:0};
    for(let i=0;i<140;i++){
      state.bag=JSON.parse(fullStock);
      state.party=JSON.parse(healthyParty);
      startRaid(1,[0.75,(i+0.5)/140]); // failure branch + equally spaced loss rolls
      if(state.bag.length===1) { counts.liver++; counts.lossGold+=166; }
      else if(state.bag[0].qty===5){ counts.pearl++; counts.lossGold+=25; }
    }
    return [counts,state.party[0].hp,state.gold];
  })()`);
  t.diagnostic("140 stratified failed raids pearl/liver and total sale value lost: " + JSON.stringify(raids));
  assert.deepEqual(raids,{pearl:120,liver:20,lossGold:6320});
  assert.equal(hp,156);
  assert.equal(gold,game.run("initial.gold")); // No gold is refunded or charged by either draw.
});

test("the safe no-curse branch uses the same weighted draw while costing no HP", () => {
  const game = boot();
  game.run(`
    camp(33);
    for(let i=0; i<6; i++) addIngredientToBag("pearl_claw");
    addIngredientToBag("glow_liver",true);
    startRaid(0,[0.5]);
  `);
  assert.deepEqual(game.read("state.bag.map(i=>[i.baseId,i.qty])"),[["pearl_claw",5],["glow_liver",1]]);
  assert.equal(game.run("state.party[0].hp"),195);
});

test("the safe option still removes one spoiled portion first even when the fresh stack dominates", () => {
  const game = boot();
  game.run(`
    camp(33);
    addIngredientToBag("glow_liver"); addIngredientToBag("glow_liver");
    convertToSpoiled(state.bag[0]);
    for(let i=0;i<6;i++) addIngredientToBag("pearl_claw");
    startRaid(0,[0.99]);
  `);
  assert.deepEqual(game.read("state.bag.map(i=>[i.baseId,i.qty,i.isSpoiled])"),[
    ["glow_liver",1,true],["pearl_claw",6,false],
  ]);
  assert.equal(game.run("state.party[0].hp"),195);
});

test("fighting the raiders still succeeds at the original probability and pays +25G plus a local item", () => {
  const game = boot();
  game.run("camp(33); startRaid(1,[0.49,0.1,0.1]);");
  assert.deepEqual(game.read("snapshot()"),{hp:[195],gold:40,loot:[["pearl_claw",1,3,false,49]]});
});

test("empty bag still follows existing HP costs for either decision without trying to pick an item", () => {
  const safe = boot(), combat = boot();
  safe.run("camp(33); startRaid(0,[]);");
  combat.run("camp(33); startRaid(1,[0.5]);"); // 50% exact boundary remains a failure.
  assert.deepEqual(safe.read("snapshot()"),{hp:[166],gold:15,loot:[]});
  assert.deepEqual(combat.read("snapshot()"),{hp:[156],gold:15,loot:[]});
});

test("balanced stacks have the old odds; boundary rolls remove exactly one candidate", () => {
  const low = boot(), high = boot();
  for (const game of [low,high]) {
    game.run('camp(33); addIngredientToBag("pearl_claw"); addIngredientToBag("glow_liver",true);');
  }
  low.run("startRaid(1,[0.6,0.4999]);");
  high.run("startRaid(1,[0.6,0.5]);");
  assert.deepEqual(low.read("state.bag.map(i=>i.baseId)"),["glow_liver"]);
  assert.deepEqual(high.read("state.bag.map(i=>i.baseId)"),["pearl_claw"]);
});

test("raw-only calls still ignore dishes and spoiled stacks, including when no raw food remains", () => {
  const game = boot();
  game.run(`
    camp(33);
    addIngredientToBag("glow_liver"); convertToSpoiled(state.bag[0]);
    addDishToBag(TAG_RECIPES.find(r=>r.pair.includes("umami")),1,"★★");
    addIngredientToBag("pearl_claw");
    const taken=removeRandomOneFromBag(true);
    const noRaw=removeRandomOneFromBag(true);
  `);
  assert.deepEqual(game.read("[taken.baseId,noRaw,state.bag.length]"),["pearl_claw",null,2]);
});

test("splitting cheap portions by freshness doesn't change the single valuable item's odds", () => {
  const game = boot();
  const result = game.read(`(() => {
    function tryLayout(split) {
      camp(33);
      state.bag=[];
      for(let i=0;i<3;i++) addIngredientToBag("pearl_claw");
      if(split) decayIngredientFreshness();
      for(let i=0;i<3;i++) addIngredientToBag("pearl_claw");
      addIngredientToBag("glow_liver",true);
      const bag=JSON.stringify(state.bag);
      const spill=[];
      for(let i=0;i<70;i++) {
        state.bag=JSON.parse(bag);
        startRaid(0,[(i+0.5)/70]);
        if (!state.bag.some((item)=>item.baseId==="glow_liver")) spill.push(i);
      }
      return spill.length;
    }
    return [tryLayout(false),tryLayout(true)];
  })()`);
  assert.deepEqual(result,[10,10]);
});
