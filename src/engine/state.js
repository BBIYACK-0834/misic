// Game State, Persistence, Bag Stacking, Freshness & Party Helpers

const STORAGE_CODEX_KEY = "gourmet_rogue_codex_v5";
const STORAGE_RESONANCE_KEY = "gourmet_rogue_resonance_v5";
const STORAGE_COURSE_KEY = "gourmet_rogue_course_v5";
const STORAGE_RUN_KEY = "gourmet_rogue_run_v6";
const STORAGE_MODE_RUN_KEY = "gourmet_rogue_mode_prep_v7";

const MAX_BAG_SLOTS = 8;
const MAX_FULLNESS = 2;
const MAX_PARTY_SIZE = 5;
const MIN_EATEN_FOR_INHERIT = 3;
const CLASSIC_MAX_FLOOR = 200;

// 2x3 (6-slot) Player Formation Grid
const GRID_COLS = [125, 265];
const GRID_ROWS = [194, 240, 286];

function cellToPos(col, row) {
  return { x: GRID_COLS[col], y: GRID_ROWS[row] };
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return fallback;
}

const state = {
  mode: "classic",
  stage: 1,
  maxStages: CLASSIC_MAX_FLOOR,
  autoAdvance: false,
  subWave: 1,
  maxSubWaves: 1,
  dropsThisStage: 0,
  gold: 15,
  cooksLeftThisStage: 1,
  freeRerollAvailable: false,
  visitedEvents: new Set(),
  biomeTransitionDone: new Set(),
  recentBiomes: [],
  shopCandidates: [],
  biomeId: "saltflats",
  speed: 1,
  phase: "prep",
  // Before a mode has been parked, keep the existing single-run load behavior.
  modeParkingEnabled: false,
  parkedModePreps: {},
  prepAutoTimer: null,
  activeTab: "party",
  selectedHunterId: null,
  party: [],
  enemies: [],
  groundDrops: [],
  projectiles: [],
  slashEffects: [],
  hitSparks: [],
  floatTexts: [],
  bag: [],
  selectedBagUid: null,
  potUids: [null, null],
  discoveredDishes: new Set(loadJSON(STORAGE_CODEX_KEY, [])),
  discoveredResonances: new Set(loadJSON(STORAGE_RESONANCE_KEY, [])),
  fullCourse: loadJSON(STORAGE_COURSE_KEY, {}),
  battleStats: {},
  uidCounter: 1,
  fallenCount: 0,
  biomeTickClock: 0,
  shake: 0,
  lastTime: 0,
  animClock: 0,
};

const canvas = document.getElementById("battle-canvas");
const ctx = canvas.getContext("2d");

const el = {
  btnMode: document.getElementById("btn-mode"),
  btnAuto: document.getElementById("btn-auto"),
  hudBiome: document.getElementById("hud-biome"),
  hudWave: document.getElementById("hud-wave"),
  hudGold: document.getElementById("hud-gold"),
  hudStatus: document.getElementById("hud-status"),
  waveProgressFill: document.getElementById("wave-progress-fill"),
  prepBar: document.getElementById("prep-bar"),
  prepMsg: document.getElementById("prep-msg"),
  btnStartBattle: document.getElementById("btn-start-battle"),
  btnSpeed: document.getElementById("btn-speed"),
  btnSound: document.getElementById("btn-sound"),
  btnReset: document.getElementById("btn-reset"),
  tabBtnBag: document.getElementById("tab-btn-bag"),
  partyCountBadge: document.getElementById("party-count-badge"),
  bagCountBadge: document.getElementById("bag-count-badge"),
  cookLeftBadge: document.getElementById("cook-left-badge"),
  shopCostBadge: document.getElementById("shop-cost-badge"),
  codexCountBadge: document.getElementById("codex-count-badge"),
  courseCountBadge: document.getElementById("course-count-badge"),
  dpsPanel: document.getElementById("dps-panel"),
  dpsRows: document.getElementById("dps-rows"),
  logTicker: document.getElementById("log-ticker"),
  partyGrid: document.getElementById("party-grid"),
  formationControls: document.getElementById("formation-controls"),
  quickFeedList: document.getElementById("quick-feed-list"),
  invGrid: document.getElementById("inv-grid"),
  bagDetailPanel: document.getElementById("bag-detail-panel"),
  cookIngGrid: document.getElementById("cook-ing-grid"),
  potTitle: document.getElementById("pot-title"),
  potSlot0: document.getElementById("pot-slot-0"),
  potSlot1: document.getElementById("pot-slot-1"),
  potResultBox: document.getElementById("pot-result-box"),
  btnCookNow: document.getElementById("btn-cook-now"),
  recipeList: document.getElementById("recipe-list"),
  shopCostHint: document.getElementById("shop-cost-hint"),
  shopCards: document.getElementById("shop-cards"),
  btnShopReroll: document.getElementById("btn-shop-reroll"),
  codexGrid: document.getElementById("codex-grid"),
  biomeNextHint: document.getElementById("biome-next-hint"),
  setBonuses: document.getElementById("set-bonuses"),
  courseGrid: document.getElementById("course-grid"),
  biomeModal: document.getElementById("biome-modal"),
  biomeChoiceCards: document.getElementById("biome-choice-cards"),
  inheritModal: document.getElementById("inherit-modal"),
  inheritTitle: document.getElementById("inherit-title"),
  inheritList: document.getElementById("inherit-list"),
  btnCancelInherit: document.getElementById("btn-cancel-inherit"),
  eventModal: document.getElementById("event-modal"),
  eventTag: document.getElementById("event-tag"),
  eventIcon: document.getElementById("event-icon"),
  eventTitle: document.getElementById("event-title"),
  eventDesc: document.getElementById("event-desc"),
  eventBagPreview: document.getElementById("event-bag-preview"),
  eventChoices: document.getElementById("event-choices"),
  eventOutcome: document.getElementById("event-outcome"),
  eventOutcomeText: document.getElementById("event-outcome-text"),
  btnEventContinue: document.getElementById("btn-event-continue"),
  endModal: document.getElementById("end-modal"),
  endIcon: document.getElementById("end-icon"),
  endTitle: document.getElementById("end-title"),
  endDesc: document.getElementById("end-desc"),
  endStats: document.getElementById("end-stats"),
  btnModalReset: document.getElementById("btn-modal-reset"),
};

function getCourseFilledCount() {
  return Object.keys(state.fullCourse).filter((k) => !!state.fullCourse[k]).length;
}

function getNextRecruitCost() {
  if (state.party.length >= MAX_PARTY_SIZE) return null;
  return RECRUIT_COSTS[state.party.length] || 100;
}

function getBiomeTrait() {
  return (BIOMES[state.biomeId] && BIOMES[state.biomeId].trait) || {};
}

function isFermentPeak(item) {
  if (!item || item.isSpoiled || item.freshness !== 1) return false;
  if (item.isDish) return !!item.isAgingDish;
  return item.cat === "ferment";
}

function getSellPrice(item) {
  if (item.isSpoiled) return 0;
  const sellMult = getBiomeTrait().sellMult || 1;
  if (item.isDish) {
    const baseDishPrice = item.sellPrice || 32;
    if (item.isPermanent) return Math.round(baseDishPrice * sellMult);
    if (isFermentPeak(item)) return Math.round(baseDishPrice * 1.6 * sellMult);
    if (item.freshness <= 1) return Math.max(8, Math.round(baseDishPrice * 0.55 * sellMult));
    if (item.freshness === 2) return Math.round(baseDishPrice * 0.85 * sellMult);
    return Math.round(baseDishPrice * sellMult);
  }
  const base = item.sellPriceBase || INGREDIENTS[item.baseId]?.basePrice || 16;
  if (isFermentPeak(item)) return Math.round(base * 1.8 * sellMult);
  if (item.freshness <= 1) return Math.max(4, Math.round(base * 0.5 * sellMult));
  if (item.freshness === 2) return Math.round(base * 0.8 * sellMult);
  return Math.round(base * sellMult);
}

function clearActiveRunState() {
  try {
    if (state.modeParkingEnabled) {
      // Keep a v7 terminal marker instead of falling back to a stale v6 active run.
      localStorage.setItem(STORAGE_MODE_RUN_KEY, JSON.stringify({
        mode: state.mode,
        modeParkingEnabled: true,
        parkedModePreps: state.parkedModePreps,
      }));
    } else {
      localStorage.removeItem(STORAGE_RUN_KEY);
    }
    return true;
  } catch (_) {
    return false;
  }
}

function getRunSnapshot(includeModePrep = state.modeParkingEnabled) {
  const s = {
    mode: state.mode,
    stage: state.stage,
    gold: state.gold,
    autoAdvance: state.autoAdvance,
    cooksLeftThisStage: state.cooksLeftThisStage,
    freeRerollAvailable: state.freeRerollAvailable,
    visitedEvents: [...state.visitedEvents],
    biomeTransitionDone: [...state.biomeTransitionDone],
    recentBiomes: state.recentBiomes,
    shopCandidates: state.shopCandidates,
    biomeId: state.biomeId,
    party: state.party,
    bag: state.bag,
    uidCounter: state.uidCounter,
    fallenCount: state.fallenCount,
  };
  if (state.phase === "prep" && includeModePrep) {
    s.modePrep = {
      enemies: state.enemies,
      selectedBagUid: state.selectedBagUid,
      selectedHunterId: state.selectedHunterId,
      potUids: state.potUids,
    };
  }
  return s;
}

function saveRunState() {
  if (state.phase === "ended") return clearActiveRunState();
  try {
    const s = getRunSnapshot();
    if (state.modeParkingEnabled) {
      s.modeParkingEnabled = true;
      s.parkedModePreps = state.parkedModePreps;
    }
    localStorage.setItem(state.modeParkingEnabled ? STORAGE_MODE_RUN_KEY : STORAGE_RUN_KEY, JSON.stringify(s));
    return true;
  } catch (_) {
    return false;
  }
}

function isValidRunSnapshot(s) {
  return !!s && (!s.mode || ["classic", "endless"].includes(s.mode))
    && Number.isInteger(s.stage) && s.stage > 0
    && (s.mode === "endless" || s.stage <= CLASSIC_MAX_FLOOR)
    && BIOMES[s.biomeId] && Array.isArray(s.party) && s.party.length > 0
    && s.party.every((p) => HUNTER_POOL[p?.id] && Number.isFinite(p.hp) && Number.isFinite(p.maxHp))
    && (s.bag === undefined || Array.isArray(s.bag));
}

function isValidModePrep(s) {
  return isValidRunSnapshot(s) && ["classic", "endless"].includes(s.mode)
    && s.party.every((p) => p.hp > 0)
    && Array.isArray(s.modePrep?.enemies)
    && s.modePrep.enemies.length > 0 && s.modePrep.enemies.every((e) =>
      e && Number.isFinite(e.hp) && e.hp > 0 && Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.atb))
    && Array.isArray(s.modePrep.potUids) && s.modePrep.potUids.length === 2;
}

function loadRunState(saved = undefined) {
  let s = saved;
  if (saved === undefined) {
    const modeSave = loadJSON(STORAGE_MODE_RUN_KEY, null);
    if (modeSave?.modeParkingEnabled === true && ["classic", "endless"].includes(modeSave.mode)) {
      s = modeSave;
      state.modeParkingEnabled = true;
      state.mode = s.mode;
      const other = state.mode === "classic" ? "endless" : "classic";
      const parked = s.parkedModePreps?.[other];
      if (parked?.mode === other && isValidModePrep(parked)) state.parkedModePreps[other] = parked;
    } else {
      s = loadJSON(STORAGE_RUN_KEY, null);
    }
  }
  if (!isValidRunSnapshot(s)) return null;
  state.mode = s.mode || "classic";
  state.maxStages = state.mode === "classic" ? CLASSIC_MAX_FLOOR : 9999;
  state.stage = s.stage;
  state.gold = s.gold ?? 15;
  state.autoAdvance = !!s.autoAdvance;
  state.cooksLeftThisStage = s.cooksLeftThisStage ?? 1;
  state.freeRerollAvailable = !!s.freeRerollAvailable;
  state.visitedEvents = new Set(s.visitedEvents || []);
  state.biomeTransitionDone = new Set(s.biomeTransitionDone || []);
  state.recentBiomes = Array.isArray(s.recentBiomes) ? s.recentBiomes : [];
  state.shopCandidates = s.shopCandidates || [];
  state.biomeId = s.biomeId;
  state.party = s.party;
  state.bag = (s.bag || []).map((item) => {
    if (item.isDish && item.isPermanent === undefined) {
      return { ...item, isPermanent: item.freshness === 99 };
    }
    return item;
  });
  state.uidCounter = s.uidCounter || 100;
  state.fallenCount = s.fallenCount || 0;
  return s;
}

function instantiateHunter(id, gridCol = 1, gridRow = 1, paidCost = 25) {
  const tpl = HUNTER_POOL[id];
  const filled = getCourseFilledCount();
  const atkMult = filled >= 2 ? 1.15 : 1;
  const hpMult = filled >= 8 ? 1.25 : 1;
  const spdMult = filled >= 8 ? 1.15 : 1;
  const maxHp = Math.round(tpl.hp * hpMult);
  const pos = cellToPos(gridCol, gridRow);
  return {
    ...tpl,
    gridCol,
    gridRow,
    paidCost,
    x: pos.x,
    y: pos.y,
    hp: maxHp,
    maxHp,
    atk: Math.round(tpl.atk * atkMult),
    spd: +(tpl.spd * spdMult).toFixed(2),
    crit: 0.05,
    hitCount: 0,
    foodHp: 0,
    foodAtk: 0,
    foodDef: 0,
    foodSpd: 0,
    foodCrit: 0,
    attackRange: tpl.rangeType === "melee" ? 76 : 330,
    moveSpeed: tpl.rangeType === "melee" ? 135 : 115,
    atb: 60,
    swingT: 0,
    recoil: 0,
    hitFlash: 0,
    isWalking: false,
    walkPhase: Math.random() * 6,
    upsetStomach: false,
    fullness: 0,
    passives: [],
    eaten: 0,
  };
}

function snapPartyToGrid() {
  state.party.forEach((p) => {
    const col = Math.min(GRID_COLS.length - 1, Math.max(0, p.gridCol ?? 1));
    const row = Math.min(GRID_ROWS.length - 1, Math.max(0, p.gridRow ?? 1));
    p.gridCol = col;
    p.gridRow = row;
    const pos = cellToPos(col, row);
    p.x = pos.x;
    p.y = pos.y;
    p.isWalking = false;
  });
}

function findEmptyGridCell(preferFront) {
  const cols = preferFront ? [1, 0] : [0, 1];
  const rows = [1, 0, 2];
  for (const c of cols) {
    for (const r of rows) {
      if (!state.party.some((p) => p.gridCol === c && p.gridRow === r)) {
        return { col: c, row: r };
      }
    }
  }
  return { col: 0, row: 0 };
}

function getPassive(u, id) {
  return u.passives ? u.passives.find((p) => p.id === id) : null;
}

function hasPassive(u, id) {
  return !!getPassive(u, id);
}

function getPassiveStacks(u, id) {
  const p = getPassive(u, id);
  return p ? p.stacks || 1 : 0;
}

function addOrStackPassive(u, passiveObj) {
  if (!u.passives) u.passives = [];
  const existing = u.passives.find((p) => p.id === passiveObj.id);
  if (existing) {
    existing.stacks = (existing.stacks || 1) + (passiveObj.stacks || 1);
  } else {
    u.passives.push({ ...passiveObj, stacks: passiveObj.stacks || 1 });
  }
}

function setLog(msg) {
  el.logTicker.textContent = msg;
}

function pulseBagTab() {
  el.tabBtnBag.classList.remove("pulse");
  void el.tabBtnBag.offsetWidth;
  el.tabBtnBag.classList.add("pulse");
}

function getStackKey(item) {
  if (item.isSpoiled) return `spoiled|${item.baseId || item.baseDishName || item.name}`;
  return item.isDish
    ? `dish|${item.name}|${item.qualityLabel || ""}|${item.isPermanent ? "INF" : item.freshness}|${item.tierLv || 1}`
    : `raw|${item.baseId}|${item.freshness}|${item.tierLv || 1}|${item.isPrime ? "P" : "N"}`;
}

function convertToSpoiled(item) {
  item.isSpoiled = true;
  item.freshness = 0;
  item.icon = "🤢";
  if (!item.name.startsWith("상한 ")) item.name = `상한 ${item.name}`;
  item.desc = "판매·폐기 불가! 먹으면 도박(포만1): 40% 독항체 각성(HP+28, 방어+4) vs 60% 배탈!";
}

function normalizeBagStacks() {
  const map = new Map();
  const merged = [];
  for (const item of state.bag) {
    if (item.qty <= 0) continue;
    const key = getStackKey(item);
    if (map.has(key)) map.get(key).qty += item.qty;
    else {
      map.set(key, item);
      merged.push(item);
    }
  }
  state.bag = merged;
  if (!state.bag.some((x) => x.uid === state.selectedBagUid)) {
    state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
  }
}

function getFloorTierMult(floor = state.stage) {
  return 1 + Math.floor((floor - 1) / 10) * 0.35;
}

function addIngredientToBag(ingId, isPrime = false) {
  const base = INGREDIENTS[ingId];
  if (!base) return;
  const hasNav = state.party.some((p) => p.humanType === "marco");
  const courseBonus = getCourseFilledCount() >= 6 ? 1 : 0;
  const fresh = base.shelfLife + (hasNav ? 1 : 0) + courseBonus + (isPrime ? 1 : 0) + (getBiomeTrait().bonusFresh || 0);
  const tierMult = getFloorTierMult();
  const tierLv = 1 + Math.floor((state.stage - 1) / 10);
  const primeMult = isPrime ? 1.35 : 1;

  const existing = state.bag.find(
    (x) =>
      !x.isDish &&
      !x.isSpoiled &&
      x.baseId === base.id &&
      x.freshness === fresh &&
      (x.tierLv || 1) === tierLv &&
      !!x.isPrime === !!isPrime
  );
  if (existing) {
    existing.qty += 1;
  } else {
    if (state.bag.length >= MAX_BAG_SLOTS) {
      const autoGold = Math.round(base.basePrice * tierMult * primeMult * 0.5);
      state.gold += autoGold;
      setLog(`🎒 가방(8칸)이 가득 차 [${isPrime ? "✨특상 " : ""}${base.name}] 자동 처분(+${autoGold}G)!`);
      updateHud();
      return;
    }
    const scalePos = (val) => (val > 0 ? Math.round(val * tierMult * primeMult) : Math.round(val * tierMult));
    const hp = scalePos(base.hp);
    const atk = scalePos(base.atk);
    const def = scalePos(base.def);
    const primeLabel = isPrime ? "✨특상 " : "";
    const tierLabel = tierLv > 1 ? `Lv.${tierLv} ` : "";
    state.bag.push({
      uid: state.uidCounter++,
      qty: 1,
      tierLv,
      isPrime: !!isPrime,
      isDish: false,
      isSpoiled: false,
      baseId: base.id,
      cat: base.cat,
      name: `${tierLabel}${primeLabel}${base.name}`,
      icon: base.icon,
      hp,
      atk,
      def,
      spdDelta: base.spdDelta || 0,
      critDelta: base.critDelta || 0,
      sellPriceBase: Math.round(base.basePrice * tierMult * primeMult),
      freshness: fresh,
      passive: null,
      desc: isPrime ? `${base.desc} [✨특상: 스탯·판매가 ×1.35, 유통기한+1]` : base.desc,
    });
  }
  pulseBagTab();
  renderDeck();
}

function addDishToBag(recipe, qualityMult, qualityLabel, tierMult = 1) {
  const sellPrice = Math.round((recipe.basePrice || 34) * qualityMult * tierMult);
  const fullName = `${qualityLabel} ${recipe.name}`.trim();
  const isPermanent = recipe.shelfLife == null;
  const hasNav = state.party.some((p) => p.humanType === "marco");
  const freshness = isPermanent ? 99 : recipe.shelfLife + (hasNav ? 1 : 0);
  const isAgingDish = recipe.preserveType === "aging";
  const preserveType = recipe.preserveType || (isPermanent ? "permanent" : "warm");

  const existing = state.bag.find(
    (x) =>
      x.isDish &&
      !x.isSpoiled &&
      x.name === fullName &&
      !!x.isPermanent === isPermanent &&
      x.freshness === freshness
  );
  if (existing) {
    existing.qty += 1;
    return existing.uid;
  }
  const healPct = recipe.healPct ? +(recipe.healPct * qualityMult).toFixed(2) : 0;
  const partyHealPct = recipe.partyHealPct ? +(recipe.partyHealPct * qualityMult).toFixed(2) : 0;
  const healTag = partyHealPct > 0
    ? ` · 💚파티 즉시 회복 ${Math.round(partyHealPct * 100)}%`
    : healPct > 0
    ? ` · 💚즉시 회복 ${Math.round(healPct * 100)}%`
    : "";
  const preserveTag = isPermanent ? "♾️영구 보존" : isAgingDish ? `✨숙성 ⏳${freshness}` : `⏳${freshness}턴`;
  const newUid = state.uidCounter++;
  state.bag.push({
    uid: newUid,
    qty: 1,
    isDish: true,
    isSpoiled: false,
    isPermanent,
    isAgingDish,
    preserveType,
    cat: "dish",
    name: fullName,
    baseDishName: recipe.name,
    qualityLabel,
    icon: recipe.icon,
    hp: Math.round((recipe.hp || 0) * qualityMult * tierMult),
    atk: Math.round((recipe.atk || 0) * qualityMult * tierMult),
    def: Math.round((recipe.def || 0) * qualityMult * tierMult),
    spdDelta: +((recipe.spdDelta || 0) * qualityMult).toFixed(2),
    critDelta: +((recipe.critDelta || 0) * qualityMult).toFixed(3),
    healPct,
    partyHealPct,
    sellPrice,
    freshness,
    augment: recipe.augment ? { ...recipe.augment, stacks: 1 } : null,
    desc: `${recipe.desc}${healTag} (${preserveTag} · 품질 ${qualityLabel}, 기본가 ${sellPrice}G)`,
  });
  return newUid;
}

function consumeOneFromStack(uid) {
  const idx = state.bag.findIndex((x) => x.uid === uid);
  if (idx === -1) return null;
  const item = state.bag[idx];
  item.qty -= 1;
  if (item.qty <= 0) state.bag.splice(idx, 1);
  return item;
}

function removeRandomOneFromBag(rawOnly = false) {
  const cands = rawOnly ? state.bag.filter((x) => !x.isDish && !x.isSpoiled) : state.bag;
  if (cands.length === 0) return null;
  const pick = cands[Math.floor(Math.random() * cands.length)];
  consumeOneFromStack(pick.uid);
  return pick;
}

function decayIngredientFreshness() {
  const trait = getBiomeTrait();
  if ((trait.freezeChance || 0) > 0 && Math.random() < trait.freezeChance) {
    setLog(`❄️ [${trait.label}] 냉기 덕분에 가방 음식의 유통기한이 유지되었습니다!`);
    return;
  }
  const spoiled = [];
  state.bag.forEach((item) => {
    if (item.isPermanent || item.isSpoiled) return;
    item.freshness -= 1;
    if (item.freshness <= 0) {
      convertToSpoiled(item);
      spoiled.push(`${item.name}×${item.qty}`);
    }
  });
  normalizeBagStacks();
  if (spoiled.length > 0) {
    sfx.play("rot");
    setLog(`🤢 유통기한 만료! [${spoiled.join(", ")}]이(가) 상한 음식(저주 슬롯)으로 변했습니다!`);
  }
}
