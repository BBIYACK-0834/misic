const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map();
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
    setTimeout() {}, clearTimeout() {},
    requestAnimationFrame() {}, window: { confirm: () => true },
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function gain(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const loot=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!loot)throw Error("no usable loot "+id);
      return loot;
    }
    function serve(id,food,prime=false){
      const x=gain(food,prime);
      feedMember(id,x.uid);
    }

    function offer(id,action){
      state.shopCandidates=[id];switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-"+action+"-btn").click();
      if(action==="inherit")el.inheritList.children[0].click();
      if(!state.party.some(p=>p.id===id))throw Error("no real shop transition "+id);
    }
    function stormLineage(zone) {
      state.gold=100;
      camp(14,zone);
      serve("bardo","onsen_yolk");
      serve("bardo","onsen_yolk");
      camp(15,zone);serve("bardo","onsen_yolk");
      offer("marco","inherit");
      serve("marco","onsen_yolk");
      camp(16,zone);
      serve("marco","onsen_yolk");
      serve("marco","onsen_yolk");
      offer("serin","inherit");
      offer("luna","buy");
      camp(17,zone);
    }
    function soda(id){
      const a=gain("smoked_eel"),b=gain("glow_liver");
      addToPot(a.uid);addToPot(b.uid);cookNow();
      const dish=state.bag.find(d=>d.augment?.id==="aug_haste"&&!d.isSpoiled);
      if(!dish)throw Error("expected actual cooked soda");
      feedMember(id,dish.uid);
    }
    function oneStep(actor, opts={}) {
      const member=state.party.find(p=>p.id===actor);
      el.btnStartBattle.click();
      state.speed=opts.speed||1;
      member.x=opts.moving?200:420;member.y=240;
      member.hitCount=opts.hits||0;
      state.enemies=state.enemies.slice(0,1);
      state.enemies[0].x=opts.moving?850:opts.melee?475:640;state.enemies[0].y=240;state.enemies[0].atb=0;
      member.atb=0;
      renderPartyTab();
      const card=el.partyGrid.children[state.party.indexOf(member)].innerHTML;
      const quote=Number(card.match(/행동 충전 ([0-9.]+)%\\/초/)?.[1]);
      const dt=1/60;
      stepCombat(dt);
      return {quote,measured:member.atb/(dt*state.speed),raw:member.spd,walking:member.isWalking,
        hitCount:member.hitCount,ups:member.upsetStomach,card,enemy:state.enemies[0].atb};
    }
    function spoiledBardo(zone) {
      camp(7,zone);
      const food=gain("onsen_yolk");convertToSpoiled(food);
      Math.random=()=>0.9;feedMember("bardo",food.uid);
    }
  `);
  return { run, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

function equalCharge(result,expected) {
  assert.equal(result.quote,Math.round(expected*10)/10);
  assert.ok(Math.abs(result.measured-expected)<1e-10);
}
test("legal Storm chain can outrun a higher-SPD ally; Cloudsea actual stationary charge matches", () => {
  const g=boot(); g.run('stormLineage("cloudsea")');
  const built=g.result("state.party.map(p=>[p.id,p.spd,p.passives.map(x=>x.id)])");
  assert.deepEqual(built,[["serin",1.08,["leg_crit","leg_swift","res_storm"]],["luna",1.36,[]]]);
  const serin=g.result('oneStep("serin")');
  const other=boot();other.run('stormLineage("cloudsea")');
  const luna=other.result('oneStep("luna",{melee:true})');
  equalCharge(serin,56*1.08*1.25*1.35*1.15);
  equalCharge(luna,56*1.36);
  assert.ok(serin.quote>luna.quote&&serin.raw<luna.raw);
});
test("Cloudsea position does not promise faster walking; 3x real time normalizes to game time", () => {
  const g=boot();g.run('stormLineage("cloudsea")');
  const walking=g.result('oneStep("serin",{moving:true,speed:3})');
  assert.equal(walking.walking,true);assert.ok(Math.abs(walking.measured-28)<1e-10);
  assert.equal(walking.quote,117.4);
  const h=boot();h.run('stormLineage("cloudsea")');
  equalCharge(h.result('oneStep("serin",{speed:3})'),56*1.08*1.25*1.35*1.15);
  assert.match(walking.card,/이동 중 충전/);
});
test("native positive and negative regional multipliers are shared with actual frame charge", () => {
  for(const [zone,mult] of [["thundersteppe",1.18],["obsidianpeak",.88],["saltflats",1]]){
    const g=boot();g.run("camp(15,"+JSON.stringify(zone)+")");
    const r=g.result('oneStep("bardo",{melee:true})');
    equalCharge(r,56*1.05*mult);
  }
});
test("actual spoiled-food input lowers party gauge charge, not the existing SPD display", () => {
  const g=boot();g.run('spoiledBardo("thundersteppe")');
  const r=g.result('oneStep("bardo",{melee:true})');
  assert.equal(r.ups,true);assert.equal(r.raw,1.05);
  equalCharge(r,56*1.05*1.18*.72);
  assert.match(r.card,/SPD 1\.05/);
});
test("cooked haste uses existing hit-count steps, capped at five observed hits without changing SPD", () => {
  const rates=[];
  for(const hits of [0,3,5,8]){
    const g=boot();g.run('camp(19,"cloudsea");state.gold=30;offer("kain","buy");soda("kain")');
    const r=g.result('oneStep("kain",{hits:'+hits+'})');
    equalCharge(r,56*r.raw*(1+Math.min(5,hits)*.03)*1.15);
    assert.equal(r.hitCount,hits);
    rates.push([r.raw,r.quote]);
  }
  assert.equal(new Set(rates.map(x=>x[0])).size,1);
  assert.ok(rates[0][1]<rates[1][1]&&rates[1][1]<rates[2][1]);
  assert.deepEqual(rates[2],rates[3]);
});
test("fallen cards have no action quote; rendering draws no RNG or mutates any combat progress", () => {
  const g=boot();g.run('camp(4,"obsidianpeak")');
  const r=g.result(`(()=>{
    let rng=0;Math.random=()=>{rng++;return .999;};
    const before=JSON.stringify(state);
    renderPartyTab();const alive=el.partyGrid.children[0].innerHTML;
    const unchanged=before===JSON.stringify(state);
    state.party[0].hp=0;
    renderPartyTab();
    return {alive,fallen:el.partyGrid.children[0].innerHTML,rng,unchanged};
  })()`);
  assert.equal(r.rng,0);assert.equal(r.unchanged,true);
  assert.match(r.alive,/행동 충전 51\.7%\/초/);
  assert.doesNotMatch(r.fallen,/행동 충전/);
});
