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
      state.biomeId="saltflats";
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function holdSpoiledFood() {
      addIngredientToBag("salt_scallop");
      for(let i=0;i<3;i++) decayIngredientFreshness();
      renderDeck();
      return state.bag[0];
    }
    function victoryPause(floor) {
      camp(floor);
      holdSpoiledFood();
      state.party[0].hp=100;
      beginBattle();
      if(floor%10===0) {
        state.enemies.forEach(e=>e.hp=0);
        stepCombat(1/30); // real reinforcement transition, using authored wave-two enemies.
        if(state.subWave!==2) throw new Error("No reinforcement in boss fixture");
      }
      const final=state.enemies[0];
      state.enemies.slice(1).forEach(e=>e.hp=0);
      Object.assign(final,{hp:1,x:state.party[0].x+30,y:state.party[0].y,atb:0});
      state.party[0].atb=100;
      Math.random=()=>0.4;
      stepCombat(1/30); // actual direct attack kills the final 1 HP enemy.
      stepCombat(1/30); // actual victory schedules its ordinary 750ms settlement.
      if(state.phase!=="transition") throw new Error("No victory pause in fixture");
      if(![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
        throw new Error("Non-finite canvas fixture");
      }
    }
    function feedSpoiledClick(random) {
      const i=state.bag.findIndex(food=>food.isSpoiled);
      if(i<0) return false;
      if(state.selectedBagUid!==state.bag[i].uid) el.quickFeedList.children[i].click();
      Math.random=()=>random;
      el.partyGrid.children[0].click();
      Math.random=()=>0.9;
      return true;
    }
    function belly() {
      const p=state.party[0];
      return [state.stage,state.phase,p.hp,p.maxHp,p.upsetStomach,p.fullness,p.eaten,hasPassive(p,"antibody"),
              state.bag.filter(i=>i.isSpoiled).reduce((sum,i)=>sum+i.qty,0)];
    }
    function chargeOnce() {
      const p=state.party[0];
      beginBattle();
      p.atb=0;
      Object.assign(state.enemies[0],{x:p.x+30,y:p.y,atb:0});
      stepCombat(1/30);
      return p.atb;
    }
  `);
  return {
    run, storage,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    fireVictory() {
      const entry=[...timers].find(([,t])=>t.delay===750);
      assert.ok(entry,"expected a genuine victory timer");
      const [id,timer]=entry;
      timers.delete(id);
      timer.fn();
    },
  };
}

test("10F victory can't erase the downside of a spoiled gamble; the next camp still has that option", (t) => {
  const game=boot();
  game.run("victoryPause(10);");
  assert.deepEqual(game.read("belly()"),[10,"transition",100,195,false,0,0,false,1]);
  const saved=game.storage.get("gourmet_rogue_run_v6");
  game.run("feedSpoiledClick(0.9);");
  const during=game.read("belly()");
  const duringSave=game.storage.get("gourmet_rogue_run_v6");
  game.fireVictory();
  const settled=game.read("belly()");
  game.run("feedSpoiledClick(0.9);");
  const after=game.read("belly()");
  const gauge=game.run("chargeOnce()");
  t.diagnostic("boss pause click, settlement, next prep gamble, first ATB charge: " + JSON.stringify([during,settled,after,gauge]));
  assert.deepEqual(during,[10,"transition",100,195,false,0,0,false,1]);
  assert.equal(duringSave,saved);
  assert.deepEqual(settled,[11,"prep",195,195,false,0,0,false,1]);
  assert.deepEqual(after,[11,"prep",156,195,true,1,1,false,0]);
  assert.ok(Math.abs(gauge-1.4112)<1e-10);
});

test("ordinary victory no longer makes the speed part of the spoiled penalty vanish", () => {
  const game=boot();
  game.run("victoryPause(4); feedSpoiledClick(0.9);");
  assert.deepEqual(game.read("belly()"),[4,"transition",100,195,false,0,0,false,1]);
  game.fireVictory();
  assert.deepEqual(game.read("belly()"),[5,"prep",100,195,false,0,0,false,1]);
  game.run("feedSpoiledClick(0.9);");
  assert.deepEqual(game.read("belly()"),[5,"prep",61,195,true,1,1,false,0]);
  assert.ok(Math.abs(game.run("chargeOnce()")-1.4112)<1e-10);
});

test("the normal 40% antibody awakening and its stats still work in preparation", () => {
  const game=boot();
  game.run("victoryPause(10); feedSpoiledClick(0.39);");
  assert.equal(game.run("hasPassive(state.party[0],'antibody')"),false);
  game.fireVictory();
  game.run("feedSpoiledClick(0.39);");
  assert.deepEqual(game.read("belly()"),[11,"prep",195,223,false,1,1,true,0]);
  assert.equal(game.run("state.party[0].def"),10);
});

test("the exact 40% boundary still takes the ordinary failed branch in camp", () => {
  const game=boot();
  game.run("camp(4); holdSpoiledFood(); feedSpoiledClick(0.4);");
  assert.deepEqual(game.read("belly()"),[4,"prep",156,195,true,1,1,false,0]);
});

test("fresh food still uses the normal feed path in the short victory pause", () => {
  const game=boot();
  game.run(`
    victoryPause(4);
    addIngredientToBag("salt_scallop");
    const raw=state.bag.find(i=>!i.isSpoiled);
    feedMember("bardo",raw.uid);
  `);
  assert.deepEqual(game.read("belly()"),[4,"transition",100,213,false,1,1,false,1]);
});

test("players can still accept both consequences of a cursed meal during active combat", () => {
  const game=boot();
  game.run("camp(4); holdSpoiledFood(); beginBattle(); feedSpoiledClick(0.9);");
  assert.deepEqual(game.read("belly()"),[4,"battle",156,195,true,1,1,false,0]);
});

test("a stale direct transition click consumes neither ration nor fullness and offers a reason", () => {
  const game=boot();
  game.run(`
    victoryPause(4);
    const item=state.bag.find(i=>i.isSpoiled);
    const old=JSON.stringify(belly());
    feedMember("bardo",item.uid);
  `);
  assert.equal(game.run("JSON.stringify(belly())===old"),true);
  assert.match(game.run("el.logTicker.textContent"),/승리 정산/);
});
