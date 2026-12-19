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
    function setSavedCourse(count){
      state.fullCourse=Object.fromEntries(FULL_COURSE_SLOTS.slice(0,count).map(s=>[s.id,s.label]));
      localStorage.setItem(STORAGE_COURSE_KEY,JSON.stringify(state.fullCourse));
    }
    function readShop(){
      const offers=state.shopCandidates;
      return el.shopCards.children.map((node,i)=>{
        const html=node.innerHTML;
        const live=html.match(new RegExp("영입 기준 · HP ([0-9]+) / ATK ([0-9]+)<.*DEF ([0-9]+) / SPD ([0-9.]+)","s"));
        const template=!live&&html.match(new RegExp(" · HP ([0-9]+) / ATK ([0-9]+)"));
        return [offers[i],live?[+live[1],+live[2],+live[3],+live[4]]:null,
          template?[+template[1],+template[2]]:null];
      });
    }
    function clickHire(id){
      switchTab("shop");
      const i=state.shopCandidates.indexOf(id);
      if(i<0)throw Error("must use actually displayed hire candidate");
      const before=state.gold;
      el.shopCards.children[i].querySelector(".shop-buy-btn").click();
      const h=state.party.find(p=>p.id===id);
      if(!h)throw Error("actual hire was not purchased");
      return {
        id,stats:[h.maxHp,h.atk,h.def,h.spd],hp:h.hp,cost:before-state.gold,
        actualCell:[h.gridCol,h.gridRow],food:[h.foodHp,h.foodAtk,h.foodDef,h.foodSpd],
      };
    }
    function initialize(biome,seed,course){
      const index=Object.keys(BIOMES).indexOf(biome);
      setSavedCourse(course);
      setSeed(seed);
      const seeded=Math.random;
      let first=true;
      Math.random=()=>{if(first){first=false;return (index+.25)/Object.keys(BIOMES).length;}return seeded();};
      startNewRun();
      if(state.biomeId!==biome)throw Error("unexpected initial region");
      for(let i=2;i<=11;i++)state.visitedEvents.add(i);
      state.biomeTransitionDone.add(11);
    }
    function fight(seed){
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0;
      const firstDamage=[];
      const old=enemyAct;
      enemyAct=(e)=>{
        const start=state.party.map(p=>p.hp);
        old(e);
        if(!firstDamage.length){
          const p=state.party.findIndex((x,i)=>x.hp<start[i]);
          if(p>=0)firstDamage.push([ticks,state.party[p].id,start[p]-state.party[p].hp]);
        }
      };
      while(state.phase==="battle"&&ticks++<10000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      enemyAct=old;
      const phase=state.phase,drops=state.groundDrops.filter(x=>!x.collected).map(x=>[x.ingId,!!x.isPrime]),after=details();
      if(phase==="transition")testSettle();
      return {phase,ticks,firstDamage,drops,after,settled:details(),next:Math.random()};
    }
    function nativeRoute(zone,seed,course,policy){
      initialize(zone,seed,course);
      let purchase=null;
      const trail=[];
      for(let floor=1;floor<=9;floor++){
        if(state.phase!=="prep"||state.stage!==floor)throw Error("unexpected camp");
        const before=details();let offers=null,paid=null,sold=[];
        if(floor>1&&!purchase){
          while(state.gold<getNextRecruitCost()){
            const cheap=state.bag.filter(x=>!x.isSpoiled).sort((a,b)=>getSellPrice(a)-getSellPrice(b))[0];
            if(!cheap)break;
            sold.push([cheap.baseId,getSellPrice(cheap),!!cheap.isPrime]);
            sellInBag(cheap.uid);
          }
          if(state.gold>=getNextRecruitCost()){
            switchTab("shop");offers=readShop();
            const h=offers.map(x=>HUNTER_POOL[x[0]]);
            const score=t=>policy==="defense"?t.def:t.spd;
            const candidate=h.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
            paid=clickHire(candidate.id);
            purchase={floor,paid,sold,wallet:state.gold};
          }
        }
        const battle=fight((seed+Math.imul(floor,2654435761))>>>0);
        trail.push({floor,before,offers,paid,sold,battle});
        if(battle.phase!=="transition")break;
      }
      return {trail,purchase};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("shop shows the exact HP, ATK, DEF and SPD returned by every actual candidate purchase",()=>{
    const candidates=["bardo","mina","serin","kain","bram","arin","luna","marco"];
    for(const pieces of [0,1,2,7,8]){
      for(const id of candidates){
        const g=boot();const row=g.read(`(() => {
          setSavedCourse(${pieces});camp(4,"prismcavern");
          if("${id}"==="bardo")state.party=[instantiateHunter("arin",1,1)];
          state.gold=25;state.shopCandidates=["${id}"];renderShopTab();
          const shown=readShop()[0], paid=clickHire("${id}");
          return {shown,paid,left:state.gold,raw:HUNTER_POOL["${id}"]};
        })()`);
        const expected=[Math.round(row.raw.hp*(pieces>=8?1.25:1)),Math.round(row.raw.atk*(pieces>=2?1.15:1)),row.raw.def,+(row.raw.spd*(pieces>=8?1.15:1)).toFixed(2)];
        assert.deepEqual(row.shown,[id,expected,null]);
        assert.deepEqual(row.paid.stats,expected);
        assert.equal(row.paid.hp,expected[0]);
        assert.deepEqual([row.paid.cost,row.left,row.paid.food],[25,0,[0,0,0,0]]);
      }
    }
  });

  test("reopening a saved eight-piece collection shows the earned bonuses without using battle RNG",()=>{
    const save=new Map([["gourmet_rogue_course_v5",JSON.stringify(Object.fromEntries(["hors","soup","fish","meat","main","salad","dessert","drink"].map(x=>[x,x])))]]);
    const g=boot(save);const r=g.read(`(() => {
      state.shopCandidates=["arin","kain","luna"];
      const before=details();Math.random=()=>{throw Error("rendering recruits used RNG");};
      renderShopTab();
      return {shown:readShop(),unmodified:JSON.stringify(details())===JSON.stringify(before),cards:el.shopCards.children.map(x=>x.innerHTML)};
    })()`);
    assert.deepEqual(r.shown,[["arin",[225,21,8,1.15],null],["kain",[138,35,2,1.36],null],["luna",[145,30,2,1.56],null]]);
    assert.ok(r.unmodified);
    assert.ok(r.cards.every(c=>c.includes("계승과 지역 효과는 미포함")));
  });

  test("negative controls: quotes never include an existing hunter's meals, biome DEF or temporary damage",()=>{
    const g=boot();const r=g.read(`(() => {
      setSavedCourse(2);camp(5,"geysermarsh");
      state.party[0].foodAtk=102;state.party[0].hp=20;
      state.shopCandidates=["arin"];
      renderShopTab();
      const first=readShop()[0];
      state.biomeId="saltflats";renderShopTab();
      return [first,readShop()[0],getNextRecruitCost()];
    })()`);
    assert.deepEqual(r,[["arin",[180,21,8,1],null],["arin",[180,21,8,1],null],25]);
  });

  test("a full roster still omits purchase, and the separate inheritance price and tooltip are intact",()=>{
    const g=boot();const r=g.read(`(() => {
      state.party=["bardo","arin","kain","luna","bram"].map((id,i)=>instantiateHunter(id,i%2,Math.floor(i/2)));
      state.party[0].eaten=3;state.shopCandidates=["serin"];state.gold=100;
      renderShopTab();
      return [getNextRecruitCost(),el.shopCards.children[0].innerHTML];
    })()`);
    assert.equal(r[0],null);
    assert.match(r[1],/영입 기준 · HP/);
    assert.match(r[1],/20G 연쇄 계승/);
    assert.doesNotMatch(r[1],/shop-buy-btn/);
  });
}
