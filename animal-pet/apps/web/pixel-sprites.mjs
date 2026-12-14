/**
 * Sunlit cozy home-terrarium pixel room & 64x64 dog/cat sprite renderer.
 * Stops playful animations immediately when emergencyMode is active.
 */

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawRoomBackdrop(ctx, W, H, { species, sky, tick, form }) {
  // Warm sunlit cream wall
  px(ctx, 0, 0, W, H * 0.64, "#F5ECD9");
  px(ctx, 0, H * 0.61, W, 6, "#E3D3B8");

  // Oak wooden floor with horizontal planks
  px(ctx, 0, H * 0.64, W, H * 0.36, "#DFC29B");
  for (let y = Math.floor(H * 0.64); y < H; y += 11) {
    px(ctx, 0, y, W, 1, "#C9A87E");
  }
  for (let x = 28; x < W; x += 52) {
    px(ctx, x, H * 0.64, 1, 11, "#C9A87E");
    px(ctx, (x + 24) % W, H * 0.64 + 11, 1, 11, "#C9A87E");
  }

  // Sunlit window in upper center-left
  const wx = 92;
  const wy = 22;
  const ww = 128;
  const wh = 70;
  px(ctx, wx - 5, wy - 5, ww + 10, wh + 10, "#9E7854");
  const skyColor =
    sky === "rain"
      ? "#72879D"
      : sky === "snow"
        ? "#A8BDD4"
        : sky === "dust"
          ? "#D6B88D"
          : sky === "hot"
            ? "#F5C47B"
            : "#9ED4F2";
  px(ctx, wx, wy, ww, wh, skyColor);

  // Sky animation inside window
  if (sky === "clear" || sky === "hot") {
    const sunX = wx + ww - 26;
    px(ctx, sunX, wy + 10, 14, 14, sky === "hot" ? "#FFF2B2" : "#FFE694");
    const cloudOffset = Math.floor((tick * 0.4) % (ww + 30)) - 24;
    px(ctx, wx + cloudOffset, wy + 18, 22, 7, "rgba(255,255,255,0.85)");
    px(ctx, wx + cloudOffset + 4, wy + 14, 12, 4, "rgba(255,255,255,0.85)");
    // Soft sunbeam across the floor
    ctx.fillStyle = sky === "hot" ? "rgba(255, 226, 150, 0.25)" : "rgba(255, 248, 214, 0.28)";
    ctx.beginPath();
    ctx.moveTo(wx, wy + wh);
    ctx.lineTo(wx + ww, wy + wh);
    ctx.lineTo(wx + ww + 34, H);
    ctx.lineTo(wx - 12, H);
    ctx.closePath();
    ctx.fill();
  } else if (sky === "rain") {
    for (let i = 0; i < 14; i += 1) {
      const rx = wx + ((i * 19 + tick * 2) % ww);
      const ry = wy + ((i * 13 + tick * 4) % wh);
      px(ctx, rx, ry, 2, 7, "#D6ECFF");
    }
  } else if (sky === "snow") {
    for (let i = 0; i < 16; i += 1) {
      const sx = wx + ((i * 17 + tick) % ww);
      const sy = wy + ((i * 11 + tick * 2) % wh);
      px(ctx, sx, sy, 3, 3, "#FFFFFF");
    }
  } else if (sky === "dust") {
    px(ctx, wx, wy + 34, ww, 36, "rgba(184, 147, 94, 0.35)");
  }

  // Window mullions & sill
  px(ctx, wx + ww / 2 - 2, wy, 4, wh, "#B38A62");
  px(ctx, wx, wy + wh / 2 - 2, ww, 4, "#B38A62");
  px(ctx, wx - 8, wy + wh + 3, ww + 16, 6, "#85603F");

  // Potted leafy plant (safe palm silhouette)
  px(ctx, 26, 102, 22, 18, "#C97A4B");
  px(ctx, 24, 98, 26, 5, "#D98E60");
  px(ctx, 34, 82, 5, 16, "#3C8862");
  px(ctx, 26, 86, 10, 6, "#4DA074");
  px(ctx, 38, 84, 12, 6, "#4DA074");
  px(ctx, 30, 76, 12, 6, "#5FB586");

  // Species-specific room props
  if (species === "cat") {
    // Cozy wooden cat tower on the right
    px(ctx, 250, 118, 48, 8, "#B88C5D");
    px(ctx, 270, 74, 8, 44, "#D7B98D");
    px(ctx, 254, 68, 42, 7, "#E8D3B0");
    px(ctx, 258, 92, 24, 22, "#C9A173");
    px(ctx, 263, 98, 14, 12, "#5E432C");
    // Ceramic water fountain
    px(ctx, 56, 144, 24, 10, "#5FA896");
    px(ctx, 60, 142, 16, 4, "#BEE9F7");
  } else {
    // Dog round apricot cushion + wall leash hook
    px(ctx, 242, 134, 52, 18, "#E2924A");
    px(ctx, 248, 138, 40, 10, "#F5BD82");
    px(ctx, 258, 42, 18, 6, "#85603F");
    px(ctx, 265, 48, 4, 22, "#3F8C6E");
    px(ctx, 263, 68, 8, 5, "#D9A441");
    // Water bowl
    px(ctx, 58, 146, 22, 8, "#3F8C6E");
    px(ctx, 61, 145, 16, 3, "#BEE9F7");
  }

  // Form II / III decorative emblem & warm aura
  if (form >= 2) {
    px(ctx, 18, 34, 42, 26, "#FFFDF8");
    px(ctx, 18, 34, 42, 2, "#B38A62");
    px(ctx, 18, 58, 42, 2, "#B38A62");
    px(ctx, 26, 42, 26, 3, "#E2924A");
    px(ctx, 26, 49, 18, 3, "#3F8C6E");
  }
  if (form >= 3) {
    px(ctx, 36, 26, 6, 6, "#F5C242");
  }
}

function drawPetSprite(ctx, cx, cy, { species, flip, hopY, tailWag, emotion, form }) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy - hopY));
  if (flip) ctx.scale(-1, 1);

  // Soft floor shadow (stays grounded)
  ctx.fillStyle = "rgba(38, 32, 26, 0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 20 + hopY, 19, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const isCat = species === "cat";
  const bodyColor = isCat ? "#F3DEC0" : "#E5A158";
  const bellyColor = "#FFF7E8";
  const outline = "#3A2B1F";
  const earInner = isCat ? "#F0A8A0" : "#C97A42";

  // Tail (gentle wag)
  const wag = Math.round(Math.sin(tailWag) * 2);
  if (isCat) {
    px(ctx, -20, -2 + wag, 6, 14, outline);
    px(ctx, -19, -1 + wag, 4, 12, bodyColor);
    px(ctx, -22, -6 + wag, 5, 6, bodyColor);
  } else {
    px(ctx, -19, 0 + wag, 8, 8, outline);
    px(ctx, -18, 1 + wag, 6, 6, bodyColor);
  }

  // Body
  px(ctx, -14, -2, 28, 20, outline);
  px(ctx, -12, 0, 24, 16, bodyColor);
  px(ctx, -6, 4, 14, 11, bellyColor);

  // Paws
  px(ctx, -10, 16, 6, 5, outline);
  px(ctx, -9, 16, 4, 4, bellyColor);
  px(ctx, 5, 16, 6, 5, outline);
  px(ctx, 6, 16, 4, 4, bellyColor);

  // Scarf (Form I+)
  px(ctx, -10, -2, 22, 5, form >= 3 ? "#D9A441" : "#2F7D5F");

  // Head
  px(ctx, -13, -24, 28, 24, outline);
  px(ctx, -11, -22, 24, 20, bodyColor);
  px(ctx, -7, -11, 18, 8, bellyColor);

  // Ears
  if (isCat) {
    px(ctx, -13, -32, 9, 10, outline);
    px(ctx, -11, -30, 5, 8, bodyColor);
    px(ctx, -10, -28, 3, 5, earInner);
    px(ctx, 6, -32, 9, 10, outline);
    px(ctx, 8, -30, 5, 8, bodyColor);
    px(ctx, 9, -28, 3, 5, earInner);
  } else {
    px(ctx, -15, -28, 8, 12, outline);
    px(ctx, -13, -26, 5, 9, earInner);
    px(ctx, 9, -28, 8, 12, outline);
    px(ctx, 10, -26, 5, 9, earInner);
  }

  // Eyes & snout
  if (emotion === "happy") {
    px(ctx, -6, -15, 5, 2, outline);
    px(ctx, 5, -15, 5, 2, outline);
  } else {
    px(ctx, -5, -17, 4, 4, outline);
    px(ctx, -4, -17, 1, 1, "#FFFFFF");
    px(ctx, 6, -17, 4, 4, outline);
    px(ctx, 7, -17, 1, 1, "#FFFFFF");
  }
  // Cheek blush
  px(ctx, -9, -11, 3, 2, "#F2A59B");
  px(ctx, 10, -11, 3, 2, "#F2A59B");
  // Nose
  px(ctx, 1, -11, 3, 2, outline);

  ctx.restore();
}

export function mountTerrariumStage(canvas, getVisualState) {
  const ctx = canvas.getContext("2d");
  canvas.width = 320;
  canvas.height = 208;
  let tick = 0;
  let petX = 160;
  let targetX = 160;
  let flip = false;
  let hopFrames = 0;
  let lastWalkAt = Date.now();
  let rafId = null;

  function triggerHop() {
    hopFrames = 24;
  }

  function frame() {
    const st = getVisualState();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (!st.emergency && !reduced) {
      tick += 1;
      const now = Date.now();
      const interval = Math.max(1500, Number(st.walkIntervalMs ?? 4200));
      if (now - lastWalkAt > interval) {
        lastWalkAt = now;
        targetX = 96 + Math.random() * 130;
      }
      const dx = targetX - petX;
      if (Math.abs(dx) > 1.2) {
        petX += Math.sign(dx) * 0.55;
        flip = dx < 0;
      }
      if (hopFrames > 0) hopFrames -= 1;
    } else {
      hopFrames = 0;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawRoomBackdrop(ctx, canvas.width, canvas.height, {
      species: st.species ?? "dog",
      sky: st.sky ?? "clear",
      tick,
      form: st.form ?? 1,
    });
    const hopY = hopFrames > 0 ? Math.abs(Math.sin((hopFrames / 24) * Math.PI * 2)) * 9 : 0;
    drawPetSprite(ctx, petX, 152, {
      species: st.species ?? "dog",
      flip,
      hopY,
      tailWag: st.emergency ? 0 : tick * 0.12,
      emotion: st.emotion ?? "calm",
      form: st.form ?? 1,
    });
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);
  return {
    triggerHop,
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
    },
  };
}
