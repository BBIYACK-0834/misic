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
  Object.assign(ctx,{testSettle() {
    const item=[...timers].find(([,t])=>t.delay===750);
    if(!item) throw Error("No victory timer");
    timers.delete(item[0]);item[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="caldera") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      Math.random=()=>.9; enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed); beginBattle();
      let steps=0;
      while(state.phase==="battle"&&steps++<5400) {
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,steps,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function choose(id) {
      switchTab("shop");
      const j=state.shopCandidates.indexOf(id);
      if(j<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[j].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function startInBiome(id) {
      const i=Object.keys(BIOMES).indexOf(id);
      if(i<0)throw Error("unknown biome "+id);
      const candidates=Object.keys(BIOMES).length;
      let n=0;
      Math.random=()=>n++===0?(i+.25)/candidates:.9;
      startNewRun();
      if(state.phase==="biomeChoice")el.biomeChoiceCards.children[0].click();
      if(state.biomeId!==id||state.phase!=="prep")throw Error("wrong biome");
    }
    const gameRecordKey="gourmet_rogue_endless_stat_records_v1";
    function readRecords() {return JSON.parse(localStorage.getItem(gameRecordKey)||"{}");}
    function team() {return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit]);}
    function settleNoEvent() {Math.random=()=>.9;testSettle();}
    function feedRealLoot() {
      const p=state.party[0];
      for(const i of [...state.bag].filter(i=>!i.isSpoiled))
        for(let n=i.qty;n>0&&p.fullness<2;n--)feedMember(p.id,i.uid);
    }
    function natural(seed,biome="saltflats",ceiling=6,mode="endless") {
      state.mode=mode;startInBiome(biome);
      const rounds=[];
      for(let f=1;f<=ceiling;f++){
        const r=fight((seed^Math.imul(f,1013904223))>>>0);
        rounds.push({...r,stage:state.stage,team:team(),gold:state.gold,record:readRecords()});
        if(r.phase!=="transition"||f===ceiling)break;
        settleNoEvent();feedRealLoot();
      }
      switchTab("codex");
      return {rounds,record:readRecords(),panel:el.codexGrid.children.map(c=>c.innerHTML).find(s=>s.includes("무한 생존 스탯 기록"))||null,
        end:el.endStats.innerHTML,stage:state.stage,runSave:!!localStorage.getItem(STORAGE_RUN_KEY)};
    }
    function waveFixture() {
      state.mode="endless";startInBiome("saltflats");camp(10,"saltflats");
      beginBattle();
      state.enemies.forEach(e=>e.hp=0);
      Math.random=()=>.9;stepCombat(1/30);
      const middle={wave:state.subWave,phase:state.phase,record:readRecords()};
      state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
      const passed={phase:state.phase,record:readRecords()};
      return {middle,passed};
    }
    function recordFixture(cfg="two") {
      state.mode="endless";startInBiome("saltflats");camp(4,"saltflats");
      state.gold=85;state.shopCandidates=["kain","arin"];if(!choose("kain")||!choose("arin"))throw Error("hire data");
      beginBattle();
      const [b,k,a]=state.party;
      b.maxHp=235;b.hp=1;b.atk=40;
      k.maxHp=170;k.hp=50;k.atk=80;k.spd=1.42;k.crit=.219;
      a.maxHp=400;a.hp=cfg==="two"?0:1;a.def=28;
      state.enemies.forEach(e=>e.hp=0);stepCombat(1/30);
      return {record:readRecords(),team:team(),phase:state.phase,stage:state.stage};
    }
    function losingControl(seed=3041712678) {
      const settled=natural(seed,"saltflats",2);
      if(state.phase!=="transition")throw Error("fixture expected two clear floors");
      settleNoEvent();
      const b=state.party[0];b.atk=9999;b.hp=1;
      setSeed(seed);beginBattle();
      b.x=500;b.y=240;b.atb=0;
      state.enemies[0].x=530;state.enemies[0].y=240;state.enemies[0].atb=99.9;
      Math.random=()=>.5;stepCombat(1/30);stepCombat(1/30);
      return {record:readRecords(),before:settled.record,lost:state.phase,end:el.endStats.innerHTML,runSave:!!localStorage.getItem(STORAGE_RUN_KEY)};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("a real two-floor build keeps its records through defeat, browser reload and a run restart",()=>{
    const g=boot(),r=g.read("losingControl()");
    assert.equal(r.lost,"ended");assert.equal(r.runSave,false);
    assert.deepEqual(r.record,r.before);
    assert.deepEqual(r.record.maxHp,{value:213,floor:2,hunterId:"bardo"});
    assert.deepEqual(r.record.atk,{value:28,floor:2,hunterId:"bardo"});
    assert.deepEqual(r.record.def,{value:14,floor:2,hunterId:"bardo"});
    assert.match(r.end,/무한 생존 스탯 기록/);
    assert.match(r.end,/공격: <strong>28<\/strong> · 바르도 · 2F/);
    const reload=boot(new Map(g.storage));
    reload.run("state.mode='endless';startNewRun();switchTab('codex');");
    assert.deepEqual(reload.read("state.endlessStatRecords"),r.before);
    assert.ok(reload.read("el.codexGrid.children[0].innerHTML").includes("최대 HP: <strong>213</strong>"));
    assert.equal(reload.run("state.stage"),1);
  });
  test("only alive members of an actually cleared floor contribute, and maxima can belong to different hunters",()=>{
    const g=boot(),r=g.read('recordFixture("two")');
    assert.equal(r.phase,"transition");
    assert.deepEqual(r.record.maxHp,{value:235,floor:4,hunterId:"bardo"});
    assert.deepEqual(r.record.atk,{value:80,floor:4,hunterId:"kain"});
    assert.deepEqual(r.record.crit,{value:.219,floor:4,hunterId:"kain"});
    assert.deepEqual(r.record.spd,{value:1.42,floor:4,hunterId:"kain"});
    assert.doesNotMatch(JSON.stringify(r.record),/arin|400/);
    const better=g.read('recordFixture("three")');
    assert.equal(better.record.maxHp.value,400);
    assert.equal(better.record.def.hunterId,"arin");
    assert.equal(better.record.atk.hunterId,"kain");
  });
  test("the first boss wave alone cannot create a stat record and the second still finalizes once",()=>{
    const r=boot().read("waveFixture()");
    assert.deepEqual(r.middle,{wave:2,phase:"battle",record:{}});
    assert.equal(r.passed.phase,"transition");
    assert.ok(Object.values(r.passed.record).every(x=>x.floor===10));
  });
  test("Classic has unchanged combat, no stat writes, and does not expose an Endless record panel",()=>{
    const g=boot(),a=g.read('natural(3041712678,"saltflats",2,"classic")');
    assert.deepEqual(a.record,{});
    assert.equal(a.panel,null);
    assert.ok(a.rounds.every(r=>r.phase==="transition"));
    const b=g.read('natural(3041712678,"saltflats",2,"endless")');
    const c=g.read('natural(3041712678,"saltflats",2,"classic")');
    assert.deepEqual(c.record,b.record);
    assert.equal(c.panel,null);
  });
  test("legacy current-run stats alone are not fabricated into a confirmed clear",()=>{
    const g=boot();g.run('state.mode="endless";camp(11,"saltflats");state.party[0].atk=888;saveRunState();');
    const h=boot(new Map(g.storage));
    assert.equal(h.run("state.stage"),11);
    assert.equal(h.run("state.party[0].atk"),888);
    assert.deepEqual(h.read("readRecords()"),{});
  });
  test("invalid saved entries are ignored while valid per-stat floor and identity are retained",()=>{
    const k="gourmet_rogue_endless_stat_records_v1";
    const g=boot(new Map([[k, JSON.stringify({maxHp:{value:99,floor:1,hunterId:"__proto__"},
      atk:{value:133,floor:23,hunterId:"kain"},def:{value:"900",floor:1,hunterId:"arin"},spd:{value:2.3,floor:-5,hunterId:"mina"}})]]));
    assert.deepEqual(g.read("state.endlessStatRecords"),{atk:{value:133,floor:23,hunterId:"kain"}});
    assert.match(g.run('state.mode="endless";getEndlessStatRecordsMarkup()'),/공격: <strong>133<\/strong> · 카인 · 23F/);
  });
}
