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
  const shakeOffsets = [];
  const noop = () => {};
  const paint = new Proxy({
    createLinearGradient() { return { addColorStop: noop }; },
    measureText(s) { return { width: String(s).length * 8 }; },
    translate(x, y) { shakeOffsets.push([x, y]); },
  }, { get(target, key) { return target[key] ?? noop; } });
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
      getContext: () => paint, querySelectorAll: () => [],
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
    let gameplayDraws = 0;
    function setGameSeed(seed) {
      gameplayDraws = 0;
      Math.random = () => {
        gameplayDraws++;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    }
    function camp(floor) {
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function eat(ingredient) {
      addIngredientToBag(ingredient);
      feedMember("bardo",state.bag.find(i=>i.baseId===ingredient).uid);
    }
    function prepare(floor,biome,party) {
      state.biomeId = biome;
      state.gold = 150;
      camp(floor - 2);
      for(const id of party) { state.shopCandidates = [id]; buyHunter(id); }
      ["salt_scallop","smoked_eel","salt_scallop"].forEach((ing,turn)=>{
        camp(floor - 2 + turn); eat(ing);
      });
    }
    function play(seed,paints) {
      const draw = drawCanvas;
      if (paints === 0) drawCanvas = () => {};
      setGameSeed(seed);
      beginBattle();
      let frame = 1;
      let shakeFrames = 0;
      // The simulation always advances through the real loop with the same timestamps.
      for(;frame < 4500 && state.phase === "battle"; frame++){
        loop(frame * 1000 / 30);
        if (![...state.party, ...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y))) {
          throw new Error("Non-finite live coordinates");
        }
        if (state.shake > 0) {
          shakeFrames++;
          for(let extra=1; extra<paints; extra++) draw();
        }
      }
      drawCanvas = draw;
      return [frame,shakeFrames];
    }
    function snapshot() {
      return {
        status:state.phase,floor:state.stage,wave:state.subWave,
        party:state.party.map(p=>[p.id,p.hp,p.maxHp]),
        enemies:state.enemies.map(e=>[e.id,e.hp,e.maxHp]),
        table:state.battleStats,
        ground:state.groundDrops.map(d=>[d.ingId,d.isPrime,d.collected]),
        bag:state.bag.map(i=>[i.baseId,i.qty,i.freshness,!!i.isPrime]),
        offers:state.shopCandidates.slice(), gold:state.gold,
        biome:state.biomeId, deaths:state.fallenCount, gameplayDraws,
      };
    }
  `);
  return {
    run, shakeOffsets,
    read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")),
    settle() {
      const settlement = [...timers].reverse().find(([, item]) => item.delay === 750);
      if (!settlement) throw new Error("No real victory settlement to execute");
      timers.delete(settlement[0]);
      settlement[1].fn();
    },
  };
}
module.exports={boot};

if(require.main === module){
  test("real camera shake varies within the original pixel envelope and makes no gameplay draws",()=>{
    const g=boot();
    g.run("setGameSeed(12); state.shake=8; drawCanvas(); drawCanvas(); drawCanvas();");
    assert.equal(g.run("gameplayDraws"),0);
    assert.equal(g.shakeOffsets.length,3);
    assert.equal(new Set(g.shakeOffsets.map(pair=>JSON.stringify(pair))).size,3);
    for(const point of g.shakeOffsets) for(const axis of point) assert.ok(axis>=-4&&axis<4);
    g.run("state.shake=0; drawCanvas();");
    assert.equal(g.shakeOffsets.length,3);
  });

  test("actual two-wave boss stays identical with headless, normal, and three-paint frames",()=>{
    const rows=[0,1,3].map(paints => {
      const g=boot();
      g.run('prepare(10,"saltflats",["kain","serin"]);');
      assert.deepEqual(g.read("[canvas.width,canvas.height]"),[1060,340]);
      const timing=g.read(`play(19,${paints})`);
      assert.equal(g.run("state.phase"),"transition");
      assert.equal(g.run("state.subWave"),2);
      assert.ok(timing[1]>0);
      assert.equal(g.shakeOffsets.length,paints*timing[1]);
      const battle=g.read("snapshot()");
      g.settle();
      return {battle,prep:g.read("snapshot()"),timing};
    });
    assert.deepEqual(rows[0],rows[1]);
    assert.deepEqual(rows[1],rows[2]);
    assert.equal(rows[0].prep.floor,11);
  });

  test("real re-painting during ordinary combat also preserves actual attack results and drops",()=>{
    const rows=[1,3].map(paints=>{
      const g=boot();
      g.run('prepare(7,"saltflats",["kain"]);');
      const timing=g.read(`play(5,${paints})`);
      assert.ok(timing[1]>0);
      assert.equal(g.run("state.phase"),"transition");
      return {state:g.read("snapshot()"),timing};
    });
    assert.deepEqual(rows[0],rows[1]);
  });
}
