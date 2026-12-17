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
    function camp(floor, biome = "abyssreef") {
      state.biomeId=biome;
      state.biomeTransitionDone.add(floor);
      state.visitedEvents.add(floor);
      enterPrepStage(floor);
    }
    function cookAndFeed(hunter, a, b, primeA=false) {
      addIngredientToBag(a,primeA);
      addIngredientToBag(b);
      addToPot(state.bag.find((i)=>i.baseId===a).uid);
      addToPot(state.bag.find((i)=>i.baseId===b).uid);
      cookNow();
      const dish=state.bag.find(i=>i.isDish);
      const name=dish.baseDishName;
      feedMember(hunter,dish.uid);
      return name;
    }
    function beforeAttack(p) {
      Object.assign(state.enemies[0],{x:p.x+35,y:p.y,atb:0});
      state.enemies.slice(1).forEach((e)=>Object.assign(e,{x:970,y:280,atb:0}));
      p.atb=100;
      Math.random=()=>0.5;
    }
    function oneAttack(p) {
      beforeAttack(p);
      stepCombat(1/30);
      if (![...state.party,...state.enemies].every(u=>Number.isFinite(u.x) && Number.isFinite(u.y))) throw new Error("Non-finite movement");
    }
    function numbers(id) {
      return [state.battleStats[id].dmg,state.battleStats[id].heal];
    }
  `);
  return {run, read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}

test("two real Feast broths do not make a full-HP tank appear to heal more than his first attack", (t) => {
  const game=boot();
  game.run(`
    camp(4); const b1=cookAndFeed("bardo","glow_liver","pearl_claw",true);
    camp(5); const b2=cookAndFeed("bardo","glow_liver","pearl_claw",true);
    camp(6); const bardo=state.party[0];
    beginBattle();
    const onStart=numbers("bardo");
    oneAttack(bardo);
  `);
  const actual = game.read("[b1,b2,bardo.hp,bardo.maxHp,onStart,numbers('bardo')]");
  t.diagnostic("6F broth names/HP/start meter/first action meter: " + JSON.stringify(actual));
  assert.deepEqual(actual,["백년 숙성 사골곰탕","백년 숙성 사골곰탕",295,295,[0,0],[27,0]]);
  assert.match(game.run("el.dpsRows.innerHTML"),/⚔️27/);
  assert.doesNotMatch(game.run("el.dpsRows.innerHTML"),/💚35/);
});

test("a fed 51F Serin receives credit only for the ally's 75 missing HP", (t) => {
  const game=boot();
  game.run(`
    camp(51,"sulfurbadlands");
    const bardo=state.party[0], serin=instantiateHunter("serin",0,1);
    state.party.push(serin);
    addIngredientToBag("spice_tongue"); addIngredientToBag("spice_tongue");
    for(let i=0;i<2;i++) feedMember("serin",state.bag[0].uid);
    bardo.hp=120;
    beginBattle();
    oneAttack(serin);
  `);
  const actual = game.read("[serin.atk,bardo.hp,numbers('serin'),numbers('bardo')]");
  t.diagnostic("51F Serin ATK/recipient HP/source meter/recipient meter: " + JSON.stringify(actual));
  assert.deepEqual(actual,[73,195,[0,75],[0,0]]);
});

test("the existing aura is still applied and credited to the receiver, but capped and unused healing is excluded", () => {
  const game=boot();
  game.run(`
    camp(6,"sapforest");
    const donor=instantiateHunter("kain",0,1);
    donor.passives.push({...HUNTER_POOL.serin.legacy});
    state.party.push(donor); state.party[0].hp=192;
    beginBattle();
  `);
  assert.deepEqual(game.read("[state.party[0].hp,numbers('bardo'),numbers('kain')]"),[195,[0,3],[0,0]]);
});

test("two start buffs on one nearly-full hunter share the actual remaining three HP", () => {
  const game=boot();
  game.run(`
    camp(5);
    cookAndFeed("bardo","glow_liver","pearl_claw",true);
    const bardo=state.party[0];
    bardo.hp=bardo.maxHp-3;
    bardo.passives.push({...HUNTER_POOL.serin.legacy});
    beginBattle();
  `);
  assert.deepEqual(game.read("[state.party[0].hp,numbers('bardo')]"),[245,[0,3]]);
});

test("a genuine cooked shock still hits its targets while only topping up two HP", () => {
  const game=boot();
  game.run(`
    camp(6,"crevasse");
    const dish=cookAndFeed("bardo","aged_loin","frost_nerve");
    const bardo=state.party[0];
    beginBattle(); bardo.hp=bardo.maxHp-2; bardo.hitCount=3;
    const hp=state.enemies.map(e=>e.hp);
    oneAttack(bardo);
    const changes=state.enemies.map((e,i)=>hp[i]-e.hp);
  `);
  const [dish, hp, max, changes, stats] = game.read("[dish,bardo.hp,bardo.maxHp,changes,numbers('bardo')]");
  assert.equal(dish,"빙결 신경 육회");
  assert.equal(hp,max);
  assert.ok(changes[0]>changes[1]);
  assert.equal(changes[1],8);
  assert.deepEqual(stats,[changes.reduce((a,b)=>a+b,0),2]);
});

test("regeneration and fermented lifesteal don't both claim the same missing HP", () => {
  const game=boot();
  game.run(`
    camp(6,"sporemire");
    const dish=cookAndFeed("bardo","chitin_marrow","ferment_tongue");
    const bardo=state.party[0];
    bardo.passives.push({...HUNTER_POOL.mina.legacy});
    beginBattle(); bardo.hp=bardo.maxHp-2;
    oneAttack(bardo);
  `);
  const [dish, hp, max, stats] = game.read("[dish,bardo.hp,bardo.maxHp,numbers('bardo')]");
  assert.equal(dish,"삭힌 발효 찜");
  assert.equal(hp,max);
  assert.ok(stats[0]>0);
  assert.equal(stats[1],2);
});

test("an uncapped real heal keeps its previous credit", () => {
  const game=boot();
  game.run(`
    camp(5);
    const serin=instantiateHunter("serin",0,1);
    state.party.push(serin);
    const bardo=state.party[0];
    beginBattle();
    bardo.hp=100;
    oneAttack(serin);
  `);
  assert.deepEqual(game.read("[bardo.hp,numbers('serin')]"),[129,[0,29]]);
});
