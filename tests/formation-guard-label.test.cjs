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
  Object.assign(ctx,{ testSettle:()=>fire(750), testAuto:()=>[...timers].some(([,t])=>t.delay===350) && (fire(350),true) });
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
    function fights(seed,settle=true,alreadyStarted=false) {
      if(!alreadyStarted){setSeed(seed);el.btnStartBattle.click();}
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
  return { run, storage, elements, fire, result: (expression) => JSON.parse(run("JSON.stringify(("+expression+"))")) };
}

const readBadges = ({ result }) => result(`el.partyGrid.children.slice(0,state.party.length).map((x,i)=>
  [state.party[i].id, state.party[i].gridCol, x.innerHTML.includes("🌲 전열 배치 · 직접 피격 -15%")])`);

function setup(biome = "redwoodcanopy", floor = 6) {
  const b = boot();
  b.run(`initialize(${JSON.stringify(biome)},6170431);camp(${floor},${JSON.stringify(biome)});
    state.gold=60;state.shopCandidates=["kain","mina","serin"];shopAction("kain");`);
  return b;
}

test("only the assigned, living front receives the Redwood badge and terrain wording distinguishes movement", () => {
  const b = setup();
  assert.deepEqual(readBadges(b), [["bardo",1,true],["kain",0,false]]);
  assert.match(b.result("el.biomeNextHint.textContent"),/전열 칸에 배치한 아군의 직접 피격 피해 -15% \(전투 중 이동해도 유지\)/);
  b.run('state.party.find(p=>p.id==="bardo").hp=0;renderPartyTab();');
  assert.deepEqual(readBadges(b), [["bardo",1,false],["kain",0,false]]);
});

test("real formation selection refreshes the badge on an occupied swap and on a move to an empty cell", () => {
  const b = setup();
  b.run("selectFormationCell(1,1);selectFormationCell(0,1);");
  assert.deepEqual(readBadges(b), [["bardo",0,false],["kain",1,true]]);
  b.run("selectFormationCell(1,1);selectFormationCell(0,0);");
  assert.deepEqual(readBadges(b), [["bardo",0,false],["kain",0,false]]);
  b.run("state.selectedHunterId=null;selectFormationCell(0,1);selectFormationCell(1,2);");
  assert.deepEqual(readBadges(b), [["bardo",1,true],["kain",0,false]]);
  assert.deepEqual(b.result("loadJSON(STORAGE_RUN_KEY, null).party.map(p=>p.gridCol)"),[1,0]);
});

test("a physically leading rear hunter has no perk, assigned front retains it behind them", () => {
  const track = (c, region) => {
    const b = setup(region);
    if(c===0) b.run("selectFormationCell(1,1);selectFormationCell(0,1);");
    return b.result(`(() => {
      el.btnStartBattle.click();
      const [tank, other] = state.party, enemy = state.enemies[0];
      const x = 490;
      tank.x=x;tank.y=240;other.x=${c===1 ? 510 : 470};other.y=193;
      enemy.x=x+20;enemy.y=240;
      Math.random=()=>0.5;
      const before=tank.hp;
      const trait=getBiomeTrait();
      const pre=Math.max(3,Math.round(enemy.atk*(trait.allAtkMult||1))-Math.max(0,tank.def+(trait.allDefDelta||0)+(trait.meleeDefDelta||0)));
      enemyAct(enemy);
      return [before-tank.hp,pre,tank.x>other.x,el.partyGrid.children[0].innerHTML.includes("🌲 전열 배치")];
    })()`);
  };
  const front=track(1,"redwoodcanopy"), rear=track(0,"redwoodcanopy");
  assert.deepEqual(front,[Math.round(front[1]*.85),front[1],false,true]);
  assert.deepEqual(rear,[rear[1],rear[1],true,false]);
  assert.deepEqual(track(1,"cloudsea").slice(2),[false,false]);
});

test("same marked region on scouting card, and changing habitat removes the visual cue", () => {
  const b = setup();
  b.run("openBiomeChoiceModal([BIOMES.redwoodcanopy,BIOMES.cloudsea]);");
  assert.match(b.result("el.biomeChoiceCards.children[0].innerHTML"),/전열 칸에 배치한 아군의 직접 피격 피해 -15%/);
  b.run("el.biomeChoiceCards.children[1].click();");
  assert.deepEqual(readBadges(b), [["bardo",1,false],["kain",0,false]]);
  assert.equal(b.result("state.biomeId"),"cloudsea");
});

test("rounding does not turn the visible terrain multiplier into a guarantee of saving a whole HP", () => {
  const b = setup("redwoodcanopy",1);
  const r=b.result(`(() => {
    el.btnStartBattle.click();
    const tank=state.party[0], enemy=state.enemies[0];
    tank.x=390;tank.y=240;enemy.x=410;enemy.y=240;
    Math.random=()=>0.5;
    const hp=tank.hp;enemyAct(enemy);
    return [hp-tank.hp,el.partyGrid.children[0].innerHTML.includes("🌲 전열 배치")];
  })()`);
  assert.deepEqual(r,[3,true]);
});
