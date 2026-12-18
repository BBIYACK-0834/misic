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
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function fight(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,hp:state.party.map(p=>[p.id,p.hp]),drops:state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,x.isPrime])};
    }
    function settle(event=null) {
      const rolls=event===null?[]:[.1,event];
      Math.random=()=>rolls.shift()??.9;
      testSettle();
    }
    function dismiss() {
      Math.random=()=>.9;
      el.btnEventContinue.click();
    }
    function choose(id) {
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0||state.gold<getNextRecruitCost())return false;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      return state.party.some(p=>p.id===id);
    }
    function feedAll(id) {
      for(const item of [...state.bag]) for(let i=item.qty;i>0;i--)feedMember(id,item.uid);
      if(state.bag.length)throw Error("expected actual F1/F2 food to fit the stomach budget");
    }
    function food(id, recipient) {
      addIngredientToBag(id);
      const uid=state.bag.find(x=>x.baseId===id&&!x.isSpoiled&&!x.isDish)?.uid;
      if(!uid)throw Error("expected real raw");
      feedMember(recipient,uid);
    }
    function hire(id) {
      state.shopCandidates=[id];
      if(!choose(id))throw Error("expected real paid hire");
    }
    function swap(from,to) {
      state.shopCandidates=[to];
      switchTab("shop");
      const i=state.party.findIndex(p=>p.id===from);
      if(i<0||state.party[i].eaten<3)throw Error("three real meals required");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();
      el.inheritList.children[i].click();
      if(state.party[i].id!==to)throw Error("expected real paid inheritance");
    }
    function arrange(id,c,r) {
      const p=state.party.find(x=>x.id===id);
      if(p.gridCol===c&&p.gridRow===r)return;
      state.selectedHunterId=null;
      selectFormationCell(p.gridCol,p.gridRow);
      selectFormationCell(c,r);
    }
    function prepareLegReward(style="gold",floor=5) {
      Math.random=()=>0;startNewRun();camp(2);
      state.gold=style==="tycoon"?82:66;
      hire("luna");food("smoked_eel","luna");food("smoked_eel","luna");
      camp(3);food("smoked_eel","luna");
      if(style==="tycoon") {
        swap("luna","serin");food("smoked_eel","serin");food("smoked_eel","serin");
        camp(4);food("smoked_eel","serin");swap("serin","bram");
      }else swap("luna","bram");
      arrange("bardo",0,2);arrange("bram",1,0);
      const bram=state.party[1];
      if(!hasPassive(bram,"leg_gold")||hasPassive(bram,"res_tycoon")!==(style==="tycoon"))throw Error("wrong inheritance");
      camp(floor);
      addIngredientToBag("salt_scallop");
      if(style==="tycoon")state.party.forEach(p=>p.hp=Math.round(p.maxHp*.44));
    }
    function safeTick() {
      stepCombat(1/30);
      if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
      const note=state.floatTexts.map(x=>x.text);
      state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      return note;
    }
    function startAndTrack(seed, expected=null) {
      setSeed(seed);el.btnStartBattle.click();
      const opening=state.gold;
      let ticks=0;
      while(state.phase==="battle"&&ticks<4500){
        const before=state.enemies.filter(e=>e.hp>0).map(e=>e.id);
        const prevHp=state.party.map(p=>p.hp);
        const gold=state.gold;
        const note=safeTick();ticks++;
        const after=state.enemies.filter(e=>e.hp<=0&&before.includes(e.id));
        if((expected===null && state.gold>gold && after.length)||(expected!==null&&after.some(e=>e.id===expected))){
          const party=state.party.map(p=>[p.id,p.hp,p.maxHp]);
          return {stage:state.stage,wave:state.subWave,ticks,opening,lastGold:state.gold,
            gain:state.gold-gold,dead:after.map(e=>e.id),hpGain:party.map((p,i)=>p[1]-prevHp[i]),
            note:note.filter(t=>t.includes("+4G")||t.includes("+8G")),phase:state.phase,
            foeStatus:state.enemies.map(e=>[e.id,e.hp]), roster:party};
        }
      }
      return {skip:true,ticks,opening,lastGold:state.gold,phase:state.phase};
    }
    function sellHeld() {
      switchTab("bag");
      const i=state.bag.findIndex(x=>x.baseId==="salt_scallop");
      if(i<0)throw Error("expected real sale");
      el.invGrid.children[i].click();
      document.getElementById("btn-sell-sel").click();
      return state.gold;
    }
    function readSave() {return JSON.parse(localStorage.getItem(STORAGE_RUN_KEY));}
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
function rerun(style="gold",seed=2654435761) {
  const a=boot();
  a.run(`prepareLegReward("${style}")`);
  const first=a.read(`startAndTrack(${seed})`);
  if(first.skip)return {skip:"no credited first primary",first};
  if(first.dead.length!==1)return {skip:"mixed first tick",first};
  const savedGold=a.run("sellHeld()");
  const persisted=a.read("readSave()");
  const b=boot(a.storage);
  const second=b.read(`startAndTrack(${seed},${JSON.stringify(first.dead[0])})`);
  const hireAfter=b.read(`(()=>{
    state.shopCandidates=["kain"];
    const quote=getNextRecruitCost(),hasGold=state.gold>=quote;
    const hired=choose("kain");
    return {quote,hasGold,hired,gold:state.gold};
  })()`);
  return {first,savedGold,paid:persisted.paidKillSlots??null,second,hireAfter};
}
module.exports={boot,rerun};

if(require.main===module){
  const seed=2654435761;
  test("real Luna–Bram keeps first 4G and a later 16G sale, but same-slot replay cannot fund 45G hire",()=>{
    const r=rerun("gold",seed);
    assert.deepEqual([r.first.lastGold,r.first.gain,r.first.dead],[25,4,["e-5-1-0"]]);
    assert.deepEqual([r.savedGold,r.paid],[41,["e-5-1-0"]]);
    assert.deepEqual([r.second.opening,r.second.lastGold,r.second.gain,r.second.dead],[41,41,0,["e-5-1-0"]]);
    assert.deepEqual(r.hireAfter,{quote:45,hasGold:false,hired:false,gold:41});
  });

  test("real Tycoon rewards the first kill once but does not reapply +8G or party HP on resume",()=>{
    const r=rerun("tycoon",seed);
    assert.deepEqual([r.first.gain,r.first.hpGain,r.first.lastGold],[8,[15,15],25]);
    assert.deepEqual([r.second.gain,r.second.hpGain,r.second.lastGold],[0,[0,0],41]);
    assert.deepEqual(r.second.note,[]);
    assert.equal(r.hireAfter.hired,false);
  });

  test("a different unpaid slot still gives the normal 4G after first reward is already in the same checkpoint",()=>{
    const g=boot();
    g.run('prepareLegReward("gold")');
    g.run(`startAndTrack(${seed});sellHeld();`);
    const restored=boot(g.storage);
    const result=restored.read(`(()=>{
      const first=startAndTrack(${seed},"e-5-1-0");
      const ar=state.party.find(p=>p.id==="bram");
      const foe=state.enemies.find(e=>e.id==="e-5-1-1");
      ar.x=foe.x-15;ar.y=foe.y;foe.hp=1;
      partyAct(ar);
      return [first.gain,state.gold,foe.hp,[...state.paidKillSlots]];
    })()`);
    assert.deepEqual(result,[0,45,0,["e-5-1-0","e-5-1-1"]]);
  });

  test("a true F10 reinforcement slot shares no identity with the first wave and pays normally",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      prepareLegReward("gold",10);
      beginBattle();
      function killFirst(){
        const bram=state.party[1],e=state.enemies[0];
        bram.x=e.x-15;bram.y=e.y;e.hp=1;
        const before=state.gold;partyAct(bram);
        return [e.id,state.gold-before];
      }
      const first=killFirst();
      state.enemies.forEach(e=>{e.hp=0;});
      safeTick();
      const wave=state.subWave;
      return [first,wave,killFirst(),[...state.paidKillSlots]];
    })()`);
    assert.deepEqual(r,[["e-10-1-0",4],2,["boss-10-2",4],["e-10-1-0","boss-10-2"]]);
  });

  test("unpaid normal kills do not mark a slot and next floors/new runs clear the old paid marker",()=>{
    const g=boot();
    g.run('prepareLegReward("gold")');
    g.run(`startAndTrack(${seed});`);
    assert.deepEqual(g.read("[...state.paidKillSlots]"),["e-5-1-0"]);
    g.run('camp(5);');
    assert.deepEqual(g.read("[...state.paidKillSlots]"),["e-5-1-0"]);
    g.run('camp(6);');
    assert.deepEqual(g.read("[...state.paidKillSlots]"),[]);
    g.run('beginBattle(); const p=state.party.find(x=>x.id==="bardo"); const tgt=state.enemies[0]; p.x=tgt.x-15;p.y=tgt.y;tgt.hp=1;partyAct(p);');
    assert.deepEqual(g.read("[...state.paidKillSlots]"),[]);
    g.run('partyAct(state.party[1]); startNewRun();');
    assert.deepEqual(g.read("[state.stage,[...state.paidKillSlots]]"),[1,[]]);
  });

  test("legacy saves lacking the marker grant an ordinary first reward; stale/malformed slots are ignored",()=>{
    const old=boot();
    old.run('prepareLegReward("gold");');
    const key=old.run("STORAGE_RUN_KEY");
    const data=JSON.parse(old.storage.get(key));
    delete data.paidKillSlots;
    old.storage.set(key,JSON.stringify(data));
    const a=boot(old.storage);
    assert.equal(a.read(`startAndTrack(${seed}).gain`),4);
    data.paidKillSlots=["e-4-1-0","stale",11,"e-5-1-0","e-5-1-0"];
    old.storage.set(key,JSON.stringify(data));
    const b=boot(old.storage);
    assert.deepEqual(b.read("[...state.paidKillSlots]"),["e-5-1-0"]);
  });
}
