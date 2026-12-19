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
    function donorCard(id){
      return el.inheritList.children[state.party.findIndex(p=>p.id===id)];
    }
    function inheritFrom(from,to){
      if(!shopAction(to,"inherit"))throw Error("offer not found");
      const card=donorCard(from);
      if(!card)throw Error("donor missing");
      card.click();
      if(state.party.some(p=>p.id===from)||!state.party.some(p=>p.id===to))throw Error("inheritance not executed");
    }
    function ids(hunter){return hunter.passives.map(p=>p.id);}
    function warningOf(card){return card.innerHTML.match(new RegExp("이어지지 않는 계승 능력:</strong> ([^<]+)"))?.[1]||null;}
    function buildLineage(floor,biome,support){
      setSeed(7264901);
      state.gold=support?125:100;
      state.bag=[];state.groundDrops=[];
      if(support){state.shopCandidates=["serin"];if(!shopAction("serin"))throw Error("missing staged support offer");}
      const order=["bardo","kain","mina","bram","arin","luna"], steps=[];
      for(let i=0;i<order.length-1;i++){
        const f=floor-9+2*i, donor=order[i],heir=order[i+1];
        const [a,b]=BIOMES[biome].monsters.map(m=>m.dropTable.common);
        camp(f,biome);serve(donor,a);serve(donor,b);
        camp(f+1,biome);serve(donor,a,true);
        if(f+1===floor)return {order,steps,donor,heir};
        state.shopCandidates=[heir];
        inheritFrom(donor,heir);
        const u=state.party.find(p=>p.id===heir);
        steps.push([f+1,heir,ids(u),state.gold]);
      }
      throw Error("incorrect staged donor");
    }
    function capture(h){return {id:h.id,stats:[h.hp,h.maxHp,h.atk,h.def,h.spd,h.crit],trained:[h.foodHp,h.foodAtk,h.foodDef,h.foodSpd,h.foodCrit],passives:ids(h),eaten:h.eaten};}
    function result(floor,biome,support,seed,restoreLost=false){
      const setup=buildLineage(floor,biome,support);
      const h=state.party.find(p=>p.id===setup.donor);
      const close=JSON.stringify(readParty()), codex=[...state.discoveredResonances];
      const save0=localStorage.getItem(STORAGE_RESONANCE_KEY)||null;
      const beforeGold=state.gold;
      state.shopCandidates=[setup.heir];renderDeck();
      if(!shopAction(setup.heir,"inherit"))throw Error("missing last offer");
      const card=donorCard(setup.donor);
      const warning=warningOf(card),preview=card.innerHTML,before=capture(h);
      const previewClean=JSON.stringify(readParty())===close&&state.gold===beforeGold&&
        (localStorage.getItem(STORAGE_RESONANCE_KEY)||null)===save0;
      card.click();
      const heir=state.party.find(p=>p.id===setup.heir),after=capture(heir);
      if(!heir)throw Error("missing inheritor");
      const lost=h.passives.filter(p=>(p.id.startsWith("leg_")||p.isPrismatic)&&!after.passives.includes(p.id));
      const codexAfter=[...state.discoveredResonances];
      const goldAfter=state.gold;
      if(restoreLost)lost.forEach(p=>heir.passives.push({...p}));
      const startToken=state.gold;
      setSeed((seed^0x2780f130)>>>0);
      state.enemies=spawnEnemiesForSubWave(floor,1,false);
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0,firstAttack=null,healedAtOpen=state.battleStats[heir.id].heal;
      const native=partyAct;
      partyAct=(u)=>{
        const hp=state.enemies.map(e=>e.hp), prev=state.battleStats[u.id]?.dmg||0;
        native(u);
        if(u===heir&&firstAttack===null){
          firstAttack={tick:ticks,damage:state.enemies.map((e,i)=>hp[i]-e.hp),
            targets:state.enemies.map(e=>e.id),reported:(state.battleStats[u.id]?.dmg||0)-prev};
        }
      };
      while(state.phase==="battle"&&ticks++<7200){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid 1060x340 geometry");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      partyAct=native;
      const battle={phase:state.phase,ticks,firstAttack,healedAtOpen,stage:state.stage,wave:state.subWave,
        party:state.party.map(capture),enemies:state.enemies.map(e=>[e.id,e.hp,e.maxHp,e.atk,e.def]),
        drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,!!d.isPrime]),gold:state.gold,stats:state.battleStats};
      if(state.phase==="transition"){
        state.biomeTransitionDone.add(state.stage+1);state.visitedEvents.add(state.stage+1);testSettle();
      }
      return {setup,before,beforeGold,after,goldAfter,startToken,warning,preview,previewClean,codex,codexAfter,lost:lost.map(p=>p.id),battle,
        settled:{party:state.party.map(capture),fallen:state.fallenCount,gold:state.gold,stage:state.stage,
          bag:state.bag.map(p=>[p.baseId,p.qty,p.freshness,p.isPrime,p.isSpoiled])},next:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("legal 11F chain shows only the two learned powers lost with the 20G replacement",()=>{
    const g=boot();
    const r=g.read('result(11,"saltflats",false,1013904226)');
    assert.ok(r.previewClean);
    assert.deepEqual(r.before.passives,["leg_crit","leg_burn","leg_regen","leg_echo","res_nova"]);
    assert.deepEqual(r.lost,["leg_echo","res_nova"]);
    assert.match(r.warning,/여진 파동.*초신성 파동/);
    assert.doesNotMatch(r.preview,/불멸의 성채|공명 발견/);
    assert.deepEqual(r.codex,["res_nova"]);
    assert.deepEqual(r.codexAfter,["res_nova","res_fortress"]);
    assert.deepEqual(r.after.passives,["leg_crit","leg_burn","leg_regen","leg_armor","res_fortress"]);
    assert.equal(r.beforeGold-r.goldAfter,20);
  });

  test("a resonance that leaves its position but is rebuilt from retained legacies is not falsely reported",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const [h]=state.party;
      h.id="kain";h.eaten=3; state.gold=20;
      h.passives=[HUNTER_POOL.bardo.legacy,HUNTER_POOL.arin.legacy,HUNTER_POOL.mina.legacy,
        LEGACY_RESONANCES.find(p=>p.id==="res_fortress")];
      state.discoveredResonances.add("res_fortress");
      state.shopCandidates=["luna"];shopAction("luna","inherit");
      const card=donorCard("kain"), warning=warningOf(card);
      card.click();
      return {warning,after:ids(state.party[0]),value:state.gold};
    })()`);
    assert.equal(r.warning,null);
    assert.deepEqual(r.after,["leg_crit","leg_armor","leg_regen","leg_burn","res_fortress"]);
    assert.equal(r.value,0);
  });

  test("a resonance carried directly remains even when its prerequisite is bumped",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const [h]=state.party;
      h.id="arin";h.eaten=3;state.gold=20;
      h.passives=[HUNTER_POOL.bardo.legacy,LEGACY_RESONANCES.find(p=>p.id==="res_nova"),
        HUNTER_POOL.mina.legacy,HUNTER_POOL.kain.legacy,HUNTER_POOL.bram.legacy];
      state.shopCandidates=["luna"];shopAction("luna","inherit");
      const card=donorCard("arin"),warning=warningOf(card);
      card.click();
      return {warning,actual:ids(state.party[0])};
    })()`);
    assert.match(r.warning,/작열 가루.*여진 파동/);
    assert.doesNotMatch(r.warning,/초신성 파동/);
    assert.ok(r.actual.includes("res_nova"));
  });

  test("a re-applied outgoing identity, short lineage, locked donors and personal training are not reported as slot losses",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const [h]=state.party;
      state.gold=20;state.shopCandidates=["luna"];
      h.passives=[HUNTER_POOL.kain.legacy,HUNTER_POOL.bram.legacy,HUNTER_POOL.serin.legacy,HUNTER_POOL.bardo.legacy,
        {id:"aug_haste",label:"개인 가속",stacks:2},{id:"antibody",label:"개인 항체"}];
      h.eaten=0;shopAction("luna","inherit");const locked=warningOf(donorCard("bardo"));
      h.eaten=3;shopAction("luna","inherit");const replayed=warningOf(donorCard("bardo"));
      h.passives=[HUNTER_POOL.mina.legacy];shopAction("luna","inherit");const short=warningOf(donorCard("bardo"));
      return {locked,replayed,short};
    })()`);
    assert.deepEqual(r,{locked:null,replayed:null,short:null});
  });

  test("repeated previews do not spend gold, advance RNG, or expose or discover a new resonance",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      const s=buildLineage(11,"prismcavern",true);
      state.shopCandidates=[s.heir];
      let calls=0;Math.random=()=>{calls++;return .9;};
      const before=JSON.stringify(readParty()),codex=[...state.discoveredResonances],gold=state.gold;
      shopAction(s.heir,"inherit");const card=donorCard(s.donor),preview=card.innerHTML;
      el.btnCancelInherit.click();shopAction(s.heir,"inherit");
      return {calls,preview,unchanged:before===JSON.stringify(readParty())&&gold===state.gold&&
        JSON.stringify(codex)===JSON.stringify([...state.discoveredResonances])};
    })()`);
    assert.equal(r.calls,0);assert.ok(r.unchanged);
    assert.doesNotMatch(r.preview,/불멸의 성채/);
  });
}
