// 60FPS Loop, Vivid Toriko-Scale Biome Scenery, Human Hunters, 24+ Monsters & Impact VFX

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

  state.hitSparks.forEach((sp) => {
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 240 * dt;
    sp.life -= dt;
  });
  state.hitSparks = state.hitSparks.filter((sp) => sp.life > 0);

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

function drawBiomeScenery(b) {
  const w = canvas.width;
  const h = canvas.height;
  const horizon = 175;
  const t = state.animClock;

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizon);
  skyGrad.addColorStop(0, b.skyTop);
  skyGrad.addColorStop(1, b.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizon);

  // Scenery-specific grand natural silhouettes above horizon
  ctx.save();
  const s = b.scenery || b.id;

  if (s === "saltflats") {
    // Low golden sunset sun & salt mesas + towering salt spires
    ctx.fillStyle = "rgba(255, 225, 130, 0.35)";
    ctx.beginPath();
    ctx.arc(540, 148, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 245, 214, 0.25)";
    [130, 340, 740, 920].forEach((px, idx) => {
      const sh = 65 + (idx % 2) * 35;
      ctx.beginPath();
      ctx.moveTo(px - 22, horizon);
      ctx.lineTo(px, horizon - sh);
      ctx.lineTo(px + 20, horizon);
      ctx.closePath();
      ctx.fill();
    });
  } else if (s === "caldera") {
    // Crimson volcano silhouettes + rising steam plumes
    ctx.fillStyle = "rgba(40, 8, 12, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(180, 72);
    ctx.lineTo(240, 72);
    ctx.lineTo(420, horizon);
    ctx.lineTo(680, 58);
    ctx.lineTo(750, 58);
    ctx.lineTo(960, horizon);
    ctx.lineTo(w, 120);
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255, 235, 200, 0.16)";
    for (let i = 0; i < 6; i++) {
      const sy = ((t * 28 + i * 26) % 120);
      ctx.beginPath();
      ctx.arc(210 + Math.sin(t + i) * 14, 80 - sy * 0.4, 16 + sy * 0.12, 0, Math.PI * 2);
      ctx.arc(715 + Math.cos(t + i) * 14, 65 - sy * 0.4, 18 + sy * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (s === "crevasse") {
    // Jagged giant translucent glacier peaks
    ctx.fillStyle = "rgba(180, 242, 255, 0.28)";
    [0, 150, 290, 480, 640, 820, 960].forEach((px, i) => {
      const ph = 70 + ((i * 37) % 65);
      ctx.beginPath();
      ctx.moveTo(px - 70, horizon);
      ctx.lineTo(px, horizon - ph);
      ctx.lineTo(px + 75, horizon);
      ctx.closePath();
      ctx.fill();
    });
  } else if (s === "sporemire") {
    // Colossal glowing jungle mushrooms + spore motes
    [160, 410, 670, 890].forEach((mx, i) => {
      const stemH = 75 + (i % 2) * 30;
      ctx.fillStyle = "rgba(10, 35, 25, 0.65)";
      ctx.fillRect(mx - 10, horizon - stemH, 20, stemH);
      ctx.fillStyle = i % 2 === 0 ? "rgba(82, 224, 145, 0.45)" : "rgba(56, 217, 169, 0.35)";
      ctx.beginPath();
      ctx.ellipse(mx, horizon - stemH, 54, 22, 0, Math.PI, 0);
      ctx.fill();
    });
  } else if (s === "abyssreef") {
    // Sunlight shafts slicing ocean + coral silhouettes
    ctx.fillStyle = "rgba(114, 239, 221, 0.11)";
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(100 + i * 210, 0);
      ctx.lineTo(220 + i * 210, 0);
      ctx.lineTo(130 + i * 210, horizon);
      ctx.lineTo(20 + i * 210, horizon);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(247, 101, 163, 0.26)";
    [120, 350, 760, 960].forEach((cx, i) => {
      ctx.beginPath();
      ctx.arc(cx, horizon, 34 + (i % 2) * 14, Math.PI, 0);
      ctx.fill();
    });
  } else if (s === "thundersteppe") {
    // Golden-violet storm clouds + periodic crackling lightning bolt!
    ctx.fillStyle = "rgba(255, 190, 50, 0.18)";
    [160, 380, 620, 860].forEach((cx) => {
      ctx.beginPath();
      ctx.arc(cx, 52, 68, 0, Math.PI * 2);
      ctx.arc(cx + 55, 62, 52, 0, Math.PI * 2);
      ctx.fill();
    });
    if (Math.sin(t * 2.8) > 0.72) {
      const lx = 260 + ((Math.floor(t * 2) * 290) % 620);
      ctx.strokeStyle = "#fff9db";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(lx, 18);
      ctx.lineTo(lx - 18, 72);
      ctx.lineTo(lx + 14, 108);
      ctx.lineTo(lx - 10, horizon);
      ctx.stroke();
    }
  } else if (s === "prismcavern") {
    // Stalactites + multi-hued crystal pillars
    ctx.fillStyle = "rgba(18, 8, 38, 0.65)";
    for (let x = 40; x < w; x += 95) {
      ctx.beginPath();
      ctx.moveTo(x - 26, 0);
      ctx.lineTo(x, 42 + ((x * 7) % 45));
      ctx.lineTo(x + 26, 0);
      ctx.closePath();
      ctx.fill();
    }
    const prismColors = ["rgba(114,239,221,0.34)", "rgba(224,170,255,0.34)", "rgba(255,158,207,0.34)"];
    [140, 330, 580, 820, 960].forEach((px, i) => {
      ctx.fillStyle = prismColors[i % prismColors.length];
      ctx.beginPath();
      ctx.moveTo(px - 18, horizon);
      ctx.lineTo(px - 8, 52 + (i % 2) * 28);
      ctx.lineTo(px + 10, 44 + (i % 2) * 28);
      ctx.lineTo(px + 22, horizon);
      ctx.closePath();
      ctx.fill();
    });
  } else if (s === "cloudsea") {
    // Sunbeams + billowing bright cumulus cloud mountains
    ctx.fillStyle = "rgba(255, 250, 205, 0.25)";
    ctx.beginPath();
    ctx.arc(820, 56, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    for (let x = 20; x < w + 60; x += 110) {
      ctx.beginPath();
      ctx.arc(x, horizon - 10, 62, Math.PI, 0);
      ctx.arc(x + 54, horizon - 18, 48, Math.PI, 0);
      ctx.fill();
    }
  } else if (s === "magmariver") {
    // Dark obsidian crags + glowing magma waterfalls plunging into horizon!
    ctx.fillStyle = "rgba(22, 6, 8, 0.72)";
    ctx.fillRect(0, 46, w, horizon - 46);
    ctx.fillStyle = "rgba(255, 110, 0, 0.85)";
    [220, 610, 890].forEach((mx, i) => {
      const mw = 24 + (i % 2) * 14;
      ctx.fillRect(mx, 46, mw, horizon - 46);
      ctx.fillStyle = "rgba(255, 224, 102, 0.7)";
      ctx.fillRect(mx + 6, 46, mw - 12, horizon - 46);
      ctx.fillStyle = "rgba(255, 110, 0, 0.85)";
    });
  } else if (s === "sapforest") {
    // Colossal ancient trees + roaring waterfall + pink blossom canopies
    ctx.fillStyle = "rgba(210, 245, 255, 0.45)";
    ctx.fillRect(720, 42, 46, horizon - 42);
    ctx.fillStyle = "rgba(24, 54, 34, 0.68)";
    [110, 320, 540, 920].forEach((tx) => ctx.fillRect(tx - 16, 40, 32, horizon - 40));
    ctx.fillStyle = "rgba(255, 181, 167, 0.45)";
    [110, 320, 540, 920].forEach((tx) => {
      ctx.beginPath();
      ctx.arc(tx, 48, 66, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (s === "ambercanyon") {
    // Monumental desert red-rock mesas & stone arch
    ctx.fillStyle = "rgba(95, 25, 12, 0.55)";
    ctx.fillRect(60, 74, 150, horizon - 74);
    ctx.fillRect(790, 62, 180, horizon - 62);
    ctx.strokeStyle = "rgba(120, 38, 16, 0.75)";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.arc(470, horizon, 95, Math.PI, 0);
    ctx.stroke();
  } else if (s === "aurorasea") {
    // Undulating emerald-cyan aurora curtains + stars
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    for (let i = 0; i < 16; i++) {
      ctx.fillRect((i * 71) % w, (i * 29) % 110, 2, 2);
    }
    const aurGrad = ctx.createLinearGradient(0, 15, 0, 130);
    aurGrad.addColorStop(0, "rgba(128, 255, 219, 0.05)");
    aurGrad.addColorStop(0.5, "rgba(114, 239, 221, 0.36)");
    aurGrad.addColorStop(1, "rgba(116, 0, 184, 0.14)");
    ctx.fillStyle = aurGrad;
    ctx.beginPath();
    ctx.moveTo(0, 95);
    for (let x = 0; x <= w; x += 60) {
      ctx.lineTo(x, 65 + Math.sin(t * 1.4 + x * 0.01) * 26);
    }
    ctx.lineTo(w, horizon - 10);
    ctx.lineTo(0, horizon - 10);
    ctx.closePath();
    ctx.fill();
  } else if (s === "bamboogale") {
    // Towering emerald bamboo stalks swaying gently in canyon wind
    ctx.strokeStyle = "rgba(183, 228, 199, 0.42)";
    ctx.lineWidth = 9;
    [95, 225, 390, 560, 745, 910].forEach((bx, i) => {
      const sway = Math.sin(t * 2.2 + i) * 8;
      ctx.beginPath();
      ctx.moveTo(bx, horizon);
      ctx.lineTo(bx + sway, 18);
      ctx.stroke();
    });
  } else if (s === "meteorcrater") {
    // Crater rim ridges + diagonal glowing amethyst meteorite shards in sky
    ctx.fillStyle = "rgba(38, 14, 66, 0.65)";
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(140, 88);
    ctx.lineTo(360, 128);
    ctx.lineTo(680, 128);
    ctx.lineTo(900, 84);
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 93, 143, 0.72)";
    ctx.lineWidth = 3;
    [220, 520, 810].forEach((mx, i) => {
      const drop = ((t * 50 + i * 35) % 90);
      ctx.beginPath();
      ctx.moveTo(mx + drop, 16 + drop * 0.4);
      ctx.lineTo(mx + drop - 28, 4 + drop * 0.4);
      ctx.stroke();
    });
  } else if (s === "geysermarsh") {
    // Erupting emerald geyser steam columns
    [230, 540, 860].forEach((gx, i) => {
      const pulse = 35 + Math.abs(Math.sin(t * 2.1 + i)) * 75;
      ctx.fillStyle = "rgba(148, 210, 189, 0.38)";
      ctx.fillRect(gx - 12, horizon - pulse, 24, pulse);
      ctx.fillStyle = "rgba(233, 216, 166, 0.45)";
      ctx.beginPath();
      ctx.arc(gx, horizon - pulse, 24, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (s === "crimsonfalls") {
    // Monumental twin cliffside crimson-sunset waterfalls
    ctx.fillStyle = "rgba(75, 16, 20, 0.6)";
    ctx.fillRect(40, 48, 200, horizon - 48);
    ctx.fillRect(780, 42, 230, horizon - 42);
    ctx.fillStyle = "rgba(144, 224, 239, 0.55)";
    ctx.fillRect(150, 48, 46, horizon - 48);
    ctx.fillRect(830, 42, 54, horizon - 42);
  } else if (s === "sandsea") {
    // Sweeping golden dunes layered along horizon + radiant desert sun
    ctx.fillStyle = "rgba(255, 220, 110, 0.45)";
    ctx.beginPath();
    ctx.arc(820, 62, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(252, 163, 17, 0.35)";
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.quadraticCurveTo(260, 95, 520, horizon);
    ctx.quadraticCurveTo(790, 102, w, horizon);
    ctx.fill();
  } else if (s === "redwoodcanopy") {
    // Colossal ancient sequoia trunks rising past top of sky + high canopy foliage
    ctx.fillStyle = "rgba(48, 28, 16, 0.62)";
    [120, 390, 710, 950].forEach((rx) => ctx.fillRect(rx - 28, 0, 56, horizon));
    ctx.fillStyle = "rgba(144, 169, 85, 0.45)";
    [120, 390, 710, 950].forEach((rx) => {
      ctx.beginPath();
      ctx.arc(rx, 24, 86, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (s === "obsidianpeak") {
    // Sharp obsidian alpine peaks with snow caps
    [150, 420, 690, 940].forEach((px, i) => {
      const ph = 85 + (i % 2) * 32;
      ctx.fillStyle = "rgba(28, 32, 44, 0.72)";
      ctx.beginPath();
      ctx.moveTo(px - 110, horizon);
      ctx.lineTo(px, horizon - ph);
      ctx.lineTo(px + 110, horizon);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(224, 251, 252, 0.55)";
      ctx.beginPath();
      ctx.moveTo(px - 28, horizon - ph + 28);
      ctx.lineTo(px, horizon - ph);
      ctx.lineTo(px + 28, horizon - ph + 28);
      ctx.closePath();
      ctx.fill();
    });
  } else if (s === "biolagoon") {
    // Crescent moon + neon plankton wave ribbons near water horizon
    ctx.fillStyle = "rgba(220, 255, 245, 0.7)";
    ctx.beginPath();
    ctx.arc(840, 48, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 245, 212, 0.48)";
    ctx.lineWidth = 4;
    for (let y = 128; y <= 165; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y + Math.sin(t * 2 + y) * 5);
      ctx.lineTo(w, y + Math.cos(t * 2 + y) * 5);
      ctx.stroke();
    }
  } else if (s === "sulfurbadlands") {
    // Golden jagged sulfur crystal monoliths
    ctx.fillStyle = "rgba(249, 199, 79, 0.45)";
    [140, 370, 650, 880].forEach((sx, i) => {
      const sh = 68 + (i % 2) * 34;
      ctx.beginPath();
      ctx.moveTo(sx - 24, horizon);
      ctx.lineTo(sx - 6, horizon - sh);
      ctx.lineTo(sx + 18, horizon - sh + 12);
      ctx.lineTo(sx + 28, horizon);
      ctx.closePath();
      ctx.fill();
    });
  } else if (s === "monsoonarch") {
    // Swirling cyclone wall clouds framing calm sunlit center eye
    ctx.fillStyle = "rgba(255, 220, 130, 0.35)";
    ctx.beginPath();
    ctx.arc(530, 52, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(168, 218, 220, 0.32)";
    [90, 210, 850, 970].forEach((cx) => {
      ctx.beginPath();
      ctx.arc(cx, 90, 85, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.restore();

  // Floor & Toriko-style contrast horizon line
  const floorGrad = ctx.createLinearGradient(0, horizon, 0, h);
  floorGrad.addColorStop(0, b.floor);
  floorGrad.addColorStop(1, "#0d0b14");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Subtle depth stripes / floor accents
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = b.floorLine;
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(80 + i * 260, 215 + (i % 2) * 44, 130, 5);
  }
  ctx.restore();

  ctx.strokeStyle = b.floorLine;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  ctx.lineTo(w, horizon);
  ctx.stroke();

  // Ambient floating particles matched to biome
  ctx.save();
  for (let i = 0; i < 12; i++) {
    const px = ((i * 97 + t * (16 + (i % 3) * 8)) % (w - 40)) + 20;
    const py = ((i * 53 + Math.sin(t * 1.8 + i) * 28 + t * (s === "crevasse" ? 22 : -18)) % (horizon - 20) + (horizon - 20)) % (horizon - 20) + 12;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = b.accent || "#ffe066";
    ctx.beginPath();
    ctx.arc(px, py, (i % 2) + 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Clean Capture Level & Regional Trait badges inside upper sky (never covers units)
  ctx.save();
  const capText = `포획 Lv.${state.stage} · ${b.name}`;
  ctx.font = "800 12px Pretendard, sans-serif";
  const tw = ctx.measureText(capText).width;
  ctx.fillStyle = "rgba(10, 9, 18, 0.72)";
  ctx.strokeStyle = b.floorLine;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(14, 10, tw + 22, 26, 13);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = b.accent || "#ffe8a3";
  ctx.textBaseline = "middle";
  ctx.fillText(capText, 25, 23);

  if (b.trait) {
    const trText = `${b.trait.label}: ${b.trait.desc}`;
    ctx.font = "700 11px Pretendard, sans-serif";
    const trW = ctx.measureText(trText).width;
    ctx.fillStyle = "rgba(10, 9, 18, 0.62)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(14, 40, trW + 18, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f1f3f5";
    ctx.fillText(trText, 23, 51);
  }
  ctx.restore();
}

function drawPlacementGrid() {
  if (state.phase !== "prep") return;
  for (let c = 0; c < GRID_COLS.length; c++) {
    for (let r = 0; r < GRID_ROWS.length; r++) {
      const pos = cellToPos(c, r);
      const occupant = state.party.find((p) => p.gridCol === c && p.gridRow === r);
      const isSelected = occupant && occupant.id === state.selectedHunterId;

      ctx.save();
      ctx.fillStyle = isSelected ? "rgba(255, 212, 59, 0.24)" : "rgba(255, 255, 255, 0.07)";
      ctx.strokeStyle = isSelected ? "#ffd43b" : "rgba(212, 168, 83, 0.5)";
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.roundRect(pos.x - 44, pos.y - 16, 88, 38, 8);
      ctx.fill();
      ctx.stroke();

      if (!occupant) {
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(255,255,255,0.34)";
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

  const outfitColors = {
    bardo: "#f76707", mina: "#f8f9fa", serin: "#495057", kain: "#e64980", bram: "#e8590c", arin: "#339af0", luna: "#7950f2", marco: "#2f9e44",
    torin: "#5c7cfa", yuna: "#20c997", dante: "#d9480f", claire: "#e599f7", gael: "#862e9c", vera: "#5c940d", jin: "#212529", oscar: "#f08c00",
  };
  const hairColors = {
    bardo: "#228be6", mina: "#5c3d2e", serin: "#5c6370", kain: "#f06595", bram: "#fcc419", arin: "#74c0fc", luna: "#9775fa", marco: "#2b8a3e",
    torin: "#dbe4ff", yuna: "#12b886", dante: "#ff922b", claire: "#f3d9fa", gael: "#fcc419", vera: "#94d82d", jin: "#ced4da", oscar: "#ffe066",
  };

  ctx.fillStyle = flash ? "#fff" : outfitColors[u.humanType] || "#4dabf7";
  ctx.fillRect(x - 14, y - 16, 28, 23);

  ctx.fillStyle = flash ? "#fff" : "#ffd8b1";
  ctx.beginPath();
  ctx.arc(x, y - 26, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = flash ? "#fff" : hairColors[u.humanType] || "#228be6";
  if (u.humanType === "mina") {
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
  if ((u.shield || 0) > 0 && !dead) {
    ctx.fillStyle = "#74c0fc";
    ctx.fillRect(bx, by - 4, bw * Math.min(1, u.shield / u.maxHp), 3);
  }

  ctx.restore();
}

function drawMonster(e) {
  const dead = e.hp <= 0;
  const pos = getAnimatedPos(e, false);
  const walkBob = e.isWalking && !dead ? Math.abs(Math.sin(e.walkPhase)) * -6 : 0;
  const idleBob = !e.isWalking && !dead ? Math.sin(state.animClock * 4.2 + e.x) * 2.5 : 0;
  const x = pos.x;
  const y = pos.y + walkBob + idleBob;
  const flash = e.hitFlash > 0;
  const isBoss = !!e.isBoss;
  const sc = e.sprite;

  ctx.save();
  if (dead) ctx.globalAlpha = 0.22;
  else if (state.phase === "prep") ctx.globalAlpha = 0.82;

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(x, pos.y + 26, isBoss ? 48 : 26, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  if (sc === "scorpion" || sc === "reefcrab" || sc === "crystalpango" || sc === "meteorshell" || sc === "typhoonclam" || sc === "sulfurdillo" || sc === "neonsquash") {
    const bodyCols = { scorpion: "#ced4da", reefcrab: "#ff6b6b", crystalpango: "#9775fa", meteorshell: "#7b2cbf", typhoonclam: "#4dabf7", sulfurdillo: "#f59f00", neonsquash: "#00f5d4" };
    const rimCols = { scorpion: "#f59f00", reefcrab: "#ffd8a8", crystalpango: "#72efdd", meteorshell: "#ff5d8f", typhoonclam: "#ffd166", sulfurdillo: "#ffe066", neonsquash: "#9ef01a" };
    ctx.fillStyle = flash ? "#fff" : bodyCols[sc];
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 28, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rimCols[sc];
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x - 24, y - 4, 8, 0.3, Math.PI * 1.7);
    ctx.stroke();
  } else if (sc === "eel" || sc === "glassviper" || sc === "centipede" || sc === "dustviper" || sc === "duneshark" || sc === "torrentsalmon") {
    const eelCols = { eel: "#748ffc", glassviper: "#a5d8ff", centipede: "#5c940d", dustviper: "#e67700", duneshark: "#f4a261", torrentsalmon: "#ff6b6b" };
    ctx.fillStyle = flash ? "#fff" : eelCols[sc];
    ctx.beginPath();
    ctx.ellipse(x, y, 33, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe066";
    ctx.beginPath();
    ctx.arc(x - 20, y - 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (sc === "snapper" || sc === "stagtitan" || sc === "titansloth" || sc === "cliffotter") {
    const domeCols = { snapper: "#862e38", stagtitan: "#5c471f", titansloth: "#6c584c", cliffotter: "#bc6c25" };
    ctx.fillStyle = flash ? "#fff" : domeCols[sc];
    ctx.beginPath();
    ctx.arc(x, y + 4, 29, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = sc === "snapper" ? "#ff922b" : "#ffd43b";
    ctx.fillRect(x - 16, y - 16, 28, 5);
  } else if (sc === "beetle" || sc === "ashcicada" || sc === "bamboomantis" || sc === "sandscarab") {
    const bugCols = { beetle: "#c92a2a", ashcicada: "#e8590c", bamboomantis: "#40c057", sandscarab: "#f59f00" };
    ctx.fillStyle = flash ? "#fff" : bugCols[sc];
    ctx.beginPath();
    ctx.ellipse(x, y, 22, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd43b";
    ctx.fillRect(x - 28, y - 4, 12, 4);
  } else if (sc === "rimetusk" || sc === "kingboar" || sc === "stormbull" || sc === "canyonlion" || sc === "windlynx" || sc === "peakram" || sc === "fumejackal") {
    const r = isBoss ? 46 : 27;
    const beastCols = { kingboar: "#6e4726", rimetusk: "#74c0fc", stormbull: "#e67700", canyonlion: "#c92a2a", windlynx: "#52b788", peakram: "#adb5bd", fumejackal: "#e9c46a" };
    ctx.fillStyle = flash ? "#fff" : beastCols[sc];
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = isBoss ? 4 : 2.5;
    ctx.stroke();
    ctx.fillStyle = "#fff9db";
    ctx.beginPath();
    ctx.moveTo(x - r + 4, y + 4);
    ctx.lineTo(x - r - 15, y - 12);
    ctx.lineTo(x - r + 10, y - 2);
    ctx.fill();
  } else if (sc === "miretoad" || sc === "prismnewt" || sc === "petalape" || sc === "gravgecko") {
    const ampCols = { miretoad: "#5c940d", prismnewt: "#845ef7", petalape: "#f06595", gravgecko: "#b197fc" };
    ctx.fillStyle = flash ? "#fff" : ampCols[sc];
    ctx.beginPath();
    ctx.arc(x, y + 3, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe066";
    ctx.beginPath();
    ctx.arc(x - 8, y - 14, 5.5, 0, Math.PI * 2);
    ctx.arc(x + 6, y - 14, 5.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (sc === "lanternmaw" || sc === "aurorajelly" || sc === "lagoonocto") {
    const seaCols = { lanternmaw: "#364fc7", aurorajelly: "#3bc9db", lagoonocto: "#7048e8" };
    ctx.fillStyle = flash ? "#fff" : seaCols[sc];
    ctx.beginPath();
    ctx.arc(x, y, 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#80ffdb";
    ctx.beginPath();
    ctx.arc(x - 22, y - 18, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (sc === "stormbird" || sc === "skyray" || sc === "skyroc" || sc === "steamstork" || sc === "gliderfox" || sc === "ironeagle" || sc === "cyclonefish") {
    const wingCols = { stormbird: "#fab005", skyray: "#4dabf7", skyroc: "#f8f9fa", steamstork: "#94d2bd", gliderfox: "#a7c957", ironeagle: "#868e96", cyclonefish: "#74c0fc" };
    ctx.fillStyle = flash ? "#fff" : wingCols[sc];
    ctx.beginPath();
    ctx.moveTo(x - 32, y);
    ctx.lineTo(x, y - 18);
    ctx.lineTo(x + 32, y - 6);
    ctx.lineTo(x + 6, y + 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (sc === "magmadrake" || sc === "glacierorca" || sc === "geysercroc") {
    ctx.fillStyle = flash ? "#fff" : sc === "magmadrake" ? "#2b2d42" : sc === "glacierorca" ? "#1864ab" : "#0a9396";
    ctx.beginPath();
    ctx.ellipse(x, y, 34, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = sc === "magmadrake" ? "#ff6d00" : sc === "glacierorca" ? "#72efdd" : "#e9d8a6";
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (sc === "hydra" || sc === "kraken") {
    ctx.fillStyle = flash ? "#fff" : sc === "hydra" ? "#2b8a3e" : "#862e9c";
    ctx.beginPath();
    ctx.ellipse(x, y - 4, 46, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#74c0fc";
    ctx.lineWidth = 3.5;
    ctx.stroke();
  } else {
    // 200F Mammoth Final Boss
    ctx.fillStyle = flash ? "#fff" : "#5c3d2e";
    ctx.beginPath();
    ctx.ellipse(x, y - 6, 52, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = "#fff9db";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 8);
    ctx.quadraticCurveTo(x - 68, y + 16, x - 64, y - 24);
    ctx.stroke();
  }

  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = isBoss ? "#ffd43b" : "#f3efe6";
  const roleMap = { breaker: "[근·돌파]", sniper: "[원·저격]", viper: "[원·약점]" };
  const rTag = roleMap[e.aiRole] || (e.rangeType === "melee" ? "[근]" : "[원]");
  ctx.fillText(`${rTag} ${e.name}`, x, pos.y + 40);

  const bw = isBoss ? 92 : 60;
  const bx = x - bw / 2;
  const by = pos.y - (isBoss ? 62 : 44);
  ctx.fillStyle = "#14111f";
  ctx.fillRect(bx, by, bw, 6);
  ctx.fillStyle = "#ff6b6b";
  ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 6);

  ctx.restore();
}

function drawCanvas() {
  const b = BIOMES[state.biomeId] || BIOMES.saltflats;
  ctx.save();
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);

  drawBiomeScenery(b);
  drawPlacementGrid();

  state.party.forEach((p) => drawHumanHunter(p));
  state.enemies.forEach((e) => drawMonster(e));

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

  state.hitSparks.forEach((sp) => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, sp.life * 2.5));
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
    ctx.fill();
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
    if (!ing) return;
    const bob = d.vy === 0 && !d.collected ? Math.sin(d.age * 5) * 3 : 0;
    ctx.save();
    ctx.fillStyle = d.isPrime ? "rgba(218, 119, 242, 0.42)" : "rgba(255, 212, 59, 0.28)";
    ctx.beginPath();
    ctx.arc(d.x, d.y + bob, d.isPrime ? 21 : 19, 0, Math.PI * 2);
    ctx.fill();
    if (d.isPrime) {
      ctx.strokeStyle = "#ffd43b";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.font = "24px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ing.icon, d.x, d.y + bob);
    if (!d.collected) {
      ctx.font = "bold 11px sans-serif";
      ctx.fillStyle = d.isPrime ? "#f3d9fa" : "#ffe8a3";
      ctx.fillText(d.isPrime ? `✨특상 ${ing.name}` : ing.name, d.x, d.y + bob + 22);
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
