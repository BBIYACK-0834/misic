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
  const settle = () => {
    const timer = [...timers].find(([, t]) => t.delay === 750);
    if (!timer) throw Error("No victory timer");
    timers.delete(timer[0]);
    timer[1].fn();
  };
  Object.assign(ctx, { testSettle: settle });
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function roster() { return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,hasPassive(p,"antibody")]); }
    function fight(seed, speed=1) {
      setSeed(seed); state.speed=speed;
      beginBattle();
      let steps=0;
      const allGeometry = () => [...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y));
      while (state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if (!allGeometry()) throw Error("bad geometry");
        state.floatTexts.length=0;
        state.projectiles.length=0;
        state.slashEffects.length=0;
        state.hitSparks.length=0;
      }
      return [state.phase,steps,roster()];
    }
    function settleCaldera() {Math.random=()=>.9;testSettle();}
    function choose(id) {
      const slot=state.shopCandidates.indexOf(id);
      if(slot===-1||state.gold<getNextRecruitCost()) return false;
      switchTab("shop");
      el.shopCards.children[slot].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function prepare(seed, ally=null) {
      Math.random=()=>1.1/Object.keys(BIOMES).length;
      startNewRun();
      if (state.biomeId!=="caldera") throw Error("expected Caldera");
      if (fight(seed)[0]!=="transition") return {skip:"F1 wipe"};
      settleCaldera();
      if (!state.bag.some(x=>x.baseId==="onsen_yolk"&&!x.isPrime&&x.freshness===1)) return {skip:"no normal 1F yolk"};
      if (ally) {
        for (const it of [...state.bag].filter(x=>x.baseId!=="onsen_yolk")) {
          if (state.gold<25) sellItem(it.uid);
        }
        if(state.gold>=25) choose(ally);
      }
      if (fight(seed+1)[0]!=="transition") return {skip:"F2 wipe"};
      settleCaldera();
      if (ally && !state.party.some(p=>p.id===ally)) {
        for (const it of [...state.bag].filter(x=>!x.isSpoiled)) {
          if (state.gold<25) sellItem(it.uid);
        }
        choose(ally);
      }
      const spoiled = state.bag.find(x=>x.baseId==="onsen_yolk"&&x.isSpoiled);
      if (!spoiled) throw Error("held yolk did not spoil at 3F");
      Math.random=()=>.2;
      feedMember("bardo",spoiled.uid);
      if (!hasPassive(state.party.find(p=>p.id==="bardo"),"antibody")) throw Error("legal feed didn't awaken");
      if (fight(seed+2)[0]!=="transition") return {skip:"F3 wipe"};
      const eventRolls=[.1,.6]; // trigger the normal 4F event check and then select Tomb
      Math.random=()=>eventRolls.length ? eventRolls.shift() : .9;
      testSettle();
      if (state.phase!=="event") throw Error("Tomb must open on natural 4F transition");
      if (ally && !state.party.some(p=>p.id===ally)) return {skip:"ally unavailable at 4F"};
      return {ready:roster(),g:state.gold};
    }
    function chooseTomb(choice,rng) {
      if (state.phase!=="event") {
        Math.random=()=>.6;
        openSurvivalEvent(state.stage);
      }
      if (!el.eventTitle.textContent.includes("지하 식량고")) throw Error("not a Tomb event");
      Math.random=()=>rng;
      el.eventChoices.children[choice].click();
      const text=el.eventOutcomeText.textContent;
      Math.random=()=>.9;
      el.btnEventContinue.click();
      return [roster(),state.gold,state.bag.map(x=>[x.baseId,x.qty,x.isPrime]),text];
    }
    function afterChoice(seed,choice=0,ally=null,postRng=.9) {
      const before=prepare(seed,ally);
      if(before.skip) return before;
      const event=chooseTomb(choice,postRng);
      const fightResult=fight(seed+3);
      return {before,event,fightResult};
    }
  `);
  return { run, read: (expr) => JSON.parse(run("JSON.stringify(" + expr + ")")), storage };
}

module.exports={boot};

if (require.main === module) {
  test("real 1–4F run: awakened Bardo survives Tomb gas, but unprotected Kain still pays 25%", () => {
    const game = boot();
    const replay = game.read('afterChoice(7,0,"kain")');
    assert.deepEqual(replay.before.ready.map(p=>p.slice(0,3)), [["bardo",63,223],["kain",110,110]]);
    assert.deepEqual(replay.event[0].map(p=>p.slice(0,2)), [["bardo",63],["kain",82]]);
    assert.equal(replay.event[1], replay.before.g);
    assert.match(replay.event[3], /독항체 1명 면역 · 나머지 HP -25%/);
    assert.equal(replay.fightResult[0], "transition");
    assert.deepEqual(replay.fightResult[2].map(p=>p.slice(0,2)), [["bardo",2],["kain",82]]);
  });

  test("safe actual choice still pays 15G and costs no HP", () => {
    const replay = boot().read('afterChoice(7,1,"kain")');
    assert.deepEqual(replay.event[0], replay.before.ready);
    assert.equal(replay.event[1], replay.before.g + 15);
    assert.deepEqual(replay.fightResult[2].map(p=>p.slice(0,2)), [["bardo",2],["kain",110]]);
  });

  test("success still grants two same-table portions and 30G below the exact 60% boundary", () => {
    const game = boot();
    game.run("state.stage=4; state.biomeId='caldera'; state.bag=[];");
    const before = game.read("[state.gold,roster()]");
    const outcome = game.read("chooseTomb(0,.59999)");
    assert.deepEqual(outcome[0], before[1]);
    assert.equal(outcome[1], before[0]+30);
    assert.deepEqual(outcome[2].map(([id,qty])=>[id,qty]), [["ember_husk",1],["meteor_cartilage",1]]);
    assert.match(outcome[3],/도굴 대성공/);
  });

  test("exact 60% roll is a failure, and an unprotected full-health party keeps the stock damage", () => {
    const game = boot();
    game.run("state.stage=4; state.biomeId='caldera'; state.bag=[]; state.party.push(instantiateHunter('kain',0,1));");
    const before = game.read("[state.gold,roster()]");
    const outcome = game.read("chooseTomb(0,.6)");
    assert.deepEqual(outcome[0].map(p=>p.slice(0,3)), [["bardo",146,195],["kain",82,110]]);
    assert.equal(outcome[1], before[0]);
    assert.equal(outcome[2].length,0);
    assert.equal(outcome[3],"☠️ 독가스 함정 발동! 파티 HP -25%!");
  });

  test("party-wide immunity removes only HP cost, not the economic failure", () => {
    const game = boot();
    const before = game.read('prepare(7,"kain")');
    game.run("state.party[1].passives.push({id:'antibody',label:'독항체'});");
    const bag = game.read("state.bag.map(x=>[x.baseId,x.qty,x.isPrime])");
    const outcome = game.read("chooseTomb(0,.9)");
    assert.deepEqual(outcome[0].map(p=>p.slice(0,2)), [["bardo",63],["kain",110]]);
    assert.equal(outcome[1],before.g);
    assert.deepEqual(outcome[2],bag);
    assert.match(outcome[3],/독항체 2명 면역!/);
    assert.doesNotMatch(outcome[3],/나머지/);
  });

  test("an immune hunter at 1 HP is not healed by the gas failure", () => {
    const game = boot();
    game.run('prepare(7,"kain"); state.party[0].hp=1;');
    const outcome = game.read("chooseTomb(0,.9)");
    assert.deepEqual(outcome[0].map(p=>p.slice(0,2)), [["bardo",1],["kain",82]]);
  });

  test("the awakened hunter is not protected from non-poison waterfall damage", () => {
    const game = boot();
    game.run('prepare(7,"kain");');
    assert.equal(game.run("state.party[0].hp"),63);
    const msg = game.run("SURVIVAL_EVENTS.find(e=>e.id==='waterfall_encounter').choices[0].run()");
    assert.equal(game.run("state.party[0].hp"),52);
    assert.match(msg,/급류 돌파 성공/);
  });
}
