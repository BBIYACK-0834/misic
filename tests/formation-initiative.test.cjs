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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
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
    function byId(a,b){return a[0].localeCompare(b[0]);}
    function rosterSnapshot(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit,p.gridCol,p.gridRow,Math.round(p.x*1000),Math.round(p.y*1000),p.atb,p.hitCount]).sort(byId);
    }
    function setup(zone,floor,profile,reverse,injury,seed) {
      setSeed(74823408);
      state.gold=70;state.groundDrops=[];state.bag=[];
      const ids=profile==="healer"?["serin","kain"]:["bram","mina"];
      state.shopCandidates=ids.slice();
      const sequence=reverse?ids.slice().reverse():ids;
      for(const id of sequence)if(!shopAction(id))throw Error("paid pick unavailable "+id);
      for(let f=1;f<floor;f++){
        if(f%3!==1)continue;
        camp(f,zone);
        const [m,r]=BIOMES[zone].monsters.map(x=>x.dropTable.common);
        serve("bardo",m,f%4===1);
        serve(ids[0],r);
        serve(ids[1],m);
        state.groundDrops=[];state.bag=[];
      }
      setSeed((seed^0x18141997)>>>0);
      camp(floor,zone);
      state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      // Stage the same legal visible arrangement after each real shopping order.
      const cells=profile==="healer"?{bardo:[1,1],serin:[0,0],kain:[0,2]}:{bardo:[1,1],bram:[1,0],mina:[1,2]};
      for(const p of state.party){
        [p.gridCol,p.gridRow]=cells[p.id];
        p.hp=Math.round(p.maxHp*injury);
      }
      snapPartyToGrid();
      return state.party.map(p=>[p.id,p.paidCost]);
    }
    function native(zone,floor,profile,reverse,injury,seed,pinWarmStart=false){
      const hiring=setup(zone,floor,profile,reverse,injury,seed);
      const start=rosterSnapshot();
      const atStartEnemies=state.enemies.map(m=>[m.id,m.hp,m.atk,m.def,m.atb,m.x,m.y]);
      setSeed(seed);el.btnStartBattle.click();
      if(pinWarmStart){
        const fixed=Object.fromEntries([...state.party].map(p=>p.id).sort().map((id,i)=>[id,70+i*3]));
        state.party.forEach(p=>p.atb=fixed[p.id]);
      }
      const gauge=state.party.map(p=>[p.id,p.atb]).sort(byId);
      const atbOrder=state.party.map(p=>p.id);
      const firstActions=[];
      const attack=partyAct, damage=enemyAct;
      let ticks=0;
      partyAct=(p)=>{
        if(firstActions.length<10)firstActions.push(["party",p.id,ticks]);
        attack(p);
      };
      enemyAct=(e)=>{
        if(firstActions.length<10)firstActions.push(["enemy",e.id,ticks]);
        damage(e);
      };
      while(state.phase==="battle"&&ticks++<9000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid 1060×340 arena");
        state.hitSparks.length=state.slashEffects.length=state.projectiles.length=state.floatTexts.length=0;
      }
      partyAct=attack;enemyAct=damage;
      const pre={phase:state.phase,wave:state.subWave,ticks,stats:Object.entries(state.battleStats).sort(byId),
        gold:state.gold,party:rosterSnapshot(),enemies:state.enemies.map(e=>[e.id,e.hp]),drops:state.groundDrops.map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY])};
      let after=null;
      if(state.phase==="transition"){
        testSettle();
        after={stage:state.stage,biome:state.biomeId,party:rosterSnapshot(),gold:state.gold,fallen:state.fallenCount,offers:state.shopCandidates,
          bag:state.bag.map(p=>[p.baseId,p.qty,p.freshness,!!p.isPrime]),phase:state.phase};
      }
      return {hiring,start,atStartEnemies,gauge,atbOrder,firstActions,pre,after,rng:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("paid chronological sequence remains distinct, but scouting gauges, actual turns, loot and clears agree",()=>{
    assert.match(html,/아군의 같은 틱 처리: 전열 우선 · 같은 열은 위에서 아래/);
    for(const [zone,floor,profile] of [["caldera",4,"healer"],["saltflats",7,"fighter"],["sulfurbadlands",10,"healer"]]){
      const suite=[false,true].map(which=>boot().read(`native("${zone}",${floor},"${profile}",${which},.62,1013904226)`));
      assert.notDeepEqual(suite[0].hiring,suite[1].hiring);
      assert.notDeepEqual(suite[0].atbOrder,suite[1].atbOrder);
      const compare=({hiring,atbOrder,...game})=>game;
      assert.deepEqual(compare(suite[0]),compare(suite[1]));
    }
  });

  test("three ready allied attacks process front top, front middle, front bottom without changing the party array",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      setup("saltflats",4,"fighter",true,1,123);
      beginBattle();
      const hit=[];
      const original=partyAct;
      partyAct=p=>hit.push(p.id);
      for(const p of state.party){p.x=750;p.y=210;p.atb=100;}
      state.enemies[0].x=780;state.enemies[0].y=210;
      stepCombat(1/30);partyAct=original;
      return {hit,roster:state.party.map(p=>p.id)};
    })()`);
    assert.deepEqual(r.hit,["bram","bardo","mina"]);
    assert.deepEqual(r.roster,["bardo","mina","bram"]);
  });

  test("exactly equally wounded healing candidates use the same visible top-row priority",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      camp(1,"saltflats");state.gold=140;state.shopCandidates=["marco","kain","serin"];
      for(const id of ["marco","kain","serin"])shopAction(id);
      const m=state.party.find(p=>p.id==="marco"), k=state.party.find(p=>p.id==="kain"), s=state.party.find(p=>p.id==="serin");
      m.gridRow=2;k.gridRow=0;
      m.gridCol=0;k.gridCol=0;
      beginBattle();m.hp=m.maxHp/2;k.hp=k.maxHp/2;
      partyAct(s);
      return {marco:[m.hp,m.maxHp],kain:[k.hp,k.maxHp]};
    })()`);
    assert.deepEqual(r.marco,[63,126]);
    assert.deepEqual(r.kain,[84,110]);
  });

  test("exactly equidistant enemy aim uses visible formation priority, still preferring the closer rear member",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      setup("saltflats",4,"fighter",true,1,123);
      beginBattle();
      const b=state.party.find(p=>p.id==="bardo"),a=state.party.find(p=>p.id==="bram"),m=state.party.find(p=>p.id==="mina");
      const e=state.enemies[0];e.x=650;e.y=240;
      b.x=612;b.y=240;a.x=650;a.y=266;m.x=650;m.y=214;
      const initial=[a.hp,m.hp,b.hp];
      enemyAct(e);
      const tie=[a.hp,m.hp,b.hp];
      a.x=620;a.y=270;m.gridCol=0;
      enemyAct(e);
      return {initial,tie,second:[a.hp,m.hp,b.hp]};
    })()`);
    assert.ok(r.tie[0]<r.initial[0]);
    assert.deepEqual(r.tie.slice(1),r.initial.slice(1));
    assert.ok(r.second[1]<r.tie[1]);
    assert.equal(r.second[0],r.tie[0]);
    assert.equal(r.second[2],r.tie[2]);
  });
}
