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
    function camp(floor, biome="caldera") {
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function eat(ingredient) {
      const owner=state.party[0];
      addIngredientToBag(ingredient);
      feedMember(owner.id,state.bag.find(i=>i.baseId===ingredient).uid);
    }
    function transfer(to) {
      state.shopCandidates=[to]; switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[0].click();
      if(state.party[0].id!==to) throw new Error("Paid inheritance failed");
    }
    function prepareStorm(floor=7, ally=false) {
      Math.random=()=>0.9;
      state.gold=ally?65:40;
      camp(floor-4); eat("onsen_yolk"); eat("ember_husk");
      camp(floor-3); eat("onsen_yolk"); transfer("marco");
      camp(floor-2); eat("onsen_yolk"); eat("ember_husk");
      camp(floor-1); eat("onsen_yolk"); transfer("kain");
      camp(floor);
      if(ally) { state.shopCandidates=["bardo"]; buyHunter("bardo"); }
      return state.party[0];
    }
    function controlledAction(p, critDraw, charge=100) {
      beginBattle();
      const target=state.enemies[0];
      Object.assign(target,{x:p.x+40,y:p.y,atb:0});
      state.enemies.slice(1).forEach(e=>Object.assign(e,{x:980,y:283,atb:0}));
      const before=target.hp;
      p.atb=charge;
      // Zero jitter then a controlled critical roll; all effects on the actual engine.
      const draws=[0.5,critDraw];
      Math.random=()=>draws.length?draws.shift():0.9;
      stepCombat(1/30);
      if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) {
        throw new Error("Non-finite actual combat position");
      }
      return [before-target.hp,p.atb,state.floatTexts.some(t=>t.text.startsWith("⚡-"))];
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

test("the two legal paid handoffs still unlock Storm without discarding the parent legacies", () => {
  const game=boot();
  game.run("const kain=prepareStorm();");
  assert.deepEqual(game.read("[state.stage,state.gold,kain.id,kain.eaten,kain.passives.map(p=>p.id)]"),
    [7,0,"kain",0,["leg_crit","leg_swift","res_storm"]]);
  assert.deepEqual(game.read("[...state.discoveredResonances]"),["res_storm"]);
});

test("a roll between stacked and upgraded critical chance no longer hits as a critical", (t) => {
  const game=boot();
  game.run("const kain=prepareStorm(); const critMiddle=controlledAction(kain,0.4);");
  const result=game.read("[kain.atk,kain.crit,critMiddle]");
  t.diagnostic("7F paid Kain ATK/base crit and draw 0.4 actual hit: " + JSON.stringify(result));
  assert.deepEqual(result,[36,0.095,[36,0,false]]);
});

test("a true critical still uses the authored ×2.4 Storm multiplier", () => {
  const game=boot();
  game.run("const kain=prepareStorm(); const crit=controlledAction(kain,0.2);");
  assert.deepEqual(game.read("crit"),[86,0,true]);
});

test("the first finite charge step uses the new 1.35 factor without a second Swift multiplier", (t) => {
  const game=boot();
  game.run("const kain=prepareStorm(); const charge=controlledAction(kain,0.4,0)[1];");
  t.diagnostic("7F paid Kain SPD/one 30fps atb charge: " + JSON.stringify(game.read("[kain.spd,charge]")));
  assert.ok(Math.abs(game.run("charge / (56/30*kain.spd)")-1.35)<1e-10);
});

test("a lone Swift legacy keeps ×1.25 and lone Critical still has +18 points and ×1.8", () => {
  const game=boot();
  game.run(`
    const hunter=prepareStorm();
    hunter.passives=hunter.passives.filter(p=>p.id==="leg_swift");
    const charge=controlledAction(hunter,0.4,0)[1];
    hunter.passives=[{...HUNTER_POOL.bardo.legacy}];
    const yes=controlledAction(hunter,0.25);
    const no=controlledAction(hunter,0.4);
  `);
  assert.ok(Math.abs(game.run("charge / (56/30*hunter.spd)")-1.25)<1e-10);
  assert.deepEqual(game.read("[yes[0],no[0]]"),[65,36]);
});

test("the existing global 90% crit cap still applies on top of a Storm build", () => {
  const hit=(draw)=>{
    const game=boot();
    game.run("const kain=prepareStorm(); kain.crit=0.85; const result=controlledAction(kain,"+draw+");");
    return game.read("result");
  };
  assert.deepEqual(hit(0.899),[86,0,true]);
  assert.deepEqual(hit(0.9),[36,0,false]);
});

test("ordinary speed and separate biome bonuses are preserved", () => {
  const game=boot();
  game.run(`
    const kain=prepareStorm();
    camp(7,"thundersteppe");
    const enhanced=controlledAction(kain,0.4,0)[1];
    kain.passives=[];
    const plain=controlledAction(kain,0.4,0)[1];
  `);
  assert.ok(Math.abs(game.run("enhanced / (56/30*kain.spd)")-1.35*1.18)<1e-10);
  assert.ok(Math.abs(game.run("plain / (56/30*kain.spd)")-1.18)<1e-10);
});
