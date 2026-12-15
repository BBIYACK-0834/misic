// 구르메 파티 로그 — 3x3 수동 배치 + 다음 적 미리보기 + 위장(포만감) + 상시 요리(1회/스테이지) + 골드 영입 상점 + 상한 음식 저주

const STORAGE_CODEX_KEY = "gourmet_rogue_codex_v4";
const STORAGE_COURSE_KEY = "gourmet_rogue_course_v4";
const STORAGE_RUN_KEY = "gourmet_rogue_run_v4";

const MAX_BAG_SLOTS = 8;
const MAX_FULLNESS = 2;
const MAX_PARTY_SIZE = 5;
const MIN_EATEN_FOR_INHERIT = 3;
const CLASSIC_MAX_FLOOR = 200;
const RECRUIT_COSTS = [0, 25, 45, 70, 100];

// Chained Inheritance Resonance Combos! (Trigger when a hunter holds BOTH required legacy tags!)
const LEGACY_RESONANCES = [
  {
    id: "res_storm",
    req: ["leg_crit", "leg_swift"],
    isPrismatic: true,
    label: "⚡ [공명] 폭풍 대못연타 (치명타 45% ×2.4 & 공속+40%)",
  },
  {
    id: "res_nova",
    req: ["leg_burn", "leg_echo"],
    isPrismatic: true,
    label: "🌋 [공명] 초신성 폭발 (전체 광역 80% + 화염고정딜×2)",
  },
  {
    id: "res_fortress",
    req: ["leg_armor", "leg_regen"],
    isPrismatic: true,
    label: "🛡️ [공명] 불멸의 성채 (피격-40% & 방어×3 반사딜)",
  },
  {
    id: "res_tycoon",
    req: ["leg_gold", "leg_aura"],
    isPrismatic: true,
    label: "👑 [공명] 미식 황제 (처치 시 +8G & 파티 전체 회복)",
  },
];

const INGREDIENTS = {
  garara: { id: "garara", name: "갈라라 악어 고기", icon: "🥩", cat: "meat", hp: 32, atk: 5, def: 1, shelfLife: 3, basePrice: 16, desc: "육류 · 생식(포만1): HP +32, 공격 +5" },
  tiger: { id: "tiger", name: "바론 호랑이 등심", icon: "🍖", cat: "meat", hp: 18, atk: 7, def: 1, shelfLife: 2, basePrice: 18, desc: "육류 · 생식(포만1): 공격 +7, HP +18" },
  frog: { id: "frog", name: "뱀개구리 다리", icon: "🍗", cat: "herb", hp: 22, atk: 4, def: 2, shelfLife: 3, basePrice: 14, desc: "특수 · 생식(포만1): HP +22, 공격 +4, 방어 +2" },
  orochi: { id: "orochi", name: "오로치 화염 비늘", icon: "🌶️", cat: "spicy", hp: 5, atk: 10, def: 0, shelfLife: 2, basePrice: 20, desc: "향신료 · 생식(포만1): 공격 +10" },
  kong: { id: "kong", name: "트록스 근육 바나나", icon: "🍌", cat: "herb", hp: 35, atk: 6, def: 2, shelfLife: 3, basePrice: 16, desc: "과일 · 생식(포만1): HP +35, 공격 +6, 방어 +2" },
  icewolf: { id: "icewolf", name: "서리 늑대 갈비", icon: "🧊", cat: "ice", hp: 30, atk: 5, def: 4, shelfLife: 4, basePrice: 18, desc: "냉동 · 생식(포만1): HP +30, 방어 +4" },
  century: { id: "century", name: "센츄리 얼음 과즙", icon: "🍧", cat: "ice", hp: 40, atk: 4, def: 3, shelfLife: 2, basePrice: 22, desc: "냉동/과즙 · 생식(포만1): HP +40, 방어 +3" },
  butter: { id: "butter", name: "월 펭귄 버터", icon: "🧈", cat: "ice", hp: 25, atk: 3, def: 5, shelfLife: 4, basePrice: 15, desc: "냉동 · 생식(포만1): 방어 +5, HP +25" },
};

const RECIPES = [
  {
    pair: ["garara", "orochi"],
    name: "갈라라 화염 스테이크",
    icon: "🔥",
    hp: 55,
    atk: 18,
    def: 3,
    basePrice: 44,
    passive: { id: "flame", label: "🔥 화염폭발(+50%딜)" },
    desc: "요리(포만2): 공격 +18, HP +55 + [화염폭발] 각성!",
  },
  {
    pair: ["garara", "butter"],
    name: "버터 갈라라 로스트",
    icon: "🍖",
    hp: 85,
    atk: 12,
    def: 7,
    basePrice: 42,
    passive: { id: "vamp", label: "🩸 육즙흡혈(30%)" },
    desc: "요리(포만2): HP +85, 방어 +7 + [육즙흡혈] 각성!",
  },
  {
    pair: ["tiger", "kong"],
    name: "야성 파워 돈부리",
    icon: "🍛",
    hp: 55,
    atk: 20,
    def: 4,
    basePrice: 44,
    passive: { id: "haste", label: "⚡ 구르메 가속(+35%)" },
    desc: "요리(포만2): 공격 +20, HP +55 + [구르메 가속] 각성!",
  },
  {
    pair: ["century", "frog"],
    name: "미니 센츄리 스프",
    icon: "🍲",
    hp: 75,
    atk: 16,
    def: 5,
    basePrice: 46,
    passive: { id: "aoe", label: "❄️ 서리파동(광역딜)" },
    desc: "요리(포만2): HP +75, 공격 +16 + [서리파동] 각성!",
  },
  {
    pair: ["icewolf", "orochi"],
    name: "빙화 더블 바베큐",
    icon: "🍢",
    hp: 80,
    atk: 11,
    def: 10,
    basePrice: 45,
    passive: { id: "thorns", label: "🛡️ 바삭반사" },
    desc: "요리(포만2): HP +80, 방어 +10 + [바삭반사] 각성!",
  },
];

const GENERIC_STEW_NAME = "야전 구르메 스튜";

const FULL_COURSE_SLOTS = [
  { id: "hors", label: "① 전채", accept: ["frog", "야전 구르메 스튜"] },
  { id: "soup", label: "② 스프", accept: ["미니 센츄리 스프", "야전 구르메 스튜"] },
  { id: "fish", label: "③ 생선/냉동", accept: ["butter", "icewolf", "빙화 더블 바베큐"] },
  { id: "meat", label: "④ 고기", accept: ["garara", "tiger", "갈라라 화염 스테이크"] },
  { id: "main", label: "⑤ 메인", accept: ["버터 갈라라 로스트", "야성 파워 돈부리", "보석 고기"] },
  { id: "salad", label: "⑥ 샐러드", accept: ["kong", "orochi"] },
  { id: "dessert", label: "⑦ 디저트", accept: ["century", "빙화 더블 바베큐"] },
  { id: "drink", label: "⑧ 음료", accept: ["century", "미니 센츄리 스프"] },
];

const SET_TIERS = [
  { count: 2, label: "2세트: 시작 ATK +15%" },
  { count: 4, label: "4세트: 스테이지마다 무료 리롤 1회" },
  { count: 6, label: "6세트: 생재료 유통기한 +1" },
  { count: 8, label: "8세트: 시작 HP +25% & 공속 +15%" },
];

const HUNTER_POOL = {
  toro: { id: "toro", name: "격투 헌터 토로", role: "전열 탱커", rangeType: "melee", humanType: "toro", hp: 190, atk: 24, def: 6, spd: 1.05, synergyTitle: "🍖 육식 본능", synergyDesc: "고기류 섭취 시 스탯 1.4배!", legacy: { id: "leg_crit", label: "🧬 계승: 대못 일격(25% ×1.8 치명타)" } },
  koma: { id: "koma", name: "천재 셰프 코마", role: "근접 딜러", rangeType: "melee", humanType: "koma", hp: 128, atk: 28, def: 3, spd: 1.24, synergyTitle: "🍳 미식 장인", synergyDesc: "완성 요리 섭취 시 스탯 1.5배 & 파티 전체 HP +30!", legacy: { id: "leg_regen", label: "🧬 계승: 셰프의 정성(공격마다 HP +6)" } },
  koko: { id: "koko", name: "소믈리에 코코", role: "후열 힐러", rangeType: "ranged", humanType: "koko", hp: 112, atk: 17, def: 3, spd: 1.08, synergyTitle: "🌿 허브 치유사", synergyDesc: "아군 회복 스킬! 과일/특수 재료 섭취 시 1.5배!", legacy: { id: "leg_aura", label: "🧬 계승: 허브 오라(전투 시작 파티 HP+35)" } },
  sunny: { id: "sunny", name: "화염 미식가 써니", role: "원거리 딜러", rangeType: "ranged", humanType: "sunny", hp: 108, atk: 31, def: 2, spd: 1.18, synergyTitle: "🌶️ 매운맛 중독", synergyDesc: "향신료 섭취 시 공격력 +10 추가!", legacy: { id: "leg_burn", label: "🧬 계승: 화염 촉수(공격 시 +12 고정딜)" } },
  zebra: { id: "zebra", name: "음파 격투가 제브라", role: "근접 광역", rangeType: "melee", humanType: "zebra", hp: 168, atk: 23, def: 5, spd: 0.96, synergyTitle: "🔊 대식가 사운드", synergyDesc: "적 2명 동시 타격! 음식마다 HP +20 추가!", legacy: { id: "leg_echo", label: "🧬 계승: 음파 반향(공격 시 주변 40% 추가딜)" } },
  rin: { id: "rin", name: "빙결 헌터 린", role: "전열 방어", rangeType: "melee", humanType: "rin", hp: 178, atk: 18, def: 8, spd: 1.0, synergyTitle: "🧊 냉동 마스터", synergyDesc: "냉동 재료 섭취 시 방어력 +5 추가!", legacy: { id: "leg_armor", label: "🧬 계승: 빙결 갑옷(피격 데미지 -25%)" } },
  jina: { id: "jina", name: "보물 도굴꾼 지나", role: "근접 암살자", rangeType: "melee", humanType: "jina", hp: 114, atk: 26, def: 2, spd: 1.38, synergyTitle: "💰 약탈의 손", synergyDesc: "전투 승리마다 바닥 보너스 식재료 +1!", legacy: { id: "leg_gold", label: "🧬 계승: 황금 손(처치 시 +4G 약탈)" } },
  marco: { id: "marco", name: "지도사 마르코", role: "원거리 정찰", rangeType: "ranged", humanType: "marco", hp: 124, atk: 20, def: 4, spd: 1.15, synergyTitle: "🧭 구르메 지도사", synergyDesc: "5스테이지마다 다음 사냥터 2택1 + 유통기한 +1!", legacy: { id: "leg_swift", label: "🧬 계승: 길잡이(공격 속도 +25%)" } },
};

const BIOMES = {
  baron: {
    id: "baron",
    name: "🌿 바론 제도",
    skyTop: "#173026",
    skyBot: "#274d38",
    floor: "#19291e",
    floorLine: "#3f7a55",
    desc: "포획 레벨 1~8 습지대! 갈라라 악어, 바론 호랑이, 뱀개구리 무리 서식.",
    dropsText: "주요 드랍: 🥩 갈라라 고기, 🍖 호랑이 등심, 🍗 뱀개구리 다리 (희귀: 화염비늘·과즙)",
    monsters: [
      { name: "갈라라 악어", sprite: "gator", rangeType: "melee", hp: 68, atk: 12, def: 2, spd: 0.95, dropTable: { none: 0.35, common: "garara", commonP: 0.50, rare: "tiger", rareP: 0.15 } },
      { name: "바론 호랑이", sprite: "tiger", rangeType: "melee", hp: 54, atk: 14, def: 1, spd: 1.18, dropTable: { none: 0.40, common: "tiger", commonP: 0.45, rare: "orochi", rareP: 0.15 } },
      { name: "뱀개구리", sprite: "frog", rangeType: "ranged", hp: 50, atk: 11, def: 1, spd: 1.12, dropTable: { none: 0.45, common: "frog", commonP: 0.45, rare: "century", rareP: 0.10 } },
    ],
  },
  volcano: {
    id: "volcano",
    name: "🌋 구르메 맹수 화산",
    skyTop: "#361518",
    skyBot: "#52201c",
    floor: "#241112",
    floorLine: "#913026",
    desc: "화염 맹수 지대! 트록스(근접)와 데빌 오로치(원거리)가 여러 웨이브로 몰려옵니다.",
    dropsText: "주요 드랍: 🌶️ 오로치 비늘, 🍌 트록스 바나나 (희귀: 갈라라 고기)",
    monsters: [
      { name: "데빌 오로치", sprite: "orochi", rangeType: "ranged", hp: 82, atk: 17, def: 2, spd: 1.14, dropTable: { none: 0.35, common: "orochi", commonP: 0.50, rare: "garara", rareP: 0.15 } },
      { name: "트록스 (트롤콩)", sprite: "kong", rangeType: "melee", hp: 100, atk: 15, def: 4, spd: 0.9, dropTable: { none: 0.35, common: "kong", commonP: 0.50, rare: "orochi", rareP: 0.15 } },
    ],
  },
  icehell: {
    id: "icehell",
    name: "🧊 아이스 헬",
    skyTop: "#12293e",
    skyBot: "#20496b",
    floor: "#112233",
    floorLine: "#4d91c7",
    desc: "극한 빙하 지대! 배틀울프, 헬보로스, 월 펭귄이 냉동 식재료를 떨굽니다.",
    dropsText: "주요 드랍: 🧊 서리 갈비, 🍧 센츄리 과즙, 🧈 월 펭귄 버터",
    monsters: [
      { name: "서리 배틀울프", sprite: "wolf", rangeType: "melee", hp: 80, atk: 16, def: 3, spd: 1.22, dropTable: { none: 0.35, common: "icewolf", commonP: 0.50, rare: "century", rareP: 0.15 } },
      { name: "헬보로스", sprite: "hellboros", rangeType: "ranged", hp: 98, atk: 17, def: 4, spd: 0.98, dropTable: { none: 0.35, common: "century", commonP: 0.45, rare: "butter", rareP: 0.20 } },
      { name: "월 펭귄", sprite: "penguin", rangeType: "ranged", hp: 74, atk: 13, def: 5, spd: 1.04, dropTable: { none: 0.40, common: "butter", commonP: 0.45, rare: "icewolf", rareP: 0.15 } },
    ],
  },
};

const BOSS_MONSTER = {
  name: "리갈 맘모스 (보석 고기)",
  sprite: "mammoth",
  rangeType: "melee",
  hp: 680,
  atk: 30,
  def: 8,
  spd: 0.95,
  dropTable: { none: 0, common: "garara", commonP: 0.5, rare: "century", rareP: 0.5 },
  isBoss: true,
};

// 2x3 (6-slot) Player Formation Grid: Back(0), Front(1) x 3 Rows (supports up to 5 hunters cleanly!)
const GRID_COLS = [125, 265]; // Back(0), Front(1)
const GRID_ROWS = [194, 240, 286]; // Top(0), Mid(1), Bot(2)

function cellToPos(col, row) {
  return { x: GRID_COLS[col], y: GRID_ROWS[row] };
}

const SURVIVAL_EVENTS = [
  {
    id: "raiders",
    tag: "🏴‍☠️ 약탈 이벤트",
    icon: "🏴‍☠️",
    title: "미식회 도굴 약탈단 습격!",
    desc: "어둠 속에서 미식회 약탈단이 캠프를 포위했습니다! 가방 속 식재료를 노리고 있습니다.",
    choices: [
      {
        title: "식재료 1개 던져주고 도망치기",
        sub: "상한 음식이 있으면 우선 던짐! (없으면 식재료 1개 상실)",
        run: () => {
          const spoiled = state.bag.find((x) => x.isSpoiled);
          if (spoiled) {
            consumeOneFromStack(spoiled.uid);
            sfx.play("cook");
            return `🤣 [${spoiled.icon} ${spoiled.name}]을(를) 던져주자 약탈단이 배탈이 나 도망쳤습니다!!`;
          }
          const lost = removeRandomOneFromBag();
          if (lost) {
            sfx.play("rot");
            return `😢 [${lost.icon} ${lost.name}] 1개를 던져주고 무사히 빠져나왔습니다.`;
          }
          state.party.forEach((p) => (p.hp = Math.max(10, p.hp - Math.round(p.maxHp * 0.15))));
          return "줄 음식이 없어 조금 얻어맞고 도망쳤습니다! (파티 HP -15%)";
        },
      },
      {
        title: "맞서 싸워 지켜내기! (도박 50%)",
        sub: "성공: +25G & 식재료 1개 / 실패: 식재료 1개 강탈 & 파티 HP -20%",
        run: () => {
          if (Math.random() < 0.5) {
            state.gold += 25;
            const keys = Object.keys(INGREDIENTS);
            const k = keys[Math.floor(Math.random() * keys.length)];
            addIngredientToBag(k);
            sfx.play("cook");
            return `🔥 약탈단 격퇴! 전리품 +25G & [${INGREDIENTS[k].name}] 획득!`;
          }
          const lost = removeRandomOneFromBag();
          state.party.forEach((p) => (p.hp = Math.max(10, p.hp - Math.round(p.maxHp * 0.2))));
          sfx.play("rot");
          return `💀 역습! 파티 HP -20%${lost ? ` & [${lost.name}] 강탈` : ""}!`;
        },
      },
    ],
  },
  {
    id: "heatwave",
    tag: "☀️ 재난 이벤트",
    icon: "☀️",
    title: "구르메 이상 폭염! (3일치 부패 위기)",
    desc: "갑작스러운 50도 폭염이 덮쳤습니다! 이대로 두면 생재료들이 한꺼번에 3일치나 상합니다!",
    choices: [
      {
        title: "그냥 버티기 (유통기한 -3!)",
        sub: "모든 생재료 유통기한 -3 (상한 음식은 가방 칸을 차지함!)",
        run: () => {
          const spoiled = [];
          state.bag.forEach((item) => {
            if (item.isDish || item.isSpoiled) return;
            item.freshness -= 3;
            if (item.freshness <= 0) {
              convertToSpoiled(item);
              spoiled.push(`${item.name}×${item.qty}`);
            }
          });
          normalizeBagStacks();
          sfx.play("rot");
          return spoiled.length ? `🤢 폭염으로 [${spoiled.join(", ")}]이(가) 상해버렸습니다!` : "☀️ 다행히 상한 재료가 없습니다!";
        },
      },
      {
        title: "얼음 동굴까지 강행군 (HP -18%)",
        sub: "파티 체력 소모로 유통기한 감소 -1로 방어",
        run: () => {
          state.party.forEach((p) => (p.hp = Math.max(10, p.hp - Math.round(p.maxHp * 0.18))));
          state.bag.forEach((item) => {
            if (item.isDish || item.isSpoiled) return;
            item.freshness -= 1;
            if (item.freshness <= 0) convertToSpoiled(item);
          });
          normalizeBagStacks();
          return "🧊 강행군으로 폭염 피해를 최소화했습니다! (HP -18%, 유통기한 -1)";
        },
      },
    ],
  },
  {
    id: "tomb",
    tag: "🏚️ 도굴 스테이지",
    icon: "🏚️",
    title: "고대 미식가의 지하 식량고 도굴!",
    desc: "봉인된 고대 지하 창고를 발견했습니다. 금화와 희귀 식재료가 보이지만 함정 냄새도 강합니다...",
    choices: [
      {
        title: "깊숙이 도굴하기! (성공 60%)",
        sub: "성공: +30G & 식재료 2개 / 실패: 독가스 (HP -25%)",
        run: () => {
          if (Math.random() < 0.6) {
            state.gold += 30;
            const keys = Object.keys(INGREDIENTS);
            const k1 = keys[Math.floor(Math.random() * keys.length)];
            const k2 = keys[Math.floor(Math.random() * keys.length)];
            addIngredientToBag(k1);
            addIngredientToBag(k2);
            sfx.play("cook");
            return `💎 도굴 대성공! +30G & [${INGREDIENTS[k1].name}], [${INGREDIENTS[k2].name}] 획득!`;
          }
          state.party.forEach((p) => (p.hp = Math.max(10, p.hp - Math.round(p.maxHp * 0.25))));
          sfx.play("rot");
          return "☠️ 독가스 함정 발동! 파티 HP -25%!";
        },
      },
      {
        title: "입구 금화만 살짝 챙기기 (안전)",
        sub: "안전하게 +15G 획득",
        run: () => {
          state.gold += 15;
          sfx.play("pickup");
          return "💰 안전하게 +15G를 챙겼습니다!";
        },
      },
    ],
  },
];

// Synth SFX
class SFX {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }
  play(kind) {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") this.ctx.resume();

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.connect(g);
    g.connect(this.ctx.destination);

    if (kind === "slash") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.1);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === "shoot") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (kind === "pickup" || kind === "coin") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.1);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === "drop") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (kind === "cook") {
      osc.type = "triangle";
      [440, 554, 659, 880].forEach((f, i) => osc.frequency.setValueAtTime(f, now + i * 0.06));
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (kind === "eat") {
      osc.type = "square";
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.setValueAtTime(510, now + 0.07);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (kind === "rot") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.linearRampToValueAtTime(110, now + 0.2);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    }
  }
}

const sfx = new SFX();

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return fallback;
}

const state = {
  mode: "classic", // "classic" (200F) | "endless" (∞)
  stage: 1,
  maxStages: CLASSIC_MAX_FLOOR,
  autoAdvance: false,
  subWave: 1,
  maxSubWaves: 1,
  dropsThisStage: 0,
  gold: 15,
  cooksLeftThisStage: 1,
  freeRerollAvailable: false,
  eventStages: [],
  visitedEvents: new Set(),
  biomeTransitionDone: new Set(),
  shopCandidates: [],
  biomeId: "baron",
  speed: 1,
  phase: "prep", // prep | battle | event | biomeChoice | ended
  activeTab: "party",
  selectedHunterId: null, // for 3x3 grid click-to-move!
  party: [],
  enemies: [],
  groundDrops: [],
  projectiles: [],
  slashEffects: [],
  floatTexts: [],
  bag: [],
  selectedBagUid: null,
  potUids: [null, null],
  discoveredDishes: new Set(loadJSON(STORAGE_CODEX_KEY, [])),
  fullCourse: loadJSON(STORAGE_COURSE_KEY, {}),
  battleStats: {},
  uidCounter: 1,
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
  dpsRows: document.getElementById("dps-rows"),
  logTicker: document.getElementById("log-ticker"),
  partyGrid: document.getElementById("party-grid"),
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

function getSellPrice(item) {
  if (item.isSpoiled) return 0;
  if (item.isDish) return item.sellPrice || 32;
  const base = item.sellPriceBase || INGREDIENTS[item.baseId]?.basePrice || 14;
  if (item.freshness <= 1) return Math.max(4, Math.round(base * 0.5));
  if (item.freshness === 2) return Math.round(base * 0.8);
  return base;
}

function saveRunState() {
  if (state.phase === "ended") {
    localStorage.removeItem(STORAGE_RUN_KEY);
    return;
  }
  try {
    localStorage.setItem(
      STORAGE_RUN_KEY,
      JSON.stringify({
        mode: state.mode,
        stage: state.stage,
        gold: state.gold,
        autoAdvance: state.autoAdvance,
        cooksLeftThisStage: state.cooksLeftThisStage,
        freeRerollAvailable: state.freeRerollAvailable,
        eventStages: state.eventStages,
        visitedEvents: [...state.visitedEvents],
        biomeTransitionDone: [...state.biomeTransitionDone],
        shopCandidates: state.shopCandidates,
        biomeId: state.biomeId,
        party: state.party,
        bag: state.bag,
        uidCounter: state.uidCounter,
      })
    );
  } catch (_) {}
}

function loadRunState() {
  const s = loadJSON(STORAGE_RUN_KEY, null);
  if (!s || !s.party || s.party.length === 0) return false;
  state.mode = s.mode || "classic";
  state.maxStages = state.mode === "classic" ? CLASSIC_MAX_FLOOR : 9999;
  state.stage = s.stage;
  state.gold = s.gold ?? 15;
  state.autoAdvance = !!s.autoAdvance;
  state.cooksLeftThisStage = s.cooksLeftThisStage ?? 1;
  state.freeRerollAvailable = !!s.freeRerollAvailable;
  state.eventStages = s.eventStages || [];
  state.visitedEvents = new Set(s.visitedEvents || []);
  state.biomeTransitionDone = new Set(s.biomeTransitionDone || []);
  state.shopCandidates = s.shopCandidates || [];
  state.biomeId = s.biomeId || "baron";
  state.party = s.party;
  state.bag = s.bag || [];
  state.uidCounter = s.uidCounter || 100;
  return true;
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
    foodHp: 0,
    foodAtk: 0,
    foodDef: 0,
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

function getHumanPortraitSVG(type) {
  const map = {
    toro: `<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="23" r="11" fill="#ffd8b1"/><path d="M8 19 L12 7 L18 13 L23 5 L28 13 L33 10 L31 19 Z" fill="#228be6"/><circle cx="16" cy="23" r="2" fill="#111"/><circle cx="24" cy="23" r="2" fill="#111"/><path d="M16 29 Q20 32 24 29" stroke="#c92a2a" stroke-width="2" fill="none"/></svg>`,
    koma: `<svg width="40" height="40" viewBox="0 0 40 40"><rect x="11" y="4" width="18" height="10" rx="4" fill="#f8f9fa"/><circle cx="20" cy="24" r="10" fill="#ffe3c4"/><path d="M10 20 Q20 14 30 20" fill="#5c3d2e"/><circle cx="16" cy="24" r="1.8" fill="#111"/><circle cx="24" cy="24" r="1.8" fill="#111"/><path d="M17 29 Q20 31 23 29" stroke="#111" stroke-width="1.8" fill="none"/></svg>`,
    koko: `<svg width="40" height="40" viewBox="0 0 40 40"><path d="M7 22 Q20 4 33 22 Z" fill="#495057"/><circle cx="20" cy="24" r="10" fill="#ffe0bd"/><circle cx="16" cy="24" r="1.8" fill="#111"/><circle cx="24" cy="24" r="1.8" fill="#111"/><path d="M17 29 Q20 30 23 29" stroke="#2f9e44" stroke-width="2" fill="none"/></svg>`,
    sunny: `<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="23" r="11" fill="#ffe3c4"/><path d="M6 20 Q12 4 20 8 Q28 4 34 20 Z" fill="#f06595"/><circle cx="16" cy="23" r="2" fill="#111"/><circle cx="24" cy="23" r="2" fill="#111"/><path d="M16 29 Q20 31 24 29" stroke="#e03131" stroke-width="2" fill="none"/></svg>`,
    zebra: `<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="23" r="11" fill="#f5cfa0"/><path d="M9 17 L13 9 L27 9 L31 17 Z" fill="#fcc419"/><circle cx="16" cy="22" r="2" fill="#111"/><circle cx="24" cy="22" r="2" fill="#111"/><path d="M13 28 L27 28" stroke="#c92a2a" stroke-width="3"/></svg>`,
    rin: `<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="23" r="11" fill="#ffe8cc"/><path d="M8 22 Q10 6 20 8 Q30 6 32 22 Z" fill="#74c0fc"/><circle cx="16" cy="23" r="2" fill="#111"/><circle cx="24" cy="23" r="2" fill="#111"/><path d="M17 29 Q20 31 23 29" stroke="#1971c2" stroke-width="2" fill="none"/></svg>`,
    jina: `<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="23" r="11" fill="#ffd8b1"/><path d="M8 18 L20 6 L32 18 Z" fill="#9775fa"/><rect x="12" y="20" width="16" height="4" rx="2" fill="#212529"/><circle cx="16" cy="22" r="1.4" fill="#ffd43b"/><circle cx="24" cy="22" r="1.4" fill="#ffd43b"/></svg>`,
    marco: `<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="24" r="10" fill="#ffe3c4"/><path d="M5 18 Q20 12 35 18 L30 10 Q20 6 10 10 Z" fill="#2f9e44"/><rect x="12" y="13" width="16" height="3" fill="#ffd43b"/><circle cx="16" cy="24" r="1.8" fill="#111"/><circle cx="24" cy="24" r="1.8" fill="#111"/><path d="M17 29 Q20 31 23 29" stroke="#2b8a3e" stroke-width="2" fill="none"/></svg>`,
  };
  return map[type] || map.toro;
}

function hasPassive(u, id) {
  return u.passives && u.passives.some((p) => p.id === id);
}

function setLog(msg) {
  el.logTicker.textContent = msg;
}

function pulseBagTab() {
  el.tabBtnBag.classList.remove("pulse");
  void el.tabBtnBag.offsetWidth;
  el.tabBtnBag.classList.add("pulse");
}

// Bag Stacking (Max 8 Slots!)
function getStackKey(item) {
  if (item.isSpoiled) return `spoiled|${item.baseId}`;
  return item.isDish ? `dish|${item.name}|${item.qualityLabel || ""}` : `raw|${item.baseId}|${item.freshness}`;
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

// Floor-based Capture Level Scaling (so ingredients & stats scale cleanly across 1F ~ 200F+!)
function getFloorTierMult(floor = state.stage) {
  return 1 + Math.floor((floor - 1) / 10) * 0.35;
}

function addIngredientToBag(ingId) {
  const base = INGREDIENTS[ingId];
  const hasNav = state.party.some((p) => p.humanType === "marco");
  const courseBonus = getCourseFilledCount() >= 6 ? 1 : 0;
  const fresh = base.shelfLife + (hasNav ? 1 : 0) + courseBonus;
  const tierMult = getFloorTierMult();
  const tierLv = 1 + Math.floor((state.stage - 1) / 10);

  const existing = state.bag.find((x) => !x.isDish && !x.isSpoiled && x.baseId === base.id && x.freshness === fresh && (x.tierLv || 1) === tierLv);
  if (existing) {
    existing.qty += 1;
  } else {
    if (state.bag.length >= MAX_BAG_SLOTS) {
      const autoGold = Math.round(base.basePrice * tierMult * 0.5);
      state.gold += autoGold;
      setLog(`🎒 가방(8칸)이 가득 차 [${base.name}] 자동 처분(+${autoGold}G)!`);
      updateHud();
      return;
    }
    const hp = Math.round(base.hp * tierMult);
    const atk = Math.round(base.atk * tierMult);
    const def = Math.round(base.def * tierMult);
    state.bag.push({
      uid: state.uidCounter++,
      qty: 1,
      tierLv,
      isDish: false,
      isSpoiled: false,
      baseId: base.id,
      cat: base.cat,
      name: tierLv > 1 ? `Lv.${tierLv} ${base.name}` : base.name,
      icon: base.icon,
      hp,
      atk,
      def,
      sellPriceBase: Math.round(base.basePrice * tierMult),
      freshness: fresh,
      passive: null,
      desc: `생식(포만1): HP +${hp}, 공격 +${atk}, 방어 +${def}`,
    });
  }
  pulseBagTab();
  renderDeck();
}

function addDishToBag(recipe, qualityMult, qualityLabel) {
  const sellPrice = Math.round((recipe.basePrice || 34) * qualityMult);
  const fullName = `${qualityLabel} ${recipe.name}`.trim();
  const existing = state.bag.find((x) => x.isDish && x.name === fullName);
  if (existing) {
    existing.qty += 1;
    return existing.uid;
  }
  const newUid = state.uidCounter++;
  state.bag.push({
    uid: newUid,
    qty: 1,
    isDish: true,
    isSpoiled: false,
    cat: "dish",
    name: fullName,
    baseDishName: recipe.name,
    qualityLabel,
    icon: recipe.icon,
    hp: Math.round(recipe.hp * qualityMult),
    atk: Math.round(recipe.atk * qualityMult),
    def: Math.round(recipe.def * qualityMult),
    sellPrice,
    freshness: 99,
    passive: recipe.passive,
    desc: `${recipe.desc} (품질 ${qualityLabel}, 판매가 ${sellPrice}G)`,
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
  const spoiled = [];
  state.bag.forEach((item) => {
    if (item.isDish || item.isSpoiled) return;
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

function spawnGroundDrop(ingId, x, y) {
  sfx.play("drop");
  state.groundDrops.push({
    uid: state.uidCounter++,
    ingId,
    x,
    y: y - 20,
    vx: (Math.random() - 0.5) * 145,
    vy: -195 - Math.random() * 80,
    groundY: Math.min(298, Math.max(218, y + 16 + (Math.random() - 0.5) * 24)),
    collected: false,
    flyT: 0,
    age: 0,
  });
}

function collectDrop(drop) {
  if (drop.collected) return;
  drop.collected = true;
  drop.flyT = 0.01;
  sfx.play("pickup");
  const ing = INGREDIENTS[drop.ingId];
  state.floatTexts.push({ x: drop.x, y: drop.y - 16, text: `+1 ${ing.icon} ${ing.name}`, color: "#ffd43b", life: 1.0 });
  addIngredientToBag(drop.ingId);
}

// Keep normal floors short (1 wave), Boss floors (every 10F!) have 2 waves!
function getSubWaveCount(stageNum) {
  return stageNum % 10 === 0 ? 2 : 1;
}

function spawnEnemiesForSubWave(stageNum, subWave, isReinforcement = false) {
  const biome = BIOMES[state.biomeId];
  // Smooth 1F ~ 200F+ exponential-gentle curve so 1-hero early & 5-hero resonance late both feel great!
  const scale = stageNum <= 3
    ? 0.65 + (stageNum - 1) * 0.14
    : (1 + (stageNum - 1) * 0.12) * Math.pow(1.012, Math.max(0, stageNum - 10));

  const isBossFloor = stageNum % 10 === 0;
  const isMajorBoss = stageNum % 50 === 0;

  if (isBossFloor && subWave === getSubWaveCount(stageNum)) {
    const bossHp = Math.round(BOSS_MONSTER.hp * (0.45 + stageNum * 0.045) * (isMajorBoss ? 1.5 : 1));
    const bossAtk = Math.round(BOSS_MONSTER.atk * (0.55 + stageNum * 0.025));
    const bossName =
      stageNum === CLASSIC_MAX_FLOOR
        ? "👑 [200F 최종보스] 구르메 신수 리갈 맘모스"
        : isMajorBoss
        ? `💎 [${stageNum}F 대보스] 팔왕급 리갈 맘모스`
        : `🔥 [${stageNum}F 구역보스] 거대 리갈 맘모스`;

    const list = [
      { ...BOSS_MONSTER, name: bossName, id: `boss-${stageNum}-${subWave}`, x: isReinforcement ? 1040 : 840, y: 240, hp: bossHp, maxHp: bossHp, atk: bossAtk, attackRange: 96, moveSpeed: 95, atb: 55, swingT: 0, recoil: 0, hitFlash: 0, isWalking: false, walkPhase: 0, dropped: false },
    ];
    const guardCount = isMajorBoss ? 4 : 2;
    for (let i = 0; i < guardCount; i++) {
      const tpl = biome.monsters[i % biome.monsters.length];
      const hp = Math.round(tpl.hp * scale * 1.15);
      list.push({
        ...tpl,
        id: `guard-${stageNum}-${i}`,
        name: `호위 ${tpl.name}`,
        x: (isReinforcement ? 1050 : 900) + (i % 2) * 55,
        y: 192 + i * 32,
        hp,
        maxHp: hp,
        atk: Math.round(tpl.atk * scale),
        attackRange: tpl.rangeType === "melee" ? 76 : 330,
        moveSpeed: tpl.rangeType === "melee" ? 120 : 102,
        atb: 45 + Math.random() * 20,
        swingT: 0,
        recoil: 0,
        hitFlash: 0,
        isWalking: false,
        walkPhase: i,
        dropped: false,
      });
    }
    return list;
  }

  const count = Math.min(6, 2 + Math.floor(stageNum / 6) + (subWave > 1 ? 1 : 0));
  const list = [];
  for (let i = 0; i < count; i++) {
    const tpl = biome.monsters[Math.floor(Math.random() * biome.monsters.length)];
    const hp = Math.round(tpl.hp * scale);
    const baseX = isReinforcement ? 1010 + (i % 3) * 32 : tpl.rangeType === "melee" ? 775 + (i % 3) * 42 : 900 + (i % 2) * 40;
    const y = 190 + ((i * 37) % 102);
    list.push({
      ...tpl,
      id: `e-${stageNum}-${subWave}-${i}`,
      x: baseX,
      y,
      hp,
      maxHp: hp,
      atk: Math.round(tpl.atk * scale),
      attackRange: tpl.rangeType === "melee" ? 76 : 330,
      moveSpeed: tpl.rangeType === "melee" ? 122 : 104,
      atb: 45 + Math.random() * 25,
      swingT: 0,
      recoil: 0,
      hitFlash: 0,
      isWalking: false,
      walkPhase: Math.random() * 6,
      dropped: false,
    });
  }
  return list;
}

function rollShopCandidates() {
  const owned = state.party.map((p) => p.id);
  const avail = Object.values(HUNTER_POOL).filter((h) => !owned.includes(h.id));
  state.shopCandidates = [...avail].sort(() => Math.random() - 0.5).slice(0, 3).map((h) => h.id);
}

function startNewRun() {
  localStorage.removeItem(STORAGE_RUN_KEY);
  state.stage = 1;
  state.maxStages = state.mode === "classic" ? CLASSIC_MAX_FLOOR : 9999;
  state.gold = 15;
  state.cooksLeftThisStage = 1;
  state.freeRerollAvailable = getCourseFilledCount() >= 4;

  state.eventStages = [];
  state.visitedEvents.clear();
  state.biomeTransitionDone.clear();

  const allBiomes = Object.keys(BIOMES);
  state.biomeId = allBiomes[Math.floor(Math.random() * allBiomes.length)];

  state.party = [instantiateHunter("toro", 1, 1, 20)];
  state.bag = [];
  state.groundDrops = [];
  state.projectiles = [];
  state.slashEffects = [];
  state.floatTexts = [];
  state.selectedBagUid = null;
  state.selectedHunterId = state.party[0].id;
  state.potUids = [null, null];

  rollShopCandidates();

  el.endModal.classList.add("hidden");
  el.eventModal.classList.add("hidden");
  el.biomeModal.classList.add("hidden");

  enterPrepStage(1);
}

function enterPrepStage(stageNum) {
  state.stage = stageNum;

  // Every 5 floors (6F, 11F, 16F, ...), switch Biome!
  const isBiomeShift = stageNum > 1 && (stageNum - 1) % 5 === 0;
  if (isBiomeShift && !state.biomeTransitionDone.has(stageNum)) {
    state.biomeTransitionDone.add(stageNum);
    const others = Object.values(BIOMES).filter((b) => b.id !== state.biomeId);
    if (state.party.some((p) => p.humanType === "marco")) {
      openBiomeChoiceModal(others.slice(0, 2));
      return;
    } else {
      const nextB = others[Math.floor(Math.random() * others.length)];
      state.biomeId = nextB.id;
      setLog(`🗺️ ${stageNum}F 도달! 랜덤 사냥터 [${nextB.name}](으)로 이동합니다!`);
    }
  }

  // Random 60-Seconds survival event (~22% chance on non-boss floors after 2F)
  if (stageNum >= 3 && stageNum % 10 !== 0 && !state.visitedEvents.has(stageNum) && Math.random() < 0.22) {
    openSurvivalEvent(stageNum);
    return;
  }

  state.phase = "prep";
  state.subWave = 1;
  state.maxSubWaves = getSubWaveCount(stageNum);
  state.dropsThisStage = 0;
  state.cooksLeftThisStage = 1;
  state.freeRerollAvailable = getCourseFilledCount() >= 4;
  state.potUids = [null, null];
  state.party.forEach((p) => {
    p.fullness = 0;
    if (p.hp <= 0) p.hp = Math.round(p.maxHp * 0.45);
  });
  snapPartyToGrid();

  state.enemies = spawnEnemiesForSubWave(stageNum, 1, false);
  rollShopCandidates();

  const isBossFloor = stageNum % 10 === 0;
  el.prepMsg.textContent = isBossFloor
    ? "두 번의 웨이브가 이어져요. 진형과 파티를 점검하세요."
    : "진형을 정하고, 준비되면 출격하세요.";
  el.prepBar.classList.remove("hidden");

  saveRunState();
  updateHud();
  renderDeck();

  // Auto-Advance skips prep ONLY on normal non-boss floors when bag isn't full!
  if (state.autoAdvance && !isBossFloor && !isBiomeShift && state.bag.length < MAX_BAG_SLOTS) {
    setTimeout(() => {
      if (state.phase === "prep" && state.autoAdvance) beginBattle();
    }, 350);
  }
}

function beginBattle() {
  if (state.phase !== "prep") return;
  state.phase = "battle";
  state.selectedHunterId = null;
  el.prepBar.classList.add("hidden");

  snapPartyToGrid();
  state.battleStats = {};
  const hasHerbAura = state.party.some((p) => hasPassive(p, "leg_aura"));
  state.party.forEach((p) => {
    state.battleStats[p.id] = { dmg: 0, heal: 0 };
    if (hasHerbAura) p.hp = Math.min(p.maxHp, p.hp + 35);
    p.atb = 65 + Math.random() * 15;
    p.isWalking = false;
  });

  updateHud();
  renderDpsMeter();
  setLog(`⚔️ STAGE ${state.stage} 전투 개시!`);
}

function openBiomeChoiceModal(options) {
  state.phase = "biomeChoice";
  el.biomeChoiceCards.innerHTML = "";
  options.forEach((b) => {
    const card = document.createElement("div");
    card.className = "biome-choice-card";
    card.innerHTML = `
      <div class="bc-name">${b.name}</div>
      <div class="bc-desc">${b.desc}</div>
      <div class="bc-drops">${b.dropsText}</div>
      <div class="bc-btn">이 사냥터로 출발 ▶</div>
    `;
    card.addEventListener("click", () => {
      state.biomeId = b.id;
      el.biomeModal.classList.add("hidden");
      sfx.play("pickup");
      enterPrepStage(state.stage);
    });
    el.biomeChoiceCards.appendChild(card);
  });
  el.biomeModal.classList.remove("hidden");
  updateHud();
}

function openSurvivalEvent(stageNum) {
  state.phase = "event";
  state.visitedEvents.add(stageNum);
  const ev = SURVIVAL_EVENTS[Math.floor(Math.random() * SURVIVAL_EVENTS.length)];
  el.eventTag.textContent = ev.tag;
  el.eventIcon.textContent = ev.icon;
  el.eventTitle.textContent = ev.title;
  el.eventDesc.textContent = ev.desc;
  el.eventBagPreview.textContent =
    state.bag.length > 0
      ? `🎒 가방(${state.bag.length}/${MAX_BAG_SLOTS}): ${state.bag.map((b) => `${b.icon}${b.name}×${b.qty}`).join(" · ")}`
      : "🎒 가방이 비어 있습니다.";

  el.eventChoices.innerHTML = "";
  el.eventChoices.classList.remove("hidden");
  el.eventOutcome.classList.add("hidden");

  ev.choices.forEach((ch) => {
    const btn = document.createElement("button");
    btn.className = "event-choice-btn";
    btn.innerHTML = `<strong>${ch.title}</strong><span>${ch.sub}</span>`;
    btn.addEventListener("click", () => {
      const msg = ch.run();
      el.eventChoices.classList.add("hidden");
      el.eventOutcomeText.textContent = msg;
      el.eventOutcome.classList.remove("hidden");
      updateHud();
      renderDeck();
    });
    el.eventChoices.appendChild(btn);
  });

  el.eventModal.classList.remove("hidden");
  updateHud();
}

// Real-Time Walk-Into-Range Combat
function findClosestTarget(attacker, targets) {
  return [...targets].sort((a, b) => Math.hypot(attacker.x - a.x, attacker.y - a.y) - Math.hypot(attacker.x - b.x, attacker.y - b.y))[0];
}

function moveUnitToward(unit, target, dt, allies) {
  const dx = target.x - unit.x;
  const dy = target.y - unit.y;
  const dist = Math.hypot(dx, dy) || 1;
  const step = unit.moveSpeed * state.speed * dt;
  unit.x += (dx / dist) * step;
  unit.y += (dy / dist) * step;

  allies.forEach((other) => {
    if (other.id === unit.id || other.hp <= 0) return;
    const od = Math.hypot(unit.x - other.x, unit.y - other.y);
    if (od > 0 && od < 32) unit.y += ((unit.y - other.y) / od) * 35 * dt;
  });

  unit.x = Math.max(45, Math.min(canvas.width - 45, unit.x));
  unit.y = Math.max(185, Math.min(295, unit.y));
  unit.isWalking = true;
  unit.walkPhase += dt * 13 * state.speed;
}

function stepCombat(dt) {
  const aliveParty = state.party.filter((p) => p.hp > 0);
  const aliveEnemies = state.enemies.filter((e) => e.hp > 0);

  if (aliveEnemies.length === 0) {
    // Spawn next Sub-Wave reinforcement if remaining in this stage!
    if (state.subWave < state.maxSubWaves) {
      state.subWave += 1;
      state.enemies = spawnEnemiesForSubWave(state.stage, state.subWave, true);
      sfx.play("drop");
      state.floatTexts.push({ x: 530, y: 110, text: `⚠️ 증원 출현! WAVE ${state.subWave}/${state.maxSubWaves}`, color: "#ff922b", life: 1.25 });
      setLog(`⚠️ 몬스터 증원! (STAGE ${state.stage} — WAVE ${state.subWave}/${state.maxSubWaves})`);
      updateHud();
      return;
    }
    state.party.forEach((p) => (p.isWalking = false));
    onBattleVictory();
    return;
  }
  if (aliveParty.length === 0) {
    state.phase = "ended";
    showEndModal(false);
    return;
  }

  const rate = 56 * state.speed * dt;

  for (const p of aliveParty) {
    const target = findClosestTarget(p, aliveEnemies);
    if (!target) continue;

    let healingAlly = false;
    if (p.humanType === "koko") {
      const hurt = [...aliveParty].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt && hurt.hp / hurt.maxHp < 0.72) healingAlly = true;
    }

    const dist = Math.hypot(target.x - p.x, target.y - p.y);
    if (!healingAlly && dist > p.attackRange) {
      moveUnitToward(p, target, dt, aliveParty);
      p.atb = Math.min(92, p.atb + rate * 0.5);
    } else {
      p.isWalking = false;
      const haste = hasPassive(p, "haste") ? 1.35 : 1;
      const swift = hasPassive(p, "leg_swift") ? 1.25 : 1;
      const stormSpd = hasPassive(p, "res_storm") ? 1.4 : 1;
      const slow = p.upsetStomach ? 0.72 : 1;
      p.atb += rate * p.spd * haste * swift * stormSpd * slow;
      if (p.atb >= 100) {
        p.atb = 0;
        partyAct(p);
      }
    }
  }

  const remParty = state.party.filter((p) => p.hp > 0);
  const remEnemies = state.enemies.filter((e) => e.hp > 0);
  if (remEnemies.length === 0 || remParty.length === 0) return;

  for (const e of remEnemies) {
    const target = findClosestTarget(e, remParty);
    if (!target) continue;
    const dist = Math.hypot(target.x - e.x, target.y - e.y);
    if (dist > e.attackRange) {
      moveUnitToward(e, target, dt, remEnemies);
      e.atb = Math.min(92, e.atb + rate * 0.5);
    } else {
      e.isWalking = false;
      e.atb += rate * e.spd;
      if (e.atb >= 100) {
        e.atb = 0;
        enemyAct(e);
      }
    }
  }
}

// Probabilistic Drop Table per Monster (No-drop X%, Common Y%, Rare Z%) + Stage Pity!
function checkMonsterDeath(monster) {
  if (monster.hp <= 0 && !monster.dropped) {
    monster.dropped = true;
    const dt = monster.dropTable || { none: 0.4, common: "garara", commonP: 0.5, rare: "tiger", rareP: 0.1 };
    const aliveLeft = state.enemies.filter((e) => e.hp > 0).length;
    const isLastOfStage = state.subWave >= state.maxSubWaves && aliveLeft === 0;

    const r = Math.random();
    if (r < dt.rareP) {
      // Rare drop!
      state.dropsThisStage += 1;
      spawnGroundDrop(dt.rare, monster.x, monster.y);
      state.floatTexts.push({ x: monster.x, y: monster.y - 38, text: "✨ 희귀 드랍!", color: "#da77f2", life: 1.1 });
    } else if (r < dt.rareP + dt.commonP) {
      // Common drop!
      state.dropsThisStage += 1;
      spawnGroundDrop(dt.common, monster.x, monster.y);
    } else if (isLastOfStage && state.dropsThisStage === 0) {
      // Anti-frustration pity: guarantee at least 1 drop per stage!
      state.dropsThisStage += 1;
      spawnGroundDrop(dt.common, monster.x, monster.y);
    } else {
      // No drop!
      state.floatTexts.push({ x: monster.x, y: monster.y - 26, text: "드랍 없음", color: "#868e96", life: 0.7 });
    }
  }
}

function triggerAttackVisual(attacker, target, isParty, color, projColor) {
  if (attacker.rangeType === "melee") {
    sfx.play("slash");
    attacker.swingT = 1;
    state.slashEffects.push({ x: target.x + (isParty ? -12 : 12), y: target.y - 6, dir: isParty ? 1 : -1, color, life: 1 });
  } else {
    sfx.play("shoot");
    attacker.recoil = 1;
    state.projectiles.push({ x: attacker.x + (isParty ? 22 : -22), y: attacker.y - 16, tx: target.x, ty: target.y - 14, color: projColor || color, t: 0 });
  }
}

function partyAct(unit) {
  const aliveEnemies = state.enemies.filter((e) => e.hp > 0);
  const aliveParty = state.party.filter((p) => p.hp > 0);
  if (aliveEnemies.length === 0) return;

  if (unit.humanType === "koko") {
    const hurt = [...aliveParty].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt && hurt.hp / hurt.maxHp < 0.72) {
      const heal = Math.round(unit.atk * 1.7);
      hurt.hp = Math.min(hurt.maxHp, hurt.hp + heal);
      if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += heal;
      sfx.play("pickup");
      unit.recoil = 1;
      state.projectiles.push({ x: unit.x, y: unit.y - 20, tx: hurt.x, ty: hurt.y - 20, color: "#51cf66", t: 0 });
      state.floatTexts.push({ x: hurt.x, y: hurt.y - 50, text: `+${heal}`, color: "#51cf66", life: 0.9 });
      renderPartyTab();
      renderDpsMeter();
      return;
    }
  }

  const target = findClosestTarget(unit, aliveEnemies);
  let dmg = Math.max(4, unit.atk - target.def + Math.floor(Math.random() * 5 - 2));
  let prefix = "";
  if (hasPassive(unit, "flame")) {
    dmg = Math.round(dmg * 1.5);
    prefix = "🔥";
  }
  if (hasPassive(unit, "res_storm") && Math.random() < 0.45) {
    dmg = Math.round(dmg * 2.4);
    prefix = "⚡";
  } else if (hasPassive(unit, "leg_crit") && Math.random() < 0.25) {
    dmg = Math.round(dmg * 1.8);
    prefix = "💥";
  }
  if (hasPassive(unit, "res_nova")) {
    dmg += 24;
    prefix = prefix || "🌋";
  } else if (hasPassive(unit, "leg_burn")) {
    dmg += 12;
  }

  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlash = 1;
  if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += dmg;
  triggerAttackVisual(unit, target, true, prefix ? "#ff922b" : "#ffd43b", unit.humanType === "sunny" ? "#ff6b6b" : "#74c0fc");
  state.floatTexts.push({ x: target.x, y: target.y - 52, text: `${prefix}-${dmg}`, color: "#ffd43b", life: 0.9 });

  if (target.hp <= 0) {
    if (hasPassive(unit, "res_tycoon")) {
      state.gold += 8;
      state.party.forEach((p) => { if (p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + 15); });
      state.floatTexts.push({ x: target.x, y: target.y - 70, text: "👑+8G & 힐!", color: "#ffe066", life: 0.9 });
      updateHud();
    } else if (hasPassive(unit, "leg_gold")) {
      state.gold += 4;
      state.floatTexts.push({ x: target.x, y: target.y - 70, text: "+4G", color: "#ffe066", life: 0.85 });
      updateHud();
    }
  }
  checkMonsterDeath(target);

  if (hasPassive(unit, "res_nova") && aliveEnemies.length > 1) {
    const novaDmg = Math.max(5, Math.round(dmg * 0.8));
    aliveEnemies.filter((e) => e.id !== target.id).forEach((o) => {
      o.hp = Math.max(0, o.hp - novaDmg);
      o.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += novaDmg;
      state.floatTexts.push({ x: o.x, y: o.y - 48, text: `🌋-${novaDmg}`, color: "#ff922b", life: 0.9 });
      checkMonsterDeath(o);
    });
  }

  if (hasPassive(unit, "leg_regen")) {
    unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += 6;
  }

  if (hasPassive(unit, "leg_echo") && aliveEnemies.length > 1) {
    const echoDmg = Math.max(3, Math.round(dmg * 0.4));
    aliveEnemies.filter((e) => e.id !== target.id).forEach((o) => {
      o.hp = Math.max(0, o.hp - echoDmg);
      o.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += echoDmg;
      checkMonsterDeath(o);
    });
  }

  if (unit.humanType === "zebra" && aliveEnemies.length > 1) {
    const second = findClosestTarget(unit, aliveEnemies.filter((e) => e.id !== target.id));
    if (second) {
      const sdmg = Math.max(4, Math.round(dmg * 0.75));
      second.hp = Math.max(0, second.hp - sdmg);
      second.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += sdmg;
      state.slashEffects.push({ x: second.x - 8, y: second.y - 6, dir: 1, color: "#fcc419", life: 1 });
      state.floatTexts.push({ x: second.x, y: second.y - 48, text: `🔊-${sdmg}`, color: "#fcc419", life: 0.9 });
      checkMonsterDeath(second);
    }
  }

  if (hasPassive(unit, "aoe") && aliveEnemies.length > 1) {
    const aoeDmg = Math.max(3, Math.round(dmg * 0.6));
    aliveEnemies.filter((e) => e.id !== target.id).forEach((o) => {
      o.hp = Math.max(0, o.hp - aoeDmg);
      o.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += aoeDmg;
      state.floatTexts.push({ x: o.x, y: o.y - 48, text: `❄️-${aoeDmg}`, color: "#74c0fc", life: 0.9 });
      checkMonsterDeath(o);
    });
  }

  if (hasPassive(unit, "vamp")) {
    const vamp = Math.max(3, Math.round(dmg * 0.3));
    unit.hp = Math.min(unit.maxHp, unit.hp + vamp);
    if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += vamp;
    state.floatTexts.push({ x: unit.x, y: unit.y - 48, text: `+${vamp}`, color: "#51cf66", life: 0.8 });
  }

  renderPartyTab();
  renderDpsMeter();
}

function enemyAct(enemy) {
  const aliveParty = state.party.filter((p) => p.hp > 0);
  if (aliveParty.length === 0) return;

  const target = findClosestTarget(enemy, aliveParty);
  let dmg = Math.max(3, enemy.atk - target.def + Math.floor(Math.random() * 4 - 2));
  if (hasPassive(target, "res_fortress")) dmg = Math.max(2, Math.round(dmg * 0.6));
  else if (hasPassive(target, "leg_armor")) dmg = Math.max(2, Math.round(dmg * 0.75));
  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlash = 1;

  if (hasPassive(target, "res_fortress") && enemy.hp > 0) {
    const fRef = Math.max(10, Math.round(target.def * 3.0));
    enemy.hp = Math.max(0, enemy.hp - fRef);
    enemy.hitFlash = 1;
    state.floatTexts.push({ x: enemy.x, y: enemy.y - 50, text: `🛡️-${fRef}`, color: "#ffd43b", life: 0.9 });
    checkMonsterDeath(enemy);
  }

  const pColor = enemy.sprite === "orochi" ? "#ff6b6b" : enemy.sprite === "frog" ? "#f06595" : "#74c0fc";
  triggerAttackVisual(enemy, target, false, "#ff6b6b", pColor);
  if (enemy.isBoss) state.shake = 11;

  state.floatTexts.push({ x: target.x, y: target.y - 50, text: `-${dmg}`, color: "#ff6b6b", life: 0.9 });

  if (hasPassive(target, "thorns") && enemy.hp > 0) {
    const ref = Math.max(6, Math.round(target.def * 2.2));
    enemy.hp = Math.max(0, enemy.hp - ref);
    enemy.hitFlash = 1;
    state.floatTexts.push({ x: enemy.x, y: enemy.y - 50, text: `🛡️-${ref}`, color: "#b197fc", life: 0.9 });
    checkMonsterDeath(enemy);
  }

  renderPartyTab();
}

function onBattleVictory() {
  if (state.mode === "classic" && state.stage >= CLASSIC_MAX_FLOOR) {
    state.phase = "ended";
    state.discoveredDishes.add("보석 고기");
    localStorage.setItem(STORAGE_CODEX_KEY, JSON.stringify([...state.discoveredDishes]));
    sfx.play("cook");
    showEndModal(true);
    return;
  }

  const clearGold = Math.round((6 + Math.floor(state.stage / 4)) * getFloorTierMult());
  state.gold += clearGold;

  if (state.party.some((p) => p.humanType === "jina")) {
    const biome = BIOMES[state.biomeId];
    const m = biome.monsters[Math.floor(Math.random() * biome.monsters.length)];
    spawnGroundDrop(m.dropTable.common, 620, 235);
  }

  // Scoop remaining drops, decay freshness of previous items, heal slightly, and advance to Next Stage Prep!
  state.phase = "transition";
  setTimeout(() => {
    state.groundDrops.forEach((d) => {
      if (!d.collected) collectDrop(d);
    });
    decayIngredientFreshness();
    state.party.forEach((p) => {
      p.upsetStomach = false;
      if (p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.2));
    });
    setLog(`🎉 STAGE ${state.stage} 승리! (+${clearGold}G) 다음 스테이지 준비에 들어갑니다.`);
    enterPrepStage(state.stage + 1);
  }, 750);
}

// 60FPS Loop
function loop(ts) {
  const dt = Math.min(0.05, (ts - (state.lastTime || ts)) / 1000);
  state.lastTime = ts;
  state.animClock += dt;

  if (state.phase === "battle") stepCombat(dt);

  [...state.party, ...state.enemies].forEach((u) => {
    if (u.swingT > 0) u.swingT = Math.max(0, u.swingT - dt * 5.2);
    if (u.recoil > 0) u.recoil = Math.max(0, u.recoil - dt * 5.5);
    if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 5);
  });

  state.groundDrops.forEach((d) => {
    d.age += dt;
    if (!d.collected) {
      d.vy += 680 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y >= d.groundY) {
        d.y = d.groundY;
        d.vy = -d.vy * 0.42;
        d.vx *= 0.65;
        if (Math.abs(d.vy) < 28) {
          d.vy = 0;
          d.vx = 0;
        }
      }
      d.x = Math.max(40, Math.min(canvas.width - 40, d.x));
    } else {
      d.flyT += dt * 3.4;
      d.x += (210 - d.x) * Math.min(1, dt * 11);
      d.y += (canvas.height + 20 - d.y) * Math.min(1, dt * 11);
    }
  });
  state.groundDrops = state.groundDrops.filter((d) => !d.collected || d.flyT < 1);

  state.projectiles.forEach((p) => (p.t += dt * 4.8));
  state.projectiles = state.projectiles.filter((p) => p.t < 1);

  state.slashEffects.forEach((s) => (s.life -= dt * 5.5));
  state.slashEffects = state.slashEffects.filter((s) => s.life > 0);

  state.floatTexts.forEach((f) => {
    f.y -= 36 * dt;
    f.life -= dt;
  });
  state.floatTexts = state.floatTexts.filter((f) => f.life > 0);

  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 30);

  drawCanvas();
  requestAnimationFrame(loop);
}

function getAnimatedPos(u, isParty) {
  let x = u.x;
  let y = u.y;
  if (u.swingT > 0) {
    const lunge = Math.sin(u.swingT * Math.PI) * 18;
    x += isParty ? lunge : -lunge;
  } else if (u.recoil > 0) {
    const kick = Math.sin(u.recoil * Math.PI) * 12;
    x += isParty ? -kick : kick;
  }
  return { x, y };
}

function drawPlacementGrid() {
  if (state.phase !== "prep") return;
  for (let c = 0; c < GRID_COLS.length; c++) {
    for (let r = 0; r < GRID_ROWS.length; r++) {
      const pos = cellToPos(c, r);
      const occupant = state.party.find((p) => p.gridCol === c && p.gridRow === r);
      const isSelected = occupant && occupant.id === state.selectedHunterId;

      ctx.save();
      ctx.fillStyle = isSelected ? "rgba(255, 212, 59, 0.22)" : "rgba(255, 255, 255, 0.06)";
      ctx.strokeStyle = isSelected ? "#ffd43b" : "rgba(212, 168, 83, 0.45)";
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.roundRect(pos.x - 44, pos.y - 16, 88, 38, 8);
      ctx.fill();
      ctx.stroke();

      if (!occupant) {
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.fillText(c === 1 ? "전열" : "후열", pos.x, pos.y + 6);
      }
      ctx.restore();
    }
  }
}

function drawHumanHunter(u) {
  const dead = u.hp <= 0;
  const pos = getAnimatedPos(u, true);
  const walkBob = u.isWalking && !dead ? Math.abs(Math.sin(u.walkPhase)) * -5 : 0;
  const idleBob = !u.isWalking && !dead ? Math.sin(state.animClock * 4.5 + u.x) * 2 : 0;
  const x = pos.x;
  const y = pos.y + walkBob + idleBob;
  const flash = u.hitFlash > 0;

  ctx.save();
  if (dead) ctx.globalAlpha = 0.25;

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(x, pos.y + 24, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  const stride = u.isWalking && !dead ? Math.sin(u.walkPhase) * 6 : 0;
  ctx.fillStyle = flash ? "#fff" : "#2b2d42";
  ctx.fillRect(x - 10 + stride, y + 6, 7, 16);
  ctx.fillRect(x + 3 - stride, y + 6, 7, 16);

  const outfitColors = { toro: "#f76707", koma: "#f8f9fa", koko: "#495057", sunny: "#e64980", zebra: "#e8590c", rin: "#339af0", jina: "#7950f2", marco: "#2f9e44" };
  const hairColors = { toro: "#228be6", koma: "#5c3d2e", koko: "#5c6370", sunny: "#f06595", zebra: "#fcc419", rin: "#74c0fc", jina: "#9775fa", marco: "#2b8a3e" };

  ctx.fillStyle = flash ? "#fff" : outfitColors[u.humanType] || "#4dabf7";
  ctx.fillRect(x - 14, y - 16, 28, 23);

  ctx.fillStyle = flash ? "#fff" : "#ffd8b1";
  ctx.beginPath();
  ctx.arc(x, y - 26, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = flash ? "#fff" : hairColors[u.humanType] || "#228be6";
  if (u.humanType === "koma") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - 10, y - 45, 20, 12);
    ctx.beginPath();
    ctx.arc(x - 5, y - 45, 6, 0, Math.PI * 2);
    ctx.arc(x + 5, y - 45, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(x - 13, y - 28);
    ctx.lineTo(x - 8, y - 42);
    ctx.lineTo(x, y - 36);
    ctx.lineTo(x + 7, y - 43);
    ctx.lineTo(x + 13, y - 28);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = "#111";
  ctx.fillRect(x + 2, y - 27, 2.5, 3);
  ctx.fillRect(x + 7, y - 27, 2.5, 3);

  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#f3efe6";
  ctx.fillText(u.name.split(" ").pop(), x, pos.y + 38);

  const bw = 56;
  const bx = x - bw / 2;
  const by = pos.y - 54;
  ctx.fillStyle = "#14111f";
  ctx.fillRect(bx, by, bw, 6);
  ctx.fillStyle = "#51cf66";
  ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 6);

  ctx.restore();
}

function drawTorikoMonster(e) {
  const dead = e.hp <= 0;
  const pos = getAnimatedPos(e, false);
  const walkBob = e.isWalking && !dead ? Math.abs(Math.sin(e.walkPhase)) * -6 : 0;
  const idleBob = !e.isWalking && !dead ? Math.sin(state.animClock * 4.2 + e.x) * 2.5 : 0;
  const x = pos.x;
  const y = pos.y + walkBob + idleBob;
  const flash = e.hitFlash > 0;
  const isBoss = !!e.isBoss;

  ctx.save();
  if (dead) ctx.globalAlpha = 0.22;
  else if (state.phase === "prep") ctx.globalAlpha = 0.78; // Preview tint!

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(x, pos.y + 26, isBoss ? 46 : 26, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  if (e.sprite === "gator") {
    ctx.fillStyle = flash ? "#fff" : "#2b8a3e";
    ctx.beginPath();
    ctx.ellipse(x, y, 32, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd43b";
    for (let i = -16; i <= 16; i += 12) {
      ctx.beginPath();
      ctx.moveTo(x + i - 5, y - 14);
      ctx.lineTo(x + i, y - 24);
      ctx.lineTo(x + i + 5, y - 14);
      ctx.fill();
    }
    ctx.fillStyle = flash ? "#fff" : "#37b24d";
    ctx.fillRect(x - 40, y - 5, 18, 11);
  } else if (e.sprite === "tiger") {
    ctx.fillStyle = flash ? "#fff" : "#f76707";
    ctx.beginPath();
    ctx.ellipse(x, y, 26, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#212529";
    ctx.fillRect(x - 8, y - 14, 5, 14);
    ctx.fillRect(x + 4, y - 14, 5, 14);
  } else if (e.sprite === "frog") {
    ctx.fillStyle = flash ? "#fff" : "#74b816";
    ctx.beginPath();
    ctx.arc(x, y + 2, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f06595";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 4);
    ctx.lineTo(x - 34, y);
    ctx.stroke();
  } else if (e.sprite === "orochi") {
    ctx.fillStyle = flash ? "#fff" : "#c92a2a";
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd43b";
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 18);
    ctx.lineTo(x - 20, y - 34);
    ctx.lineTo(x - 2, y - 22);
    ctx.fill();
  } else if (e.sprite === "kong") {
    ctx.fillStyle = flash ? "#fff" : "#862e38";
    ctx.beginPath();
    ctx.arc(x, y - 2, 28, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.sprite === "mammoth") {
    ctx.fillStyle = flash ? "#fff" : "#5c3d2e";
    ctx.beginPath();
    ctx.ellipse(x, y - 6, 50, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = "#fff9db";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 8);
    ctx.quadraticCurveTo(x - 68, y + 16, x - 64, y - 24);
    ctx.stroke();
  } else {
    ctx.fillStyle = flash ? "#fff" : e.sprite === "wolf" ? "#e7f5ff" : e.sprite === "penguin" ? "#339af0" : "#5c7cfa";
    ctx.beginPath();
    ctx.arc(x, y, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#a5d8ff";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = isBoss ? "#ffd43b" : "#f3efe6";
  const rTag = e.rangeType === "melee" ? "[근]" : "[원]";
  ctx.fillText(`${rTag} ${e.name}`, x, pos.y + 40);

  const bw = isBoss ? 90 : 60;
  const bx = x - bw / 2;
  const by = pos.y - (isBoss ? 60 : 44);
  ctx.fillStyle = "#14111f";
  ctx.fillRect(bx, by, bw, 6);
  ctx.fillStyle = "#ff6b6b";
  ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 6);

  ctx.restore();
}

function drawCanvas() {
  const b = BIOMES[state.biomeId];
  ctx.save();
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);

  const grad = ctx.createLinearGradient(0, 0, 0, 175);
  grad.addColorStop(0, b.skyTop);
  grad.addColorStop(1, b.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, 175);

  ctx.fillStyle = b.floor;
  ctx.fillRect(0, 175, canvas.width, canvas.height - 175);
  ctx.strokeStyle = b.floorLine;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 175);
  ctx.lineTo(canvas.width, 175);
  ctx.stroke();

  // Draw 3x3 Placement Grid during Prep!
  drawPlacementGrid();

  state.party.forEach((p) => drawHumanHunter(p));
  state.enemies.forEach((e) => drawTorikoMonster(e));

  state.slashEffects.forEach((s) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, s.life);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 5 * s.life + 1;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (s.dir > 0) ctx.arc(s.x - 10, s.y, 26, -0.9, 0.9);
    else ctx.arc(s.x + 10, s.y, 26, Math.PI - 0.9, Math.PI + 0.9);
    ctx.stroke();
    ctx.restore();
  });

  state.projectiles.forEach((p) => {
    const x = p.x + (p.tx - p.x) * p.t;
    const y = p.y + (p.ty - p.y) * p.t - Math.sin(p.t * Math.PI) * 16;
    const pt = Math.max(0, p.t - 0.12);
    ctx.save();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(p.x + (p.tx - p.x) * pt, p.y + (p.ty - p.y) * pt - Math.sin(pt * Math.PI) * 16);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  });

  state.groundDrops.forEach((d) => {
    const ing = INGREDIENTS[d.ingId];
    const bob = d.vy === 0 && !d.collected ? Math.sin(d.age * 5) * 3 : 0;
    ctx.save();
    ctx.fillStyle = "rgba(255, 212, 59, 0.28)";
    ctx.beginPath();
    ctx.arc(d.x, d.y + bob, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "24px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ing.icon, d.x, d.y + bob);
    if (!d.collected) {
      ctx.font = "bold 11px sans-serif";
      ctx.fillStyle = "#ffe8a3";
      ctx.fillText(ing.name, d.x, d.y + bob + 22);
    }
    ctx.restore();
  });

  state.floatTexts.forEach((f) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.font = "900 17px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#000";
    ctx.fillText(f.text, f.x + 1, f.y + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  });

  ctx.restore();
}

// Share one placement action between the canvas and the large, keyboard-ready buttons.
function selectFormationCell(c, r) {
  if (state.phase !== "prep") return;
  const occupant = state.party.find((p) => p.gridCol === c && p.gridRow === r);
  const selected = state.party.find((p) => p.id === state.selectedHunterId);
  if (selected && selected !== occupant) {
    if (occupant) {
      occupant.gridCol = selected.gridCol;
      occupant.gridRow = selected.gridRow;
    }
    selected.gridCol = c;
    selected.gridRow = r;
    snapPartyToGrid();
    state.selectedHunterId = null;
    sfx.play("pickup");
    saveRunState();
    setLog(`📍 ${selected.name} · ${c === 1 ? "전열" : "후열"} ${r + 1}${occupant ? " (자리 교체)" : " 이동"}`);
  } else {
    state.selectedHunterId = occupant && selected !== occupant ? occupant.id : null;
    if (state.selectedHunterId) sfx.play("drop");
  }
  renderFormationControls();
}

function handleCanvasClick(evt) {
  if (state.phase !== "prep") return;
  const rect = canvas.getBoundingClientRect();
  const mx = ((evt.clientX - rect.left) / rect.width) * canvas.width;
  const my = ((evt.clientY - rect.top) / rect.height) * canvas.height;
  for (let c = 0; c < GRID_COLS.length; c++) {
    for (let r = 0; r < GRID_ROWS.length; r++) {
      const pos = cellToPos(c, r);
      if (Math.abs(mx - pos.x) <= 46 && Math.abs(my - pos.y) <= 22) {
        selectFormationCell(c, r);
        return;
      }
    }
  }
}

function checkCanvasPickup(evt) {
  const rect = canvas.getBoundingClientRect();
  const mx = ((evt.clientX - rect.left) / rect.width) * canvas.width;
  const my = ((evt.clientY - rect.top) / rect.height) * canvas.height;
  state.groundDrops.forEach((d) => {
    if (!d.collected && Math.hypot(mx - d.x, my - d.y) < 38) collectDrop(d);
  });
}

canvas.addEventListener("mousemove", checkCanvasPickup);
canvas.addEventListener("click", (evt) => {
  checkCanvasPickup(evt);
  handleCanvasClick(evt);
});

// Always-On Cooking (1/stage + Freshness Quality!)
function getRecipeResult(a, b) {
  if (!a || !b) return null;
  const ids = [a.baseId, b.baseId].sort();
  const found = RECIPES.find((r) => {
    const s = [...r.pair].sort();
    return s[0] === ids[0] && s[1] === ids[1];
  });
  if (found) return found;
  const hp = Math.round((a.hp + b.hp) * 1.4);
  const atk = Math.round((a.atk + b.atk) * 1.4);
  const def = a.def + b.def + 2;
  return { name: GENERIC_STEW_NAME, icon: "🥘", hp, atk, def, basePrice: 32, passive: null, desc: `요리(포만2): HP +${hp}, 공격 +${atk}, 방어 +${def}` };
}

function getFreshnessQuality(a, b) {
  const avg = (a.freshness + b.freshness) / 2;
  if (avg >= 3) return { mult: 1.25, label: "★★★" };
  if (avg >= 2) return { mult: 1.0, label: "★★" };
  return { mult: 0.75, label: "★" };
}

function addToPot(uid) {
  if (state.cooksLeftThisStage <= 0) return;
  const item = state.bag.find((x) => x.uid === uid);
  if (!item || item.isDish || item.isSpoiled) return;
  const used = state.potUids.filter((u) => u === uid).length;
  if (used >= item.qty) {
    const idx = state.potUids.lastIndexOf(uid);
    if (idx !== -1) state.potUids[idx] = null;
  } else if (state.potUids[0] === null) state.potUids[0] = uid;
  else if (state.potUids[1] === null) state.potUids[1] = uid;
  else state.potUids[1] = uid;
  renderCookTab();
}

function cookNow() {
  if (state.cooksLeftThisStage <= 0) return;
  const [u0, u1] = state.potUids;
  if (!u0 || !u1) return;
  const a = state.bag.find((x) => x.uid === u0);
  const b = state.bag.find((x) => x.uid === u1);
  if (!a || !b) return;
  if (u0 === u1 && a.qty < 2) return;

  const recipe = getRecipeResult(a, b);
  const q = getFreshnessQuality(a, b);
  consumeOneFromStack(u0);
  consumeOneFromStack(u1);

  state.cooksLeftThisStage -= 1;
  state.discoveredDishes.add(recipe.name);
  localStorage.setItem(STORAGE_CODEX_KEY, JSON.stringify([...state.discoveredDishes]));

  const dishUid = addDishToBag(recipe, q.mult, q.label);
  state.potUids = [null, null];
  state.selectedBagUid = dishUid;
  sfx.play("cook");
  saveRunState();
  setLog(`🍳 [${q.label} ${recipe.name}] 완성! 먹이거나 비싸게 팔 수 있습니다.`);
  renderDeck();
}

function sellItem(uid) {
  const item = state.bag.find((x) => x.uid === uid);
  if (!item || item.isSpoiled) return;
  const price = getSellPrice(item);
  consumeOneFromStack(uid);
  state.gold += price;
  if (!state.bag.some((x) => x.uid === state.selectedBagUid)) {
    state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
  }
  sfx.play("coin");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`💰 [${item.icon} ${item.name}]을(를) ${price}G에 판매했습니다!`);
}

function feedMember(memberId, foodUid = state.selectedBagUid) {
  if (!foodUid) return;
  const food = state.bag.find((x) => x.uid === foodUid);
  if (!food) return;
  const member = state.party.find((p) => p.id === memberId);
  if (!member) return;

  const costFullness = food.isDish ? 2 : 1;
  if (member.fullness + costFullness > MAX_FULLNESS) {
    sfx.play("rot");
    setLog(`🫄 ${member.name}의 위장이 가득 찼습니다! (포만감 ${member.fullness}/${MAX_FULLNESS}, 다음 스테이지에 소화됨)`);
    return;
  }

  member.fullness += costFullness;

  if (food.isSpoiled) {
    consumeOneFromStack(foodUid);
    member.eaten += 1;
    if (hasPassive(member, "antibody") || Math.random() < 0.4) {
      member.maxHp += 28;
      member.hp = Math.min(member.maxHp, member.hp + 28);
      member.def += 4;
      if (!hasPassive(member, "antibody")) member.passives.push({ id: "antibody", label: "🧬 독항체" });
      sfx.play("cook");
      state.floatTexts.push({ x: member.x, y: member.y - 54, text: "🧬 항체 각성!", color: "#69db7c", life: 1.2 });
      setLog(`🧬 ${member.name}이(가) 상한 음식을 이겨내고 [독항체] 각성!`);
    } else {
      const loss = Math.round(member.maxHp * 0.2);
      member.hp = Math.max(8, member.hp - loss);
      member.upsetStomach = true;
      sfx.play("rot");
      state.floatTexts.push({ x: member.x, y: member.y - 54, text: `🤢 배탈! -${loss}`, color: "#ff6b6b", life: 1.2 });
      setLog(`🤢 ${member.name} 배탈! (HP -${loss}, 다음 전투 공속 저하)`);
    }
    if (!state.bag.some((x) => x.uid === state.selectedBagUid)) state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
    saveRunState();
    renderDeck();
    return;
  }

  let hpGain = food.hp;
  let atkGain = food.atk;
  let defGain = food.def;
  let syn = "";

  if (member.humanType === "toro" && food.cat === "meat") { hpGain = Math.round(hpGain * 1.4); atkGain = Math.round(atkGain * 1.4); syn = " [🍖×1.4]"; }
  else if (member.humanType === "koma" && food.isDish) { hpGain = Math.round(hpGain * 1.5); atkGain = Math.round(atkGain * 1.5); state.party.forEach((p) => (p.hp = Math.min(p.maxHp, p.hp + 30))); syn = " [🍳×1.5+파티힐]"; }
  else if (member.humanType === "koko" && food.cat === "herb") { hpGain = Math.round(hpGain * 1.5); atkGain = Math.round(atkGain * 1.5); syn = " [🌿×1.5]"; }
  else if (member.humanType === "sunny" && food.cat === "spicy") { atkGain += 10; syn = " [🌶️ATK+10]"; }
  else if (member.humanType === "rin" && food.cat === "ice") { defGain += 5; syn = " [🧊DEF+5]"; }
  if (member.humanType === "zebra") { hpGain += 20; syn += " [🔊HP+20]"; }

  member.maxHp += hpGain;
  member.hp = Math.min(member.maxHp, member.hp + hpGain + 25);
  member.atk += atkGain;
  member.def += defGain;
  member.foodHp = (member.foodHp || 0) + hpGain;
  member.foodAtk = (member.foodAtk || 0) + atkGain;
  member.foodDef = (member.foodDef || 0) + defGain;
  member.eaten += 1;
  if (food.passive && !hasPassive(member, food.passive.id)) member.passives.push(food.passive);

  consumeOneFromStack(foodUid);
  if (!state.bag.some((x) => x.uid === state.selectedBagUid)) state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;

  sfx.play("eat");
  member.recoil = 1;
  state.floatTexts.push({ x: member.x, y: member.y - 54, text: `😋 ${food.icon} 강화!`, color: "#ffd43b", life: 1.0 });
  setLog(`🍽️ ${member.name} [${food.name}] 섭취!${syn} (포만감 ${member.fullness}/${MAX_FULLNESS})`);
  saveRunState();
  renderDeck();
}

// Shop & Inheritance (Lose 50% of eaten food stats -> Gain Old Hunter's Unique Legacy Ability!)
function buyHunter(hunterId) {
  const cost = getNextRecruitCost();
  if (cost === null || state.gold < cost) return;
  state.gold -= cost;
  const tpl = HUNTER_POOL[hunterId];
  const cell = findEmptyGridCell(tpl.rangeType === "melee");
  state.party.push(instantiateHunter(hunterId, cell.col, cell.row, cost));
  state.shopCandidates = state.shopCandidates.filter((id) => id !== hunterId);
  sfx.play("cook");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`🤝 [${tpl.name}]을(를) ${cost}G에 영입했습니다! (${state.party.length}/${MAX_PARTY_SIZE}명)`);
}

function openInheritModal(newHunterId) {
  const newTpl = HUNTER_POOL[newHunterId];
  const inheritCost = 20;
  if (state.gold < inheritCost) {
    setLog(`⚠️ 계승 교체에는 ${inheritCost}G가 필요합니다!`);
    return;
  }

  el.inheritTitle.textContent = `[${newTpl.name}]에게 누구의 미식을 계승할까요? (${inheritCost}G)`;
  el.inheritList.innerHTML = "";

  state.party.forEach((oldH) => {
    const eligible = oldH.eaten >= MIN_EATEN_FOR_INHERIT;
    const inhHp = Math.round((oldH.foodHp || 0) * 0.5);
    const inhAtk = Math.round((oldH.foodAtk || 0) * 0.5);
    const inhDef = Math.round((oldH.foodDef || 0) * 0.5);
    const legacy = HUNTER_POOL[oldH.id]?.legacy;
    const prevLegacies = (oldH.passives || []).filter((p) => p.id.startsWith("leg_") || p.isPrismatic);

    // Preview if chaining this legacy will trigger a Resonance Combo!
    const nextIds = new Set([...prevLegacies.map((p) => p.id), legacy?.id]);
    const matchedRes = LEGACY_RESONANCES.find((r) => !nextIds.has(r.id) && r.req.every((id) => nextIds.has(id)));

    const card = document.createElement("div");
    card.className = `inherit-card${eligible ? "" : " locked"}`;
    card.innerHTML = `
      <div class="inh-top">${oldH.name} (먹방 ${oldH.eaten}회)</div>
      <div class="inh-stats">
        ${
          eligible
            ? `50% 계승: HP+${inhHp} / ATK+${inhAtk} / DEF+${inhDef}`
            : `🔒 음식 ${MIN_EATEN_FOR_INHERIT}회 이상 섭취해야 계승 가능! (현재 ${oldH.eaten}회)`
        }
      </div>
      <div class="inh-legacy">${legacy ? legacy.label : "🧬 계승 능력"}</div>
      ${matchedRes ? `<div class="inh-legacy" style="margin-top:4px;color:#ffe066;border:1px solid #ffd43b;">🌟 공명 발동 예정: ${matchedRes.label}</div>` : ""}
    `;
    if (eligible) {
      card.addEventListener("click", () => executeInheritance(oldH.id, newHunterId, inheritCost));
    }
    el.inheritList.appendChild(card);
  });

  el.inheritModal.classList.remove("hidden");
}

function executeInheritance(oldHunterId, newHunterId, cost) {
  const idx = state.party.findIndex((p) => p.id === oldHunterId);
  if (idx === -1 || state.gold < cost) return;

  const oldH = state.party[idx];
  const inhHp = Math.round((oldH.foodHp || 0) * 0.5);
  const inhAtk = Math.round((oldH.foodAtk || 0) * 0.5);
  const inhDef = Math.round((oldH.foodDef || 0) * 0.5);
  const legacy = HUNTER_POOL[oldH.id]?.legacy;

  state.gold -= cost;
  const freshNew = instantiateHunter(newHunterId, oldH.gridCol, oldH.gridRow, cost);
  freshNew.maxHp += inhHp;
  freshNew.hp = freshNew.maxHp;
  freshNew.atk += inhAtk;
  freshNew.def += inhDef;
  freshNew.foodHp = inhHp;
  freshNew.foodAtk = inhAtk;
  freshNew.foodDef = inhDef;

  // Chained Inheritance: carry over up to 3 previous legacy/resonance passives + add donor's legacy!
  const carried = (oldH.passives || []).filter((p) => p.id.startsWith("leg_") || p.isPrismatic).slice(0, 3);
  carried.forEach((p) => freshNew.passives.push(p));
  if (legacy && !hasPassive(freshNew, legacy.id)) freshNew.passives.push(legacy);

  // Check if Chained Legacies unlock a Resonance Combo!
  let resMsg = "";
  const ownedIds = new Set(freshNew.passives.map((p) => p.id));
  LEGACY_RESONANCES.forEach((res) => {
    if (!ownedIds.has(res.id) && res.req.every((reqId) => ownedIds.has(reqId))) {
      freshNew.passives.push(res);
      ownedIds.add(res.id);
      state.shake = 14;
      state.floatTexts.push({ x: freshNew.x, y: freshNew.y - 64, text: `🌟 공명 폭발!!`, color: "#ffe066", life: 1.6 });
      resMsg += ` 🌟연계 공명 발동: [${res.label}]!`;
    }
  });

  state.party[idx] = freshNew;
  state.shopCandidates = state.shopCandidates.filter((id) => id !== newHunterId);
  el.inheritModal.classList.add("hidden");
  sfx.play("cook");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`🧬 계승 완료! [${freshNew.name}] 50% 스탯 + [${legacy?.label}] 획득!${resMsg}`);
}

function rerollShop() {
  if (state.freeRerollAvailable) {
    state.freeRerollAvailable = false;
  } else {
    if (state.gold < 10) return;
    state.gold -= 10;
  }
  rollShopCandidates();
  sfx.play("pickup");
  saveRunState();
  updateHud();
  renderShopTab();
}

// UI Renderers
function renderFormationControls() {
  const grid = document.getElementById("formation-grid");
  const selected = state.party.find((p) => p.id === state.selectedHunterId);
  for (const button of grid.children) {
    const c = Number(button.dataset.col), r = Number(button.dataset.row);
    const occupant = state.party.find((p) => p.gridCol === c && p.gridRow === r);
    const slot = `${c === 1 ? "전열" : "후열"} ${r + 1}`;
    button.firstElementChild.textContent = slot;
    button.lastElementChild.textContent = occupant ? occupant.name.split(" ").pop() : "빈 칸";
    button.setAttribute("aria-label", `${slot}, ${occupant?.name ?? "빈 칸"}`);
    button.setAttribute("aria-pressed", String(!!occupant && selected === occupant));
    button.disabled = !occupant && !selected;
  }
}

function updateHud() {
  document.getElementById("viewport-wrap").dataset.phase = state.phase;
  const fieldPreview = document.getElementById("field-preview");
  fieldPreview.hidden = state.phase !== "prep";
  if (state.phase === "prep") {
    const ranged = state.enemies.filter((enemy) => enemy.rangeType === "ranged").length;
    fieldPreview.textContent = `첫 웨이브 · 근거리 ${state.enemies.length - ranged} / 원거리 ${ranged}`;
  }
  el.btnAuto.setAttribute("aria-pressed", String(state.autoAdvance));
  el.btnSpeed.setAttribute("aria-label", `배속 변경, 현재 ${state.speed}배`);
  const nextShift = Math.floor((state.stage - 1) / 5) * 5 + 6;
  el.btnMode.textContent = state.mode === "classic" ? "🏆 클래식 200F" : "♾️ 무한 모드";
  el.btnAuto.textContent = state.autoAdvance ? "🔁 자동: ON" : "🔁 자동: OFF";
  el.btnAuto.classList.toggle("active-auto", state.autoAdvance);
  el.hudBiome.textContent = BIOMES[state.biomeId].name;
  el.hudWave.textContent = state.mode === "classic" ? `${state.stage}F / 200F` : `${state.stage}F (무한)`;
  el.hudGold.textContent = `💰 ${state.gold}G`;
  el.waveProgressFill.style.width = state.mode === "classic" ? `${Math.min(100, (state.stage / CLASSIC_MAX_FLOOR) * 100)}%` : "100%";
  el.hudStatus.textContent =
    state.phase === "prep"
      ? "🛠️ 진형·요리·영입 세팅 중"
      : state.phase === "battle"
      ? `⚔️ AI 전투 (W${state.subWave}/${state.maxSubWaves})`
      : state.phase === "event"
      ? "⚠️ 돌발 이벤트!"
      : state.phase === "biomeChoice"
      ? "🧭 사냥터 선택!"
      : "🏁 종료";
  el.biomeNextHint.textContent = `🗺️ 현재: ${BIOMES[state.biomeId].name} · 다음 구역 이동: ${nextShift}F`;
}

function renderDeck() {
  el.partyCountBadge.textContent = `${state.party.length}/${MAX_PARTY_SIZE}`;
  el.bagCountBadge.textContent = `${state.bag.length}/${MAX_BAG_SLOTS}`;
  el.cookLeftBadge.textContent = `${state.cooksLeftThisStage}회`;
  const rCost = getNextRecruitCost();
  el.shopCostBadge.textContent = rCost ? `${rCost}G` : "MAX";
  el.codexCountBadge.textContent = `${state.discoveredDishes.size}/${RECIPES.length + 1}`;
  el.courseCountBadge.textContent = `${getCourseFilledCount()}/8`;

  renderFormationControls();
  renderPartyTab();
  renderBagTab();
  renderCookTab();
  renderShopTab();
  renderCodexTab();
  renderFullCourseTab();
}

function renderDpsMeter() {
  const maxVal = Math.max(1, ...state.party.map((p) => Math.max((state.battleStats[p.id]?.dmg || 0), (state.battleStats[p.id]?.heal || 0))));
  el.dpsRows.innerHTML = state.party
    .map((p) => {
      const st = state.battleStats[p.id] || { dmg: 0, heal: 0 };
      const isH = st.heal > st.dmg;
      const val = isH ? st.heal : st.dmg;
      return `
        <div class="dps-row">
          <div class="dps-row-head"><span>${p.name.split(" ").pop()}</span><span>${isH ? `💚${st.heal}` : `⚔️${st.dmg}`}</span></div>
          <div class="dps-bar-track"><div class="dps-bar-fill${isH ? " heal" : ""}" style="width:${Math.round((val / maxVal) * 100)}%"></div></div>
        </div>
      `;
    })
    .join("");
}

function renderPartyTab() {
  const selFood = state.bag.find((x) => x.uid === state.selectedBagUid);
  el.partyGrid.innerHTML = "";

  for (let i = 0; i < MAX_PARTY_SIZE; i++) {
    const p = state.party[i];
    if (!p) {
      const nextSlot = i === state.party.length;
      const empty = document.createElement(nextSlot ? "button" : "div");
      empty.className = "party-card empty-slot";
      if (nextSlot) {
        const cost = getNextRecruitCost();
        const shortfall = Math.max(0, cost - state.gold);
        empty.type = "button";
        empty.classList.add("recruit-slot");
        empty.innerHTML = `<strong>+ 동료 영입</strong><span>${shortfall ? `${cost}G · ${shortfall}G 부족` : `${cost}G · 영입 가능`}</span>`;
        empty.addEventListener("click", () => {
          const shopTab = document.querySelector('[data-tab="shop"]');
          shopTab.click();
          shopTab.focus();
        });
      } else {
        empty.innerHTML = `<strong>빈 자리 ${i + 1}</strong>`;
      }
      el.partyGrid.appendChild(empty);
      continue;
    }

    const hpPct = Math.max(0, Math.round((p.hp / p.maxHp) * 100));
    const rLabel = p.rangeType === "melee" ? "근" : "원";
    const refund = Math.max(10, Math.round((p.paidCost || 25) * 0.5));
    const card = document.createElement("div");
    card.className = `party-card${selFood ? " feedable" : ""}`;
    card.innerHTML = `
      <div class="p-head">
        <div class="p-portrait">${getHumanPortraitSVG(p.humanType)}</div>
        <div style="min-width:0;">
          <div class="p-name" style="font-size:12px;">${p.name.split(" ").pop()}<span class="range-pill ${p.rangeType}">${rLabel}</span></div>
          <div class="p-role" style="font-size:10px;">${p.synergyTitle}</div>
        </div>
      </div>
      <div class="fullness-row"><span>위장</span><span>${"🍗".repeat(p.fullness)}${"▫️".repeat(MAX_FULLNESS - p.fullness)}</span></div>
      <div class="p-hp-bar"><div class="p-hp-fill" style="width:${hpPct}%"></div></div>
      <div class="p-stats"><span>HP ${p.hp}/${p.maxHp}</span><span>ATK ${p.atk}</span></div>
      <div class="p-passives">${p.passives.length ? p.passives.map((ps) => `<span class="p-chip${ps.isPrismatic ? " prismatic" : ""}">${ps.label}</span>`).join("") : ""}</div>
    `;
    if (selFood) {
      card.addEventListener("click", () => feedMember(p.id, selFood.uid));
    }
    el.partyGrid.appendChild(card);
  }

  el.quickFeedList.innerHTML = "";
  if (state.bag.length === 0) {
    el.quickFeedList.innerHTML = `<span class="muted">가방이 비어 있습니다.</span>`;
  } else {
    state.bag.forEach((item) => {
      const btn = document.createElement("button");
      const expTag = item.isDish ? "★요리" : item.isSpoiled ? "🤢도박" : `⏳${item.freshness}`;
      const qtyTag = item.qty > 1 ? ` ×${item.qty}` : "";
      const expiring = !item.isDish && !item.isSpoiled && item.freshness <= 1;
      btn.className = `qf-pill${item.isDish ? " dish" : ""}${item.isSpoiled ? " spoiled" : ""}${expiring ? " expiring" : ""}${state.selectedBagUid === item.uid ? " selected" : ""}`;
      btn.textContent = `${item.icon} ${item.name}${qtyTag} (${expTag})`;
      btn.addEventListener("click", () => {
        state.selectedBagUid = state.selectedBagUid === item.uid ? null : item.uid;
        renderPartyTab();
      });
      el.quickFeedList.appendChild(btn);
    });
  }
}

function renderBagTab() {
  el.invGrid.innerHTML = "";
  for (let i = 0; i < MAX_BAG_SLOTS; i++) {
    const item = state.bag[i];
    const slot = document.createElement("div");
    if (!item) {
      slot.className = "inv-slot";
      slot.style.opacity = "0.35";
      slot.style.cursor = "default";
      slot.innerHTML = `<span class="s-name">빈 칸</span>`;
      el.invGrid.appendChild(slot);
      continue;
    }
    const expiring = !item.isDish && !item.isSpoiled && item.freshness <= 1;
    slot.className = `inv-slot${item.isDish ? " dish" : ""}${item.isSpoiled ? " spoiled" : ""}${expiring ? " expiring" : ""}${state.selectedBagUid === item.uid ? " selected" : ""}`;
    slot.innerHTML = `
      <span class="s-exp">${item.isDish ? "영구" : item.isSpoiled ? "저주" : `⏳${item.freshness}`}</span>
      <span class="s-ico">${item.icon}</span>
      <span class="s-name">${item.name}</span>
      ${item.qty > 1 ? `<span class="s-qty-badge">×${item.qty}</span>` : ""}
    `;
    slot.addEventListener("click", () => {
      state.selectedBagUid = item.uid;
      renderBagTab();
    });
    el.invGrid.appendChild(slot);
  }

  const sel = state.bag.find((x) => x.uid === state.selectedBagUid);
  if (!sel) {
    el.bagDetailPanel.innerHTML = `<div class="detail-empty">가방에서 식재료나 요리를 클릭하면<br>판매(💰) 또는 먹이기(🍽️)가 가능합니다.</div>`;
  } else {
    const price = getSellPrice(sel);
    const expInfo = sel.isDish
      ? `<div class="detail-exp" style="color:#69db7c">✨ 완성 요리 (영구 보관 · 보유 ${sel.qty}개)</div>`
      : sel.isSpoiled
      ? `<div class="detail-exp" style="color:#b2f2bb">🤢 상한 음식 (판매·폐기 불가! 먹어서 치워야 함)</div>`
      : `<div class="detail-exp" style="color:${sel.freshness <= 1 ? "#ff6b6b" : "#ffd8a8"}">⏳ 유통기한: ${sel.freshness} 스테이지 · 보유 ${sel.qty}개</div>`;

    el.bagDetailPanel.innerHTML = `
      <div class="detail-title">${sel.icon} ${sel.name}</div>
      ${expInfo}
      <div class="detail-desc">${sel.desc}</div>
      <button id="btn-sell-sel" class="sell-btn-sm" ${sel.isSpoiled ? "disabled" : ""}>
        ${sel.isSpoiled ? "🚫 상한 음식은 판매 불가 (0G)" : `💰 상점에 1개 팔기 (+${price}G)`}
      </button>
      <div class="detail-feed-btns" id="detail-feed-btns"></div>
    `;
    if (!sel.isSpoiled) {
      document.getElementById("btn-sell-sel").addEventListener("click", () => sellItem(sel.uid));
    }
    const box = document.getElementById("detail-feed-btns");
    state.party.forEach((p) => {
      const b = document.createElement("button");
      b.className = "feed-btn-sm";
      b.textContent = `🍽️ ${p.name} 먹이기 (포만 ${p.fullness}/${MAX_FULLNESS})`;
      b.addEventListener("click", () => feedMember(p.id, sel.uid));
      box.appendChild(b);
    });
  }
}

function renderCookTab() {
  el.potTitle.textContent = `🔥 구르메 냄비 (이번 스테이지 남은 요리: ${state.cooksLeftThisStage}회)`;
  const raws = state.bag.filter((x) => !x.isDish && !x.isSpoiled);
  el.cookIngGrid.innerHTML = "";
  if (raws.length === 0) {
    el.cookIngGrid.innerHTML = `<div class="muted" style="grid-column:1/-1;padding:18px;text-align:center;">보유한 신선한 생재료가 없습니다.</div>`;
  } else {
    raws.forEach((item) => {
      const inPotCount = state.potUids.filter((u) => u === item.uid).length;
      const slot = document.createElement("div");
      slot.className = `inv-slot${inPotCount > 0 ? " selected" : ""}`;
      slot.innerHTML = `
        <span class="s-exp">${inPotCount > 0 ? `냄비(${inPotCount})` : `⏳${item.freshness}`}</span>
        <span class="s-ico">${item.icon}</span>
        <span class="s-name">${item.name}</span>
        ${item.qty > 1 ? `<span class="s-qty-badge">×${item.qty}</span>` : ""}
      `;
      slot.addEventListener("click", () => addToPot(item.uid));
      el.cookIngGrid.appendChild(slot);
    });
  }

  const a = state.bag.find((x) => x.uid === state.potUids[0]);
  const b = state.bag.find((x) => x.uid === state.potUids[1]);
  el.potSlot0.innerHTML = a ? `<span style="font-size:20px">${a.icon}</span><span>${a.name}</span>` : "재료 1";
  el.potSlot0.className = `pot-slot${a ? " filled" : ""}`;
  el.potSlot1.innerHTML = b ? `<span style="font-size:20px">${b.icon}</span><span>${b.name}</span>` : "재료 2";
  el.potSlot1.className = `pot-slot${b ? " filled" : ""}`;

  if (state.cooksLeftThisStage <= 0) {
    el.potResultBox.textContent = "이번 스테이지 요리 횟수(1회)를 모두 사용했습니다!";
    el.btnCookNow.disabled = true;
  } else if (a && b) {
    const res = getRecipeResult(a, b);
    const q = getFreshnessQuality(a, b);
    if (state.discoveredDishes.has(res.name)) {
      el.potResultBox.innerHTML = `<strong>${res.icon} ${q.label} ${res.name}</strong><br>${res.desc}`;
    } else {
      el.potResultBox.innerHTML = `<strong>❓ 미지의 요리 (${q.label} ???)</strong><br>아직 도감에 없는 조합입니다!`;
    }
    el.btnCookNow.disabled = false;
  } else {
    el.potResultBox.textContent = "생재료 2개를 넣으세요 (신선도가 높을수록 ★★★ 특상 요리!)";
    el.btnCookNow.disabled = true;
  }

  el.recipeList.innerHTML = "";
  const unlocked = RECIPES.filter((r) => state.discoveredDishes.has(r.name));
  if (unlocked.length === 0) {
    el.recipeList.innerHTML = `<div class="muted" style="padding:14px;text-align:center;">발견한 특급 요리가 아직 없습니다.</div>`;
  } else {
    unlocked.forEach((r) => {
      const i0 = INGREDIENTS[r.pair[0]];
      const i1 = INGREDIENTS[r.pair[1]];
      const row = document.createElement("div");
      row.className = "recipe-row";
      row.innerHTML = `<div class="r-top">${r.icon} ${r.name}</div><div class="r-need">${i0.icon}${i0.name} + ${i1.icon}${i1.name}</div>`;
      row.addEventListener("click", () => {
        if (state.cooksLeftThisStage <= 0) return;
        const m0 = state.bag.find((x) => !x.isDish && !x.isSpoiled && x.baseId === r.pair[0]);
        const m1 = state.bag.find((x) => !x.isDish && !x.isSpoiled && x.baseId === r.pair[1] && (x.uid !== (m0 && m0.uid) || x.qty >= 2));
        if (m0 && m1) {
          state.potUids = [m0.uid, m1.uid];
          renderCookTab();
        }
      });
      el.recipeList.appendChild(row);
    });
  }
}

function renderShopTab() {
  const cost = getNextRecruitCost();
  const hasInheritDonor = state.party.some((p) => p.eaten >= MIN_EATEN_FOR_INHERIT);
  el.btnShopReroll.textContent = state.freeRerollAvailable ? "🎲 무료 리롤 (4세트!)" : "🎲 리롤 (10G)";
  el.btnShopReroll.disabled = !state.freeRerollAvailable && state.gold < 10;

  el.shopCards.innerHTML = "";
  state.shopCandidates.forEach((id) => {
    const h = HUNTER_POOL[id];
    if (!h) return;
    const rLabel = h.rangeType === "melee" ? "근거리" : "원거리";
    const card = document.createElement("div");
    card.className = "shop-card";
    card.innerHTML = `
      <div>
        <div class="shop-card-head">
          <div class="p-portrait">${getHumanPortraitSVG(h.humanType)}</div>
          <div>
            <div class="p-name">${h.name}<span class="range-pill ${h.rangeType}">${rLabel}</span></div>
            <div class="p-role">${h.role} · HP ${h.hp} / ATK ${h.atk}</div>
          </div>
        </div>
        <div class="p-trait" style="margin-top:6px;">${h.synergyTitle}</div>
        <div class="muted">${h.synergyDesc}</div>
      </div>
      <div class="shop-actions">
        ${cost !== null ? `<button class="shop-buy-btn" ${state.gold < cost ? "disabled" : ""}>💰 ${cost}G 신규 영입</button>` : ""}
        <button class="shop-inherit-btn" ${!hasInheritDonor || state.gold < 20 ? "disabled" : ""}>
          🧬 20G 연쇄 계승 ${hasInheritDonor ? "(🌟공명 가능)" : `(먹방 ${MIN_EATEN_FOR_INHERIT}회+ 필요)`}
        </button>
      </div>
    `;
    const buyBtn = card.querySelector(".shop-buy-btn");
    if (buyBtn) buyBtn.addEventListener("click", () => buyHunter(id));
    card.querySelector(".shop-inherit-btn").addEventListener("click", () => openInheritModal(id));
    el.shopCards.appendChild(card);
  });
}

function renderCodexTab() {
  el.codexGrid.innerHTML = "";
  const allEntries = [
    ...RECIPES.map((r) => ({
      name: r.name,
      icon: r.icon,
      pairText: `${INGREDIENTS[r.pair[0]].icon} ${INGREDIENTS[r.pair[0]].name} + ${INGREDIENTS[r.pair[1]].icon} ${INGREDIENTS[r.pair[1]].name}`,
      desc: r.desc,
    })),
    { name: GENERIC_STEW_NAME, icon: "🥘", pairText: "일반 생재료 2개 조합", desc: "특급 레시피 외의 조합으로 완성되는 고영양 스튜" },
  ];

  allEntries.forEach((entry) => {
    const unlocked = state.discoveredDishes.has(entry.name);
    const card = document.createElement("div");
    card.className = `codex-card ${unlocked ? "unlocked" : "locked"}`;
    card.innerHTML = unlocked
      ? `<div class="cx-top">${entry.icon} ${entry.name}</div><div class="cx-pair">${entry.pairText}</div><div class="cx-desc">${entry.desc}</div>`
      : `<div class="cx-top">❓ 미발견 요리</div><div class="cx-pair">재료: ??? + ???</div><div class="cx-desc">요리 탭에서 직접 조합해 발견하세요!</div>`;
    el.codexGrid.appendChild(card);
  });
}

function renderFullCourseTab() {
  const filled = getCourseFilledCount();
  el.setBonuses.innerHTML = SET_TIERS.map((t) => `<span class="set-chip${filled >= t.count ? " active" : ""}">${t.label}</span>`).join("");

  const knownKeys = new Set([
    ...state.discoveredDishes,
    ...state.bag.filter((x) => !x.isSpoiled).map((x) => (x.isDish ? x.baseDishName || x.name : x.baseId)),
  ]);

  el.courseGrid.innerHTML = "";
  FULL_COURSE_SLOTS.forEach((slot) => {
    const current = state.fullCourse[slot.id];
    const match = slot.accept.find((k) => knownKeys.has(k));
    const div = document.createElement("div");
    div.className = `course-slot${current ? " filled" : ""}`;
    if (current) {
      div.innerHTML = `<div class="cs-label">${slot.label}</div><div class="cs-val">${current}</div><div class="cs-hint">✅ 영구 등록</div>`;
    } else if (match) {
      const label = INGREDIENTS[match] ? `${INGREDIENTS[match].icon} ${INGREDIENTS[match].name}` : `🍳 ${match}`;
      div.innerHTML = `<div class="cs-label">${slot.label}</div><div class="cs-val" style="color:#69db7c">클릭해 등록!</div><div class="cs-hint">${label}</div>`;
      div.addEventListener("click", () => {
        state.fullCourse[slot.id] = label;
        localStorage.setItem(STORAGE_COURSE_KEY, JSON.stringify(state.fullCourse));
        sfx.play("cook");
        setLog(`🍽️ 풀코스 [${slot.label}]에 ${label} 영구 등록!`);
        renderDeck();
      });
    } else {
      div.innerHTML = `<div class="cs-label">${slot.label}</div><div class="cs-val" style="color:#6c757d">비어 있음</div><div class="cs-hint">관련 음식 획득 필요</div>`;
    }
    el.courseGrid.appendChild(div);
  });
}

function showEndModal(isWin) {
  localStorage.removeItem(STORAGE_RUN_KEY);
  el.endIcon.textContent = isWin ? "💎" : "💀";
  el.endTitle.textContent = isWin ? "리갈 맘모스 격파! 보석 고기 획득!" : `STAGE ${state.stage}에서 파티 전멸...`;
  el.endDesc.textContent = isWin
    ? "진형 배치, 식재료 경제, 위장 관리까지 완벽하게 해내며 보석 고기를 손에 넣었습니다!"
    : "신선한 식재료나 요리를 팔아 동료를 빠르게 영입하고, 적 위치에 맞춰 3×3 진형을 바꿔보세요!";
  el.endStats.innerHTML =
    `<div style="color:#ffd43b;font-weight:800;margin-bottom:6px;">💰 최종 골드: ${state.gold}G · 📖 도감: ${state.discoveredDishes.size}/${RECIPES.length + 1} · 🍽️ 풀코스: ${getCourseFilledCount()}/8</div>` +
    state.party.map((p) => `<strong>${p.name}</strong> — HP ${p.maxHp} / ATK ${p.atk} / DEF ${p.def}`).join("<br>");
  el.endModal.classList.remove("hidden");
}

// Listeners
const formationGrid = document.getElementById("formation-grid");
for (const c of [1, 0]) {
  for (let r = 0; r < GRID_ROWS.length; r++) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "formation-cell";
    button.dataset.col = c;
    button.dataset.row = r;
    button.append(document.createElement("small"), document.createElement("strong"));
    button.addEventListener("click", () => selectFormationCell(c, r));
    formationGrid.appendChild(button);
  }
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    state.activeTab = target;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
      b.setAttribute("aria-pressed", String(b === btn));
    });
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
    renderDeck();
  });
});

el.btnMode.addEventListener("click", () => {
  if (!window.confirm("모드를 바꾸면 현재 런이 끝나고 새 런을 시작합니다. 바꿀까요?")) return;
  el.btnMode.closest("details").open = false;
  state.mode = state.mode === "classic" ? "endless" : "classic";
  startNewRun();
});

el.btnAuto.addEventListener("click", () => {
  state.autoAdvance = !state.autoAdvance;
  updateHud();
  if (state.autoAdvance && state.phase === "prep") beginBattle();
});

el.btnStartBattle.addEventListener("click", beginBattle);
el.btnCookNow.addEventListener("click", cookNow);
el.btnShopReroll.addEventListener("click", rerollShop);
el.btnCancelInherit.addEventListener("click", () => el.inheritModal.classList.add("hidden"));
el.potSlot0.addEventListener("click", () => { state.potUids[0] = null; renderCookTab(); });
el.potSlot1.addEventListener("click", () => { state.potUids[1] = null; renderCookTab(); });

el.btnEventContinue.addEventListener("click", () => {
  el.eventModal.classList.add("hidden");
  enterPrepStage(state.stage);
});

el.btnSpeed.addEventListener("click", () => {
  state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 3 : 1;
  el.btnSpeed.textContent = `⏩ ${state.speed}x`;
  updateHud();
});

el.btnSound.addEventListener("click", () => {
  sfx.enabled = !sfx.enabled;
  el.btnSound.textContent = sfx.enabled ? "🔊" : "🔇";
  el.btnSound.setAttribute("aria-pressed", String(sfx.enabled));
  el.btnSound.setAttribute("aria-label", sfx.enabled ? "소리 끄기" : "소리 켜기");
});

el.btnReset.addEventListener("click", () => {
  if (!window.confirm("현재 런을 끝내고 1층부터 다시 시작할까요?")) return;
  el.btnReset.closest("details").open = false;
  startNewRun();
});
el.btnModalReset.addEventListener("click", startNewRun);

// Boot
if (loadRunState()) {
  enterPrepStage(state.stage);
  setLog(`💾 저장된 STAGE ${state.stage}부터 이어서 시작합니다!`);
} else {
  startNewRun();
}
requestAnimationFrame(loop);
