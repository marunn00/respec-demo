const PAL = {
  ink: "#1B2430",
  ivory: "#F6F7F2",
  cobalt: "#335CD6",
  amber: "#E59A38",
  emerald: "#2C9A73",
  wood: "#8C5A3C",
  woodDark: "#5C3A28",
  leaf: "#3E8F62",
  pot: "#C46A45",
  paper: "#FFFDF8",
  line: "#243044",
};

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function skyFor(mode, night) {
  if (night) return ["#1B2430", "#3A4660", "#E59A38"];
  if (mode === "exam") return ["#243044", "#6E5A8A", "#E59A38"];
  if (mode === "vacation") return ["#8EC7E8", "#F6E7B2", "#F6F7F2"];
  if (mode === "holiday_recovery") return ["#F0C27A", "#F6E2B8", "#F6F7F2"];
  if (mode === "academy_heavy") return ["#2C3A4E", "#6D7C90", "#E7D7B8"];
  return ["#9EC9E8", "#F4E7C8", "#F6F7F2"];
}

export function drawRoom(ctx, { w, h, mode = "semester", night = false, focus = false } = {}) {
  ctx.imageSmoothingEnabled = false;
  const [top, mid, glow] = skyFor(mode, night || focus);
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.46);
  sky.addColorStop(0, top);
  sky.addColorStop(0.7, mid);
  sky.addColorStop(1, glow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  px(ctx, 18, 16, 86, 58, "#F7FBFF");
  px(ctx, 22, 20, 78, 50, top);
  px(ctx, 58, 16, 4, 58, "#F7FBFF");
  px(ctx, 18, 42, 86, 4, "#F7FBFF");
  px(ctx, 16, 14, 90, 4, PAL.ink);
  px(ctx, 16, 72, 90, 4, PAL.ink);
  px(ctx, 16, 14, 4, 62, PAL.ink);
  px(ctx, 102, 14, 4, 62, PAL.ink);

  ctx.fillStyle = "rgba(27,36,48,0.18)";
  ctx.fillRect(0, Math.floor(h * 0.42), w, Math.floor(h * 0.58));

  px(ctx, w - 78, 8, 18, 10, PAL.woodDark);
  px(ctx, w - 92, 18, 46, 8, PAL.wood);
  const cone = ctx.createLinearGradient(w - 70, 24, w - 70, 120);
  cone.addColorStop(0, "rgba(229,154,56,0.55)");
  cone.addColorStop(1, "rgba(229,154,56,0)");
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(w - 78, 26);
  ctx.lineTo(w - 52, 26);
  ctx.lineTo(w - 28, 118);
  ctx.lineTo(w - 104, 118);
  ctx.closePath();
  ctx.fill();

  px(ctx, 18, h - 78, 36, 28, PAL.woodDark);
  px(ctx, 22, h - 92, 28, 16, PAL.cobalt);
  px(ctx, 22, h - 108, 28, 16, "#E7D7A8");
  px(ctx, 22, h - 122, 28, 14, PAL.emerald);
  px(ctx, 124, h - 86, 22, 18, PAL.pot);
  px(ctx, 132, h - 112, 6, 28, PAL.leaf);
  px(ctx, 124, h - 108, 10, 6, PAL.leaf);
  px(ctx, 136, h - 116, 12, 6, "#67B98A");

  px(ctx, 0, h - 46, w, 46, "#C9A27A");
  px(ctx, 0, h - 50, w, 6, PAL.wood);
  px(ctx, 36, h - 34, w - 72, 8, "#E7D3B0");
}

export function drawPet(ctx, { species = "fox", mood = "study", frame = 0 } = {}) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 64, 64);
  const bob = mood === "stretch" && frame % 2 === 0 ? -2 : 0;
  const nap = mood === "nap";
  if (species === "owl") drawOwl(ctx, bob, mood, nap);
  else drawFox(ctx, bob, mood, nap);
}

function drawFox(ctx, bob, mood, nap) {
  px(ctx, 22, 18 + bob, 8, 10, "#E39A45");
  px(ctx, 36, 18 + bob, 8, 10, "#E39A45");
  px(ctx, 18, 26 + bob, 28, 22, "#E58A3A");
  px(ctx, 24, 32 + bob, 16, 10, "#F6E2C4");
  px(ctx, 16, 44 + bob, 32, 14, "#E58A3A");
  px(ctx, 14, 46 + bob, 8, 8, "#F6E2C4");
  const eye = nap ? "#1B2430" : "#1B2430";
  if (nap) {
    px(ctx, 24, 36 + bob, 6, 2, eye);
    px(ctx, 34, 36 + bob, 6, 2, eye);
  } else if (mood === "celebrate") {
    px(ctx, 24, 34 + bob, 4, 4, eye);
    px(ctx, 36, 34 + bob, 4, 4, eye);
    px(ctx, 28, 40 + bob, 8, 2, "#C45B4A");
  } else {
    px(ctx, 24, 34 + bob, 4, 4, eye);
    px(ctx, 36, 34 + bob, 4, 4, eye);
    px(ctx, 30, 40 + bob, 4, 2, "#C45B4A");
  }
  px(ctx, 28, 56, 8, 6, PAL.ink);
  if (mood === "study") px(ctx, 20, 48 + bob, 24, 4, "#F6F7F2");
  if (nap) {
    px(ctx, 46, 16, 4, 4, "#F6F7F2");
    px(ctx, 52, 10, 4, 4, "#F6F7F2");
  }
}

function drawOwl(ctx, bob, mood, nap) {
  px(ctx, 16, 18 + bob, 32, 28, "#8C6A43");
  px(ctx, 12, 24 + bob, 8, 12, "#6E5234");
  px(ctx, 44, 24 + bob, 8, 12, "#6E5234");
  px(ctx, 20, 28 + bob, 24, 16, "#F3E6CF");
  px(ctx, 22, 46 + bob, 20, 10, "#C9A27A");
  if (nap) {
    px(ctx, 22, 34 + bob, 8, 2, PAL.ink);
    px(ctx, 34, 34 + bob, 8, 2, PAL.ink);
    px(ctx, 46, 14, 4, 4, "#F6F7F2");
  } else {
    px(ctx, 22, 30 + bob, 8, 8, "#F6F7F2");
    px(ctx, 34, 30 + bob, 8, 8, "#F6F7F2");
    px(ctx, 24, 32 + bob, 4, 4, PAL.ink);
    px(ctx, 36, 32 + bob, 4, 4, PAL.ink);
  }
  px(ctx, 30, 36 + bob, 4, 4, "#E59A38");
  if (mood === "study") px(ctx, 18, 50 + bob, 28, 3, "#335CD6");
}

export function mountStudio(canvas, petCanvas, state) {
  const room = canvas.getContext("2d");
  const pet = petCanvas.getContext("2d");
  const mode = state?.mode?.mode ?? "semester";
  const running = (state?.blocks ?? []).some((block) => block.status === "running");
  const focus = running && (state?.blocks ?? []).some((block) => block.status === "running" && (block.blockType === "deep_work" || block.plannedMin >= 45));
  const nap = !running && ((state?.blocks ?? []).some((block) => block.blockType === "comeback") || mode === "holiday_recovery");
  const hour = new Date().getHours();
  const night = hour >= 20 || hour < 6 || focus;
  drawRoom(room, { w: canvas.width, h: canvas.height, mode, night, focus });
  const mood = nap ? "nap" : running ? "study" : state?.growth?.score > 0 ? "celebrate" : "stretch";
  drawPet(pet, { species: state?.profile?.avatarStyle === "owl" ? "owl" : "fox", mood, frame: Math.floor(Date.now() / 700) });
  return { nap, focus, night };
}
