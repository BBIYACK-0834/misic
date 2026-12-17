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
    function setSeed(seed) {
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    }
    function camp(floor) {
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function eat(owner, ingredient) {
      addIngredientToBag(ingredient);
      feedMember(owner, state.bag.find(i => i.baseId === ingredient).uid);
    }
    function prepare(floor, biome="saltflats", allies=[], meals=["salt_scallop","smoked_eel","salt_scallop"], mode="classic") {
      state.mode = mode;
      state.biomeId = biome;
      state.gold = 180;
      camp(floor - 2);
      for (const id of allies) { state.shopCandidates = [id]; buyHunter(id); }
      for (let i = 0; i < 3; ++i) { camp(floor - 2 + i); eat("bardo", meals[i]); }
      state.shopCandidates = ["arin","marco","luna"].filter(id => !allies.includes(id));
    }
    function openSwap(to) {
      switchTab("shop");
      const card = el.shopCards.children[state.shopCandidates.indexOf(to)];
      if (!card) throw new Error("Not offered");
      card.querySelector(".shop-inherit-btn").click();
    }
    function swap(to) {
      openSwap(to);
      el.inheritList.children[0].click();
      if (state.party[0].id !== to) throw new Error("Failed legal inheritance");
    }
    function health() { return state.party.map(p => [p.id,p.hp,p.maxHp]); }
    function tick(frames,stop = () => false) {
      let i = 0;
      while (state.phase === "battle" && !stop() && i < frames) {
        stepCombat(1/30);
        if (canvas.width !== 1060 || canvas.height !== 340 ||
            ![...state.party,...state.enemies].every(u => Number.isFinite(u.x) && Number.isFinite(u.y))) {
          throw new Error("Invalid actual combat geometry");
        }
        state.hitSparks.length = 0;
        state.projectiles.length = 0;
        state.floatTexts.length = 0;
        state.slashEffects.length = 0;
        ++i;
      }
      return i;
    }
    function play(floor,seed,biome,allies,meals,threshold,to) {
      prepare(floor,biome,allies,meals);
      setSeed(seed);
      beginBattle();
      let frames = tick(4500, () => {
        const p = state.party[0];
        return p.hp > 0 && p.hp / p.maxHp <= threshold;
      });
      let donor = null, heir = null, wave = null;
      if (state.phase === "battle" && state.party[0].hp > 0 && frames < 4500) {
        donor = health()[0]; wave = state.subWave;
        swap(to);
        heir = health()[0];
        frames += tick(4500 - frames);
      }
      return {phase:state.phase,frames,donor,heir,wave,health:health(),gold:state.gold,left:state.enemies.filter(e=>e.hp>0).length};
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

if(require.main === module){
  test("a placed, fed, living donor recovers half of its missing HP fraction through a legal paid shop swap", () => {
    const g=boot();
    g.run(`prepare(6,"saltflats",["kain"]); state.party[0].hp=70;
      openSwap("arin");`);
    assert.match(g.run("el.inheritTitle.textContent"),/잃은 체력 비율의 절반 회복/);
    const [,hp,maxHp]=g.read("health()[0]");
    const gold=g.run("state.gold");
    const slot=g.read("[state.party[0].gridCol,state.party[0].gridRow]");
    g.run("el.inheritList.children[0].click();");
    assert.deepEqual(g.read("health()"),[["arin",Math.floor(195*(.5+.5*hp/maxHp)),195],["kain",110,110]]);
    assert.deepEqual(g.read("[state.gold, state.party[0].atk,state.party[0].def,hasPassive(state.party[0],'leg_crit'),state.fallenCount]"),[gold-20,20,14,true,0]);
    assert.deepEqual(g.read("[state.party[0].gridCol,state.party[0].gridRow]"),slot);
  });

  test("a genuinely full donor still yields a full heir, even with the eight-course bonus", () => {
    const g=boot();
    g.run(`FULL_COURSE_SLOTS.forEach(({id})=>state.fullCourse[id]="test recipe");
      prepare(8); state.party[0].hp=state.party[0].maxHp; swap("arin");`);
    assert.deepEqual(g.read("health()"),[["arin",240,240]]);
  });

  test("living 1 HP can use a limited recovery calculated from the current HP, not the old modal snapshot", () => {
    const g=boot();
    g.run(`prepare(7); beginBattle(); const p=state.party[0];
      openSwap("arin"); p.hp=1; el.inheritList.children[0].click();`);
    assert.deepEqual(g.read("health()"),[["arin",97,195]]);
    assert.equal(g.run("state.phase"),"battle");
  });

  test("spending a different slot on a fresh recruit does not inherit injury", () => {
    const g=boot();
    g.run("prepare(7); state.party[0].hp=70; buyHunter('arin');");
    assert.deepEqual(g.read("health()"),[["bardo",70,225],["arin",180,180]]);
  });

  test("9F Caldera real emergency preserves the heir without a full HP refill", () => {
    const g=boot();
    const x=g.read(`play(9,1,"caldera",["kain","serin"],
      ["ember_husk","onsen_yolk","ember_husk"],.62,"arin")`);
    assert.deepEqual(x.donor,["bardo",147,257]);
    assert.deepEqual(x.heir,["arin",165,211]);
    assert.equal(x.phase,"transition");
    assert.deepEqual(x.health,[["arin",38,211],["kain",110,110],["serin",115,115]]);
    g.run("Math.random=()=>.99;"); g.settle();
    assert.equal(g.run("state.fallenCount"),0);
    assert.deepEqual(g.read("health()[0]"),["arin",38,211]); // No ordinary-floor refill.
  });

  test("10F real second wave still ends with the unchanged full boss recovery", () => {
    const g=boot();
    const x=g.read(`play(10,1,"saltflats",["kain","serin"],
      ["salt_scallop","smoked_eel","salt_scallop"],.62,"arin")`);
    assert.equal(x.wave,2);
    assert.deepEqual(x.donor,["bardo",139,225]);
    assert.deepEqual(x.heir,["arin",157,195]);
    assert.equal(x.phase,"transition");
    g.run("Math.random=()=>.99;"); g.settle();
    assert.equal(g.run("state.stage"),11);
    assert.deepEqual(g.read("health()"),[["arin",195,195],["kain",110,110],["serin",115,115]]);
  });

  test("a prep save reload preserves the inherited current HP without any new metadata", () => {
    const g=boot();
    g.run(`prepare(7); state.party[0].hp=60; swap("arin");`);
    const check=g.read("health()");
    assert.deepEqual(check,[["arin",123,195]]);
    const resumed=boot(g.storage);
    assert.deepEqual(resumed.read("health()"),check);
    assert.equal(resumed.run("state.stage"),7);
  });
}
