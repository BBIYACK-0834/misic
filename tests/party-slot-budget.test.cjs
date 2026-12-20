const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
  run(String.raw`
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
    function readParty(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.gridCol,p.gridRow,p.eaten,p.fullness,p.passives.map(x=>[x.id,x.stacks||1])]);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function snapshot(){
      return {floor:state.stage,biome:state.biomeId,phase:state.phase,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        currentBag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled,getSellPrice(p)])};
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=12;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
    }
    function fights(seed,settle=true) {
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0;
      let bonus=null;
      const old=onBattleVictory;
      onBattleVictory=()=>{
        const count=state.groundDrops.length;
        old();
        if(state.groundDrops.length>count){
          const d=state.groundDrops[count];
          bonus=[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY];
        }
      };
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      onBattleVictory=old;
      const enemyDrops=state.groundDrops.slice(0,state.groundDrops.length-(bonus?1:0)).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.hitCount]), lootCount=state.dropsThisStage;
      const g=state.gold,step=state.subWave;
      if(phase==="transition"&&settle){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random()};
    }

    function rankOffer(policy) {
      const picks={
        offer: [],
        serin: ["serin","mina","bram","arin","kain","luna","marco","bardo"],
        ranged: ["kain","marco","serin","bram","arin","luna","mina","bardo"],
        melee: ["bram","arin","mina","luna","kain","marco","serin","bardo"]
      }[policy];
      if (!picks.length) return state.shopCandidates[0];
      return picks.find(id=>state.shopCandidates.includes(id));
    }

  `);
  run(String.raw`
function cardLabels(){
  renderPartyTab();
  return el.partyGrid.children.map((el,i)=>({
    i,affordable:el.className.includes(" affordable"),label:el.innerHTML,
  })).filter(x=>x.label.includes("🔒 슬롯"));
}
function expectedPartyBudget(){
  return RECRUIT_COSTS.slice(state.party.length);
}
function tags(){
  const costs=expectedPartyBudget(),gold=state.gold;
  let sum=0;
  return cardLabels().map((x,j)=>{
     const price=costs[j];sum+=price;
     const extra=j>0;
     return [x.i+1,price,sum,gold,x.affordable,x.label,extra,extra&&gold>=price&&gold<sum];
  });
}
  `);
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

test("45G in a solo camp prices the third hunter against 70G total, with only the next card promising immediate hire",()=>{
  const h=boot();
  h.run('state.gold=45;');
  const [second,third,fourth,fifth]=h.result('tags()');
  assert.deepEqual(second.slice(0,5),[2,25,25,45,true]);
  assert.match(second[5],/영입 가능 → 상점/);
  assert.deepEqual(third.slice(0,5),[3,45,70,45,false]);
  assert.match(third[5],/슬롯 3 \(45G\).*최소 누적 70G · 25G 부족/);
  assert.match(fourth[5],/슬롯 4 \(70G\).*최소 누적 140G · 95G 부족/);
  assert.match(fifth[5],/슬롯 5 \(100G\).*최소 누적 240G · 195G 부족/);
  assert.equal(h.result('state.gold'),45);
});

test("with exactly 70G, the third slot activates only after a real 25G purchase and still charges 45G",()=>{
  const h=boot();
  h.run('state.gold=70;state.shopCandidates=["serin","kain","arin"];');
  let before=h.result('tags()');
  assert.equal(before[1][4],false);
  assert.match(before[1][5],/70G · 앞 슬롯부터 영입/);
  assert.equal(h.result('shopAction("serin")'),true);
  assert.equal(h.result('state.gold'),45);
  const next=h.result('tags()[0]');
  assert.deepEqual(next.slice(0,5),[3,45,45,45,true]);
  assert.equal(h.result('shopAction("kain")'),true);
  assert.deepEqual(h.result('[state.gold,state.party.map(p=>p.id)]'),[0,["bardo","serin","kain"]]);
  assert.match(h.result('tags()[1][5]'),/170G · 170G 부족/);
});

test("real sale updates the cumulative quote and never opens a non-next card directly",()=>{
  const h=boot();
  h.run('state.gold=55;const item=gain("salt_scallop");');
  const expected=h.result('getSellPrice(item)');
  assert.ok(expected>=15);
  assert.match(h.result('tags()[1][5]'),/70G · 15G 부족/);
  h.run('sellItem(item.uid);');
  assert.equal(h.result('state.gold'),55+expected);
  assert.match(h.result('tags()[1][5]'),/70G · 앞 슬롯부터 영입/);
  assert.equal(h.result('tags()[1][4]'),false);
  assert.equal(h.result('state.party.length'),1);
});

test("later card clicking is still only a link to the shop, and live battle display is outside this prep policy",()=>{
  const h=boot();
  h.run('state.gold=45;renderPartyTab();el.partyGrid.children[2].click();');
  assert.deepEqual(h.result('[state.activeTab,state.gold,state.party.length]'),["shop",45,1]);
  h.run('beginBattle();renderPartyTab();');
  assert.equal(h.result('state.phase'),"battle");
  assert.match(h.result('tags()[1][5]'),/영입 가능 → 상점/);
  assert.doesNotMatch(h.result('tags()[1][5]'),/최소 누적/);
});

test("cumulative minimum skips filled slots and never adds another slot at maximum party size",()=>{
  const h=boot();
  h.run('state.gold=240;state.shopCandidates=["serin","kain","arin"];shopAction("serin");shopAction("kain");');
  const cards=h.result('tags()');
  assert.equal(cards.length,2);
  assert.deepEqual(cards[0].slice(0,5),[4,70,70,170,true]);
  assert.match(cards[1][5],/170G · 앞 슬롯부터 영입/);
  h.run('shopAction("arin");state.shopCandidates=["bram","marco","mina"];shopAction("bram");');
  assert.deepEqual(h.result('[state.gold,state.party.length,tags()]'),[0,5,[]]);
});
