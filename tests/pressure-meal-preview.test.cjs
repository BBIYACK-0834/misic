const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map(), bootThird = null, bootThirdDraw = 5) {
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
  run(bootThird === null ? "Math.random = () => 0.9" :
    `{ let draw=0; Math.random=()=>draw++===${bootThirdDraw}?${bootThird}:.9; }`);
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
    function startCaldera() {
      Math.random=()=>1.1/Object.keys(BIOMES).length;
      startNewRun();
      if(state.biomeId!=="caldera") throw Error("Caldera expected");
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
    function seat(id) {
      renderFullCourseTab();
      const j=FULL_COURSE_SLOTS.findIndex(s=>s.id===id);
      el.courseGrid.children[j].click();
      return !!state.fullCourse[id];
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
    function setMenu(floor,hero,region="caldera",prime=true){
      startInBiome(region);
      if(hero!=="bardo"){
        state.gold=25;state.shopCandidates=[hero,"luna","arin"];
        if(!choose(hero))throw Error("couldn't recruit");
        state.party=state.party.filter(p=>p.id===hero); // sample isolated hunter
      }
      camp(floor,region);
      for(const k of ["onsen_yolk","ember_husk"]){
        addIngredientToBag(k,prime);
        addToPot(state.bag.find(i=>i.baseId===k).uid);
      }
      cookNow();
      const dish=state.bag.find(i=>i.augment?.id==="aug_pressure");
      if(!dish)throw Error("expected cooked carpaccio");
      return dish;
    }
    function previews(dish,hero){
      state.selectedBagUid=dish.uid;renderDeck();
      return {party:el.partyGrid.children[0].innerHTML, bag:document.getElementById("detail-feed-btns").children.at(-1).textContent,
        check:typeof getPressureMealPreview === "function"? getPressureMealPreview(hero,dish):""};
    }
    function row(p) {
      return {id:p.id,hp:p.hp,maxHp:p.maxHp,atk:p.atk,fullness:p.fullness,foodHp:p.foodHp,pressure:getPassiveStacks(p,"aug_pressure")};
    }
    function openingHit(seed){
      setSeed(seed);beginBattle();
      for(let i=0;state.phase==="battle"&&i<540;i++){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid coordinates");
        const hit=state.battleStats[state.party[0].id]?.dmg;
        if(hit>0)return [hit,i,state.party[0].hp,state.party[0].maxHp];
      }
      return null;
    }
    function choice(floor,seed,hero,prime=true,biome="caldera",full=false){
      const dish=setMenu(floor,hero,biome,prime), p=state.party[0];
      const before=row(p), info=previews(dish,p).check, sale=getSellPrice(dish);
      feedMember(hero,dish.uid);
      const after=row(p), dmg=openingHit(seed);
      let battle=null;
      if(full){
        let frames=0;
        while(state.phase==="battle"&&frames++<5400){
          stepCombat(1/30);
          if(![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid positions");
          state.slashEffects.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.hitSparks.length=0;
        }
        battle={phase:state.phase,frames, party:state.party.map(row),gold:state.gold,drops:state.groundDrops.map(d=>[d.ingId,d.isPrime])};
      }
      return {before,after,dmg,info,sale,battle};
    }
  `);
  return {run,read:(code)=>JSON.parse(run("JSON.stringify("+code+")"))};
}
module.exports={boot};

if(require.main===module){
  test("actual 11F three-star carpaccio previews different immediate pressure for fully healthy Bardo and Kain",()=>{
    const g=boot();
    const b=g.read('choice(11,123,"bardo")'),k=g.read('choice(11,123,"kain")');
    assert.match(b.info,/\+0% → \+12%.*195\/236/);
    assert.match(k.info,/\+0% → \+0%.*110\/151/);
    assert.equal(b.after.hp,195);assert.equal(k.after.hp,110);
    assert.equal(b.after.maxHp,236);assert.equal(k.after.maxHp,151);
    assert.ok(b.dmg[0]>0&&k.dmg[0]>0);
  });
  test("actual 8F dish can turn an existing buff off, and exact 80 percent keeps it on",()=>{
    const g=boot();
    g.run('const d=setMenu(8,"kain"); const p=state.party[0]; addOrStackPassive(p,d.augment);');
    assert.match(g.run('previews(d,p).check'),/\+12% → \+0%/);
    g.run('p.maxHp=120;p.hp=120;');
    assert.match(g.run('previews(d,p).check'),/\+12% → \+24%.*120\/150/);
    g.run('p.hp=119;');
    assert.match(g.run('previews(d,p).check'),/\+12% → \+0%/);
  });
  test("party and bag agree on the existing Mina self-heal order and Bram's +18 max HP",()=>{
    const g=boot();
    const p=g.read('(() => {const d=setMenu(11,"mina","sapforest");const p=state.party[0];p.hp=115;const text=previews(d,p);feedMember("mina",d.uid);return {text,after:row(p)};})()');
    assert.match(p.text.check,/\+0% → \+0%.*132\/187/);
    assert.ok(p.text.party.includes(p.text.check)&&p.text.bag.includes(p.text.check));
    assert.equal(p.after.hp,132);assert.equal(p.after.maxHp,187);
    const bram=g.read('choice(11,837,"bram")');
    assert.match(bram.info,/170\/229/);
    assert.equal(bram.after.maxHp,229);
  });
  test("full, fallen, ordinary and spoiled meals do not expose a pressure prediction; start battle removes prep hint",()=>{
    const g=boot();
    g.run('const d=setMenu(3,"bardo");const p=state.party[0];previews(d,p);');
    assert.match(g.run('el.partyGrid.children[0].innerHTML'),/급여 직후/);
    assert.equal(g.run('p.fullness=1; getPressureMealPreview(p,d)'),"");
    assert.equal(g.run('p.fullness=0; p.hp=0; getPressureMealPreview(p,d)'),"");
    assert.equal(g.run('p.hp=p.maxHp; getPressureMealPreview(p,{...d,augment:null})'),"");
    assert.equal(g.run('getPressureMealPreview(p,{...d,isSpoiled:true})'),"");
    g.run('beginBattle();');
    assert.doesNotMatch(g.run('el.partyGrid.children[0].innerHTML'),/급여 직후/);
    assert.doesNotMatch(g.run('document.getElementById("detail-feed-btns").children.at(-1).textContent'),/급여 직후/);
  });
  test("at the 45G hiring boundary the same plate is a tradeoff, not a free stat refresh",()=>{
    const g=boot();
    g.run('const d=setMenu(1,"bardo", "caldera", false);state.gold=25;state.shopCandidates=["kain","serin","bram"];if(!choose("kain"))throw Error("paid second hunter missing");state.gold=10;');
    assert.match(g.run('previews(d,state.party[0]).check'),/급여 직후/);
    assert.equal(g.run('getSellPrice(d)'),38);
    g.run('state.gold=10;sellItem(d.uid);');
    assert.equal(g.run('state.gold'),48);
    assert.equal(g.run('getNextRecruitCost()'),45);
    assert.equal(g.run('choose("serin")'),true);
    assert.equal(g.run('state.gold'),3);
    assert.equal(g.run('state.bag.some(i=>i.uid===d.uid)'),false);
  });
}
