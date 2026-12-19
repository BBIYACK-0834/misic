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
      addEventListener: (name, fn) => events.set(name, fn), click() { if (!this.disabled) events.get("click")?.(); },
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
    function material(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      return state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
    }
    function clickCookMaterial(uid){
      switchTab("cook");
      const i=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.uid===uid);
      if(i<0)throw Error("missing raw selection "+uid);
      el.cookIngGrid.children[i].click();
    }
    function selectBag(uid){
      switchTab("bag");
      const i=state.bag.findIndex(x=>x.uid===uid);
      if(i<0||i>=MAX_BAG_SLOTS)throw Error("missing visible bag selection "+uid);
      el.invGrid.children[i].click();
    }
    function sellInBag(uid){
      selectBag(uid);
      document.getElementById("btn-sell-sel").click();
    }
    function cookButton(){
      switchTab("cook");
      el.btnCookNow.click();
      return state.bag.find(x=>x.uid===state.selectedBagUid&&x.isDish)||null;
    }
    function shelf(){return state.bag.map(p=>[p.uid,p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isSpoiled]);}
    function partyClick(index=0){
      switchTab("party");
      const card=el.partyGrid.children[index];
      const armed=card.className.includes("feedable");
      card.click();
      return armed;
    }
    function picked(){return state.bag.find(x=>x.uid===state.selectedBagUid)||null;}
    function details(){
      return {
        selection:picked()?.uid??null, gold:state.gold, shelf:shelf(),
        party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.fullness,p.eaten,!!p.upsetStomach,hasPassive(p,"antibody")]),
      };
    }
    function notice(){
      return el.hazardNotice?.hidden ? null : el.hazardNotice?.textContent || null;
    }
    function uiFrame(ts){
      drawCanvas=()=>{};
      loop(ts);
      return {notice:notice(),danger:el.hazardNotice.classList.contains("danger")};
    }
    function combatStep(dt){
      stepCombat(dt);
      if(typeof refreshHazardNotice==="function")refreshHazardNotice();
    }
    function initialize(biome,seed){
      const index=Object.keys(BIOMES).indexOf(biome);
      setSeed(seed);
      const seeded=Math.random;
      let first=true;
      Math.random=()=>{if(first){first=false;return (index+.25)/Object.keys(BIOMES).length;}return seeded();};
      startNewRun();
      if(state.biomeId!==biome)throw Error("unexpected initial region");
      for(let i=2;i<=11;i++)state.visitedEvents.add(i);
      state.biomeTransitionDone.add(11);
    }
    function preserveEmergencyMeal(){
      if(state.bag.some(x=>x.isDish&&!x.isSpoiled&&(x.healPct||x.partyHealPct)))return;
      for(const a of state.bag.filter(x=>!x.isSpoiled&&!x.isDish)){
        const b=state.bag.find(y=>!y.isSpoiled&&!y.isDish&&y.cat===a.cat&&(y.uid!==a.uid||a.qty>=2));
        if(!b)continue;
        clickCookMaterial(a.uid);clickCookMaterial(b.uid);
        const dish=cookButton();
        if(!dish||!dish.healPct)throw Error("could not cook legal native emergency stew");
        return;
      }
    }
    function feedViaPartyCard(meal){
      selectBag(meal.uid);
      switchTab("party");el.partyGrid.children[0].click();
      return state.party[0].hp;
    }
    function battle(seed,speed=1,policy="never"){
      setSeed(seed);
      state.speed=speed;
      el.btnStartBattle.click();
      let ticks=0, armed=false, use=null, pulses=0;const death=[];
      const trait=getBiomeTrait();
      const hero=state.party[0];
      const meal=state.bag.find(x=>x.isDish&&!x.isSpoiled&&(x.healPct||x.partyHealPct));
      const readRisk=()=>hero.hp>0&&trait.hazardInterval&&state.enemies.some(e=>e.hp>0)
        &&(policy==="warning"?String(notice()).includes("쓰러짐 주의"):
          hero.hp<=Math.max(2,Math.round(hero.maxHp*trait.hazardPct)));
      while(state.phase==="battle"&&ticks++<10000){
        if(typeof refreshHazardNotice==="function")refreshHazardNotice();
        const before=hero.hp;
        if(!use&&meal&&hero.fullness===0&&before>0){
          const remaining=trait.hazardInterval-state.biomeTickClock;
          if((policy==="warning"||policy==="oracle")&&readRisk()&&remaining<=.8){
            use={before,after:feedViaPartyCard(meal),remaining,name:meal.baseDishName,clock:state.biomeTickClock,ticks};
          }else if(policy==="early"&&before/hero.maxHp<=.3){
            use={before,after:feedViaPartyCard(meal),remaining,name:meal.baseDishName,clock:state.biomeTickClock,ticks};
          }
        }
        const oldClock=state.biomeTickClock, justBefore=hero.hp;
        combatStep(1/30);
        if(state.biomeTickClock<oldClock){
          pulses++;
          if(justBefore>0&&hero.hp<=0&&justBefore<=Math.max(2,Math.round(hero.maxHp*trait.hazardPct)))death.push([ticks,justBefore]);
        }
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      const phase=state.phase, drops=state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,!!d.isPrime]);
      const after=details();
      if(phase==="transition")testSettle();
      return {phase,ticks,use,pulses,death,drops,after,settled:details(),next:Math.random()};
    }
    function nativeRoute(biome,seed,policy,speed=1,coaching=true){
      initialize(biome,seed);
      const out=[];
      for(let floor=1;floor<=9;floor++){
        if(state.stage!==floor||state.phase!=="prep")throw Error("incorrect camp");
        if(coaching&&floor>1){
          preserveEmergencyMeal();
          // Regular raw meals keep progression plausible; preserve one healthy dish and its fullness.
          if(!state.bag.some(x=>x.isDish&&!x.isSpoiled&&x.healPct)){
            const attack=state.bag.find(x=>!x.isSpoiled&&!x.isDish&&x.atk>=7&&x.qty===1&&x.freshness===1);
            if(attack)feedViaPartyCard(attack);
          }
        }
        const before=details();
        const bout=battle((seed+Math.imul(floor,2654435761))>>>0,speed,policy);
        out.push({floor,before,bout});
        if(bout.phase!=="transition")break;
      }
      return out;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("heat countdown matches frame-driven game time and exact lethal threshold",()=>{
    const g=boot();
    const r=g.read(`(() => {
      camp(4,"magmariver"); el.btnStartBattle.click();
      const a=uiFrame(1000);
      state.biomeTickClock=3.55;state.party[0].hp=6;
      const b=uiFrame(1050);
      state.party[0].hp=7;
      const c=uiFrame(1050);
      return {a,b,c,hazard: getHazardDamage(state.party[0],getBiomeTrait())};
    })()`);
    assert.match(r.a.notice,/화상까지 전투 4\.0초/);
    assert.match(r.b.notice,/화상까지 전투 0\.4초.+바르도/);
    assert.equal(r.b.danger,true);
    assert.equal(r.c.danger,false);
    assert.equal(r.hazard,6);
  });

  test("poison immunity and fallen hunters are never marked as at risk",()=>{
    const g=boot();
    const r=g.read(`(() => {
      camp(4,"sulfurbadlands");
      const first=material("sulfur_flank");
      for(let i=0;i<4;i++)decayIngredientFreshness();
      Math.random=()=>.1;feedViaPartyCard(first);
      state.party[0].hp=1;
      const arin=instantiateHunter("arin",0,1),kain=instantiateHunter("kain",1,0);
      arin.hp=1;kain.hp=0;state.party.push(arin,kain);
      el.btnStartBattle.click();
      state.biomeTickClock=4.8;
      const a=uiFrame(1000);
      arin.hp=0;const b=uiFrame(1000);
      return {a,b,immune:hasPassive(state.party[0],"antibody")};
    })()`);
    assert.equal(r.immune,true);
    assert.match(r.a.notice,/독기까지 전투 0\.2초.+아린/);
    assert.doesNotMatch(r.a.notice,/바르도|카인/);
    assert.match(r.b.notice,/생존 헌터 모두 독 면역/);
    assert.equal(r.b.danger,false);
  });

  test("new floor and battle-end hide notice, reinforcement does not restart existing hazard time",()=>{
    const g=boot();
    const r=g.read(`(() => {
      camp(10,"magmariver");state.speed=3;el.btnStartBattle.click();
      state.biomeTickClock=3.75;
      const initial=uiFrame(1000);
      for(const e of state.enemies)e.hp=0;
      const reinforcement=uiFrame(1010);
      const current=[state.subWave,state.biomeTickClock], next=uiFrame(1020);
      state.phase="transition";const hide=uiFrame(1030);
      camp(11,"saltflats");el.btnStartBattle.click();
      const noHazard=uiFrame(1040);
      return {initial,reinforcement,current,next,hide,noHazard};
    })()`);
    assert.match(r.initial.notice,/0\.3초/);
    assert.equal(r.reinforcement.notice,r.initial.notice);
    assert.deepEqual(r.current,[2,3.75]);
    assert.match(r.next.notice,/0\.3초/);
    assert.equal(r.hide.notice,null);
    assert.equal(r.noHazard.notice,null);
  });

  test("actual frame triggers damage without changing RNG or granting phantom immunity",()=>{
    const g=boot();const r=g.read(`(() => {
      camp(4,"magmariver");el.btnStartBattle.click();state.party[0].hp=7;
      state.biomeTickClock=3.95;uiFrame(1000);
      Math.random=()=>{throw Error("hazard HUD unexpectedly used RNG");};
      const first=uiFrame(1050);
      const previous=state.party[0].hp;
      const clock=state.biomeTickClock;
      const two=uiFrame(1080),after=state.party[0].hp;
      return {first,previous,clock,two,after};
    })()`);
    // A binary float/clock step may defer the crossing by one frame, but only one pulse occurs.
    assert.equal(r.after,1);
    assert.ok(r.previous===7||r.previous===1);
    assert.match(r.two.notice,/4\.0초.+바르도/);
    assert.equal(r.two.danger,true);
  });
}
