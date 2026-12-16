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
    const events = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: { add() {}, remove() {}, toggle() {} }, style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      getContext: () => ({}), querySelector: () => element(),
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
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: {},
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  run(`
    const hero = state.party[0];
    function camp(floor, biome = "saltflats") {
      state.biomeId = biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function cookAndFeed(a,b) {
      [a,b].forEach((id) => addIngredientToBag(id));
      state.potUids = [a,b].map((id) => state.bag.find((i) => i.baseId === id && !i.isSpoiled).uid);
      cookNow();
      const dish = state.bag.find((i) => i.uid === state.selectedBagUid);
      feedMember("bardo", dish.uid);
      return dish.baseDishName;
    }
    function leechBuild(floor, stacks, biome = "saltflats", extraRecipe = false) {
      for (let step = floor - stacks + (extraRecipe ? 0 : 1); step <= floor - (extraRecipe ? 1 : 0); step++) {
        camp(step, biome);
        cookAndFeed("ferment_tongue", "chitin_marrow");
      }
      if (extraRecipe) {
        camp(floor, biome);
        cookAndFeed("glow_liver", "obsidian_rib");
      }
      beginBattle();
    }
    function finishingHit(victimHp, hp = 85, leaveSecond = false) {
      const [target, second, ...rest] = state.enemies;
      Object.assign(target, {x:hero.x+20,y:hero.y,hp:victimHp,atb:0});
      Object.assign(second, {x:hero.x+100,y:hero.y,atb:0});
      const others = leaveSecond ? rest : [second,...rest];
      others.forEach((e) => { e.hp = 0; e.dropped = true; });
      Object.assign(hero, {hp,atb:100});
      stepCombat(1/30);
      return { hp: hero.hp, heal: state.battleStats.bardo.heal, nominal: state.battleStats.bardo.dmg, victimHp: target.hp, secondHp: second.hp };
    }
  `);
  return {
    run,
    read: (expr) => JSON.parse(run(`JSON.stringify(${expr})`)),
    fire(delay) {
      const [id, timer] = [...timers].find(([, t]) => t.delay === delay);
      timers.delete(id);
      timer.fn();
    },
  };
}

test("real 56F sixth leech stack cannot gain full damage healing from a 1HP finisher", () => {
  const game = boot();
  game.run("leechBuild(56,6);");
  assert.deepEqual(game.read("[getPassiveStacks(hero,'aug_ferment'), hero.atk]"), [6,66]);
  assert.deepEqual(game.read("finishingHit(1)"), { hp:87, heal:2, nominal:65, victimHp:0, secondHp:0 });
  game.run("stepCombat(1/30);");
  game.fire(750);
  assert.deepEqual(game.read("[state.stage, hero.hp]"), [57,87]);
});

test("equal nominal hits preserve healthy-target sustain and the 45% cap", () => {
  for (const [hp, heal] of [[90,29],[20,9],[1,2]]) {
    const game = boot();
    game.run("leechBuild(56,6);");
    const result = game.read(`finishingHit(${hp})`);
    assert.deepEqual([result.hp, result.heal, result.nominal, result.victimHp], [85+heal, heal, 65, Math.max(0,hp-65)]);
  }
});

test("three early-floor dishes still give 8% per stack and less finish healing without lowering nonlethal damage", () => {
  for (const [hp, heal] of [[90,8],[20,5],[1,2]]) {
    const game = boot();
    game.run("leechBuild(15,3);");
    const result = game.read(`finishingHit(${hp})`);
    assert.deepEqual([result.hp, result.heal, result.nominal, result.victimHp], [85+heal, heal, 32, Math.max(0,hp-32)]);
  }
});

test("a real secondary splash still deals damage but supplies no extra lifesteal", () => {
  const game = boot();
  game.run("leechBuild(57,6,'saltflats',true); const secondaryBefore=state.enemies[1].hp;");
  const result = game.read("finishingHit(1,85,true)");
  assert.equal(game.run("getPassiveStacks(hero,'aug_splash')"), 1);
  assert.ok(result.secondHp < game.run("secondaryBefore"));
  assert.equal(result.victimHp, 0);
  assert.deepEqual([result.hp, result.heal], [87,2]);
});

test("a normal full-health clamp and the original no-leech control are unchanged", () => {
  const game = boot();
  game.run("leechBuild(56,6);");
  assert.equal(game.read("finishingHit(90, hero.maxHp-1)").hp, game.run("hero.maxHp"));
  const noLeech = boot();
  noLeech.run("camp(56); beginBattle();");
  assert.deepEqual(noLeech.read("finishingHit(1)"), {hp:85,heal:0,nominal:23,victimHp:0,secondHp:0});
});
