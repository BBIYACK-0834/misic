// Original expedition artwork. If an image is unavailable the game keeps its existing renderer.
const ExpeditionArt = (() => {
  const assets = {
    saltflats: ["saltflats.svg"],
    bardo: ["bardo.svg", 92, 96, 85 / 182, 171 / 180],
    scorpion: ["scorpion.svg", 104, 78, 90 / 180, 144 / 150],
    eel: ["eel.svg", 98, 65, 0.51, 0.91],
  };
  const embedded = document.getElementById("expedition-art-data");
  const sources = embedded ? JSON.parse(embedded.textContent) : {};
  for (const entry of Object.values(assets)) {
    try {
      const image = new Image();
      image.src = sources[entry[0]] || new URL(`assets/art/${entry[0]}`, document.baseURI).href;
      entry.push(image);
    } catch {
      entry.push(null);
    }
  }

  function imageReady(entry) {
    const image = entry?.at(-1);
    return image?.complete && image.naturalWidth > 0 ? image : null;
  }

  function background(ctx, biomeId, w, h, time) {
    const image = biomeId === "saltflats" ? imageReady(assets.saltflats) : null;
    if (!image) return false;
    ctx.drawImage(image, 0, 0, w, h);
    ctx.save();
    ctx.fillStyle = "#f5deb0";
    // Deterministic drifting salt flakes: no effect on the combat random stream.
    for (let i = 0; i < 26; i++) {
      const px = ((i * 139 + time * (9 + (i % 4) * 4)) % (w + 32)) - 16;
      const py = 62 + ((i * 71) % 155) + Math.sin(i + time * .52) * 8;
      ctx.globalAlpha = .22 + (i % 3) * .1;
      ctx.beginPath();
      ctx.arc(px, py, i % 4 === 0 ? 1.5 : .8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return true;
  }

  function actor(ctx, key, x, groundY, flash) {
    const data = assets[key];
    const image = key !== "saltflats" && imageReady(data);
    if (!image) return null;
    const [, w, h, anchorX, anchorY] = data;
    const zoom = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    const width = image.naturalWidth * zoom;
    const height = image.naturalHeight * zoom;
    ctx.save();
    if (flash) ctx.filter = "brightness(1.7) saturate(.6)";
    ctx.drawImage(image, x - width * anchorX, groundY - height * anchorY, width, height);
    ctx.restore();
    return groundY - height * anchorY;
  }

  function portrait(key) {
    return key === "bardo" ? assets.bardo.at(-1)?.src : null;
  }

  return { background, actor, portrait };
})();
