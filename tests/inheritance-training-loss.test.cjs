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
    function art(id,ingredients){
      switchTab("cook");
      ingredients.forEach(x=>addToPot(gain(x).uid));
      el.btnCookNow.click();
      const meal=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(!meal?.isDish)throw Error("dish not cooked");
      const name=meal.baseDishName;
      feedMember(id,meal.uid);
      return name;
    }
    function awake(id){
      const food=gain("smoked_eel");
      while(!food.isSpoiled)decayIngredientFreshness();
      const rng=Math.random;
      Math.random=()=>.1;
      feedMember(id,food.uid);
      Math.random=rng;
      if(!hasPassive(state.party.find(p=>p.id===id),"antibody"))throw Error("awakening did not run");
    }
    function build({floor=18,biome="saltflats",rounds=6,stacks=4,antibody=false,weak=1,heir="bram",support=false}={}){
      state.mode="classic";
      camp(2,"saltflats");
      sellItem(gain("smoked_eel").uid);
      state.shopCandidates=["arin"];
      if(!shopAction("arin")||!state.party.some(p=>p.id==="arin"))throw Error("paid Arin absent");
      const a=state.party[1],old=state.party[0];
      selectFormationCell(a.gridCol,a.gridRow); selectFormationCell(old.gridCol,old.gridRow);
      if (support) {
        sellItem(gain("smoked_eel").uid);
        sellItem(gain("smoked_eel").uid);
        sellItem(gain("smoked_eel").uid);
        state.shopCandidates=["serin"];
        if(!shopAction("serin")||!state.party.some(p=>p.id==="serin"))throw Error("paid Serin absent");
      }
      for(let i=0;i<rounds;i++){
        camp(floor-rounds+i,"saltflats");
        if (i<stacks) {
          if(art("arin",["smoked_eel","salt_scallop"])!=="결정 젤리 냉채")throw Error("wrong cooked meal");
        } else if (antibody && i===stacks) {
          awake("arin"); serve("arin","salt_scallop");
        } else {
          serve("arin","salt_scallop"); serve("arin","salt_scallop");
        }
        if(i%2===0) {serve("bardo","smoked_eel"); serve("bardo","salt_scallop");}
      }
      camp(floor,biome);
      while(state.gold<20)sellItem(gain("smoked_eel").uid);
      a.hp=Math.max(1,Math.round(a.maxHp*weak));
      old.hp=Math.max(1,Math.round(old.maxHp*Math.min(weak+.14,.96)));
      state.shopCandidates=[heir];
      renderDeck();
    }
    function donatedOrKept(job,seed,replace){
      build(job);
      const incoming=readParty(),goldBefore=state.gold;
      const heir=job.heir||"bram";
      if(!shopAction(heir,"inherit"))throw Error("offer absent");
      const warning=donorCard("arin").innerHTML.match(/계승 후 사라짐: ([^<]+)/)?.[1]||null;
      if(replace)donorCard("arin").click(); else el.btnCancelInherit.click();
      const opening=readParty(),goldAfter=state.gold;
      setSeed(seed); beginBattle();
      let steps=0,frost=0,poisonImmune=0;
      const deaths=[];
      while(state.phase==="battle"&&steps++<12000){
        const before=state.party.map(p=>p.hp);
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena geometry");
        frost+=state.floatTexts.filter(t=>t.text.startsWith("❄️-")).reduce((sum,x)=>sum+Number(x.text.slice(x.text.indexOf("-")+1)),0);
        poisonImmune+=state.floatTexts.filter(t=>t.text==="🧬독면역").length;
        state.party.forEach((p,i)=>{if(before[i]>0&&p.hp===0)deaths.push([p.id,steps,state.subWave]);});
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      if(state.phase==="battle")throw Error("controlled fight timed out");
      const phase=state.phase;
      const won=phase==="transition"||(phase==="ended"&&state.enemies.every(e=>e.hp<=0)&&state.party.some(p=>p.hp>0));
      const settled=readParty();
      const enemies=state.enemies.map(e=>[e.id,e.hp,e.atk]);
      const stats=state.battleStats;
      const wallet=state.gold;
      const loot=state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime]);
      if(phase==="transition"){
        state.visitedEvents.add(state.stage+1);state.biomeTransitionDone.add(state.stage+1);testSettle();
      }
      return {warning,incoming,goldBefore,opening,goldAfter,phase,won,steps,frost,poisonImmune,deaths,settled,wallet,enemies,stats,loot,after:readParty(),next:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("a legal four-dish Frostguard build shows the exact stacks about to be lost",()=>{
    const g=boot();g.run('build({floor:18,rounds:6,stacks:4}); shopAction("bram","inherit");');
    const label=g.read('donorCard("arin").innerHTML');
    assert.match(label,/계승 후 사라짐: 결정 젤리 냉채 ×4/);
    assert.match(label,/빙결 외피/);
    assert.doesNotMatch(label,/공명 발견|초신성 파동/);
    const gold=g.read("state.gold");
    g.run('donorCard("arin").click();');
    assert.equal(g.read("state.gold"),gold-20);
    assert.deepEqual(g.read('state.party.find(p=>p.id==="bram").passives.map(x=>x.id)'),["leg_armor"]);
  });

  test("the actually awakened antibody is warned separately and is not transferred",()=>{
    const g=boot();g.run('build({floor:31,biome:"sulfurbadlands",rounds:6,stacks:4,antibody:true}); shopAction("bram","inherit");');
    assert.match(g.read('donorCard("arin").innerHTML'),/결정 젤리 냉채 ×4 · 독항체/);
    g.run('donorCard("arin").click();');
    assert.equal(g.read('hasPassive(state.party.find(x=>x.id==="bram"),"antibody")'),false);
  });

  test("opening then canceling does not mutate food, roster, wallet, discoveries, save, or RNG",()=>{
    const g=boot();g.run('build({floor:10,rounds:5,stacks:4}); switchTab("shop");');
    const snap=()=>g.read('({party:readParty(),bag:state.bag,gold:state.gold,known:[...state.discoveredResonances],save:localStorage.getItem(STORAGE_RUN_KEY)})');
    const before=snap();
    g.run('Math.random=()=>{throw Error("warning used randomness")}; el.shopCards.children[0].querySelector(".shop-inherit-btn").click();');
    assert.match(g.read('donorCard("arin").innerHTML'),/결정 젤리 냉채 ×4/);
    g.run("el.btnCancelInherit.click()");
    assert.deepEqual(snap(),before);
  });

  test("a carried legacy is never described as lost or displayed as an undiscovered resonance",()=>{
    const g=boot();g.run('build({floor:18,rounds:6,stacks:4,heir:"kain"}); inheritFrom("arin","kain");');
    g.run('for(let f=19;f<=21;f++){camp(f,"saltflats"); art("kain",["smoked_eel","salt_scallop"]);} state.shopCandidates=["bram"]; while(state.gold<20)sellItem(gain("smoked_eel").uid); shopAction("bram","inherit");');
    const html=g.read('donorCard("kain").innerHTML');
    assert.match(html,/계승 후 사라짐: 결정 젤리 냉채 ×3/);
    assert.doesNotMatch(html,/빙결 외피|공명/);
    g.run('donorCard("kain").click();');
    assert.deepEqual(g.read('state.party.find(x=>x.id==="bram").passives.map(x=>x.id)'),["leg_armor","leg_burn"]);
  });

  test("the warned frostguard loss is measurable on a real enemy hit without changing the inheritance rule", () => {
    function takeHit(replace){
      const g=boot();
      return g.read(`(() => {
        build({floor:18,rounds:6,stacks:4});
        if (${replace}) inheritFrom("arin","bram");
        beginBattle();
        const unit=state.party[1], other=state.party[0];
        Object.assign(unit,{x:490,y:245,atb:0});
        Object.assign(other,{x:100,y:225,atb:0});
        state.enemies=[state.enemies[0]];
        const foe=state.enemies[0];
        Object.assign(foe,{x:535,y:245,atb:100,hp:1000,maxHp:1000});
        const hp=unit.hp;
        Math.random=()=>.5;
        stepCombat(1/30);
        return {blocked:hp-unit.hp,reflection:1000-foe.hp,def:unit.def};
      })()`);
    }
    const kept=takeHit(false), inherited=takeHit(true);
    assert.equal(kept.reflection,Math.round(kept.def*.6*4));
    assert.ok(kept.reflection>80);
    assert.equal(inherited.reflection,0);
    assert.ok(inherited.blocked>0);
  });

  test("an ineligible donor still shows only the meal requirement, and trained raw-only donors have no loss warning",()=>{
    const g=boot();g.run('build({floor:8,rounds:1,stacks:1}); shopAction("bram","inherit");');
    assert.match(g.read('donorCard("arin").innerHTML'),/음식 3회 이상/);
    assert.doesNotMatch(g.read('donorCard("arin").innerHTML'),/계승 후 사라짐/);
    const h=boot();h.run('build({floor:8,rounds:3,stacks:0}); shopAction("bram","inherit");');
    assert.match(h.read('donorCard("arin").innerHTML'),/50% 계승/);
    assert.doesNotMatch(h.read('donorCard("arin").innerHTML'),/계승 후 사라짐/);
  });
}
