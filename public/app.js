(function () {
  "use strict";

  const endpoint = window.location.origin + "/mcp";
  const endpointNodes = document.querySelectorAll(".js-endpoint");
  endpointNodes.forEach(function (node) {
    node.textContent = endpoint;
  });

  function setCopied(button) {
    const label = button.dataset.label || button.textContent || "Copy";
    button.dataset.label = label;
    button.textContent = "Copied";
    button.dataset.copied = "true";
    window.clearTimeout(button._copyTimer);
    button._copyTimer = window.setTimeout(function () {
      button.textContent = label;
      delete button.dataset.copied;
    }, 1800);
  }

  function copyFailed(button) {
    const label = button.dataset.label || button.textContent || "Copy";
    button.dataset.label = label;
    button.textContent = "Copy failed";
    window.clearTimeout(button._copyTimer);
    button._copyTimer = window.setTimeout(function () {
      button.textContent = label;
    }, 1800);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.className = "copy-fallback";
    area.setAttribute("readonly", "");
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (!ok) throw new Error("copy failed");
  }

  document.querySelectorAll("[data-copy-endpoint]").forEach(function (button) {
    button.addEventListener("click", async function () {
      try {
        await copyText(endpoint);
        setCopied(button);
      } catch (error) {
        copyFailed(button);
      }
    });
  });

  document.querySelectorAll("[data-copy-code]").forEach(function (button) {
    button.addEventListener("click", async function () {
      const card = button.closest(".code-card");
      const pre = card ? card.querySelector("pre") : null;
      if (!pre) return;
      try {
        await copyText(pre.textContent || "");
        setCopied(button);
      } catch (error) {
        copyFailed(button);
      }
    });
  });

  const lookupForm = document.getElementById("lookup-form");
  const lookupInput = document.getElementById("lookup-input");
  const lookupSubmit = document.getElementById("lookup-submit");
  const lookupResults = document.getElementById("lookup-results");
  let lookupController = null;

  function setLookupMessage(message, className) {
    lookupResults.replaceChildren();
    const line = document.createElement("p");
    line.className = className;
    line.textContent = message;
    lookupResults.appendChild(line);
  }

  function formatCount(value) {
    return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-US") : "0";
  }

  function renderLevels(query, levels) {
    lookupResults.replaceChildren();
    if (!levels.length) {
      setLookupMessage('No levels matched "' + query + '". Try another name.', "lookup-empty");
      return;
    }

    const status = document.createElement("p");
    status.className = "lookup-status";
    status.textContent = "Showing " + levels.length + " " + (levels.length === 1 ? "result" : "results") + ' for "' + query + '"';
    lookupResults.appendChild(status);

    const list = document.createElement("ul");
    list.className = "result-list";

    levels.forEach(function (level) {
      const item = document.createElement("li");
      item.className = "result-row";

      const main = document.createElement("div");
      const name = document.createElement("p");
      name.className = "result-name";
      name.textContent = level.name || "Unnamed level";

      const meta = document.createElement("p");
      meta.className = "result-meta";
      meta.textContent = "ID " + level.id + ", by " + (level.author || "Unknown");

      const stats = document.createElement("div");
      stats.className = "result-stats";

      function addStat(label, value) {
        const span = document.createElement("span");
        const strong = document.createElement("strong");
        strong.textContent = value;
        span.append(label + " ", strong);
        stats.appendChild(span);
      }

      addStat("Stars", String(level.stars || 0));
      addStat("Downloads", formatCount(level.downloads));
      addStat("Likes", formatCount(level.likes));
      if (level.length) addStat("Length", String(level.length));
      if (level.song) addStat("Song", String(level.song));

      main.append(name, meta, stats);

      const badge = document.createElement("span");
      badge.className = "result-difficulty";
      const difficulty = String(level.difficulty || "N/A");
      badge.textContent = difficulty;
      badge.dataset.difficulty = difficulty.indexOf("Demon") !== -1 ? "demon" : difficulty === "N/A" ? "unrated" : "rated";

      item.append(main, badge);
      list.appendChild(item);
    });

    lookupResults.appendChild(list);
  }

  async function lookup(query) {
    const trimmed = String(query || "").trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setLookupMessage("Enter a level name between 1 and 60 characters.", "lookup-error");
      return;
    }

    if (lookupController) lookupController.abort();
    lookupController = new AbortController();
    const controller = lookupController;

    lookupSubmit.disabled = true;
    lookupResults.setAttribute("aria-busy", "true");
    setLookupMessage("Looking up levels...", "lookup-status");

    try {
      const response = await fetch("/api/demo?q=" + encodeURIComponent(trimmed), {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      const data = await response.json().catch(function () {
        return null;
      });
      if (!response.ok) {
        const message = data && typeof data.error === "string" ? data.error : "The live lookup did not answer. Try again shortly.";
        setLookupMessage(message, "lookup-error");
        return;
      }
      renderLevels(trimmed, Array.isArray(data && data.levels) ? data.levels : []);
    } catch (error) {
      if (error && error.name === "AbortError") return;
      setLookupMessage("The live lookup did not answer. Check your connection and try again.", "lookup-error");
    } finally {
      if (lookupController === controller) {
        lookupSubmit.disabled = false;
        lookupResults.removeAttribute("aria-busy");
      }
    }
  }

  if (lookupForm && lookupInput && lookupSubmit && lookupResults) {
    lookupForm.addEventListener("submit", function (event) {
      event.preventDefault();
      void lookup(lookupInput.value);
    });

    document.querySelectorAll(".chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        lookupInput.value = chip.dataset.query || "";
        void lookup(lookupInput.value);
      });
    });

    void lookup(lookupInput.value || "Bloodbath");
  }

  const playfield = document.getElementById("playfield");
  const canvas = document.getElementById("cube-canvas");
  const jumpButton = document.getElementById("jump-button");
  const attemptEl = document.getElementById("attempt-count");
  const jumpEl = document.getElementById("jump-count");
  const statusEl = document.getElementById("playfield-status");

  if (!playfield || !canvas || !jumpButton || !attemptEl || !jumpEl || !statusEl) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const COLORS = {
    bg: "#17131f",
    grid: "#2b2342",
    ground: "#3ddcff",
    cube: "#3ddcff",
    cubeInner: "#f7f3ea",
    spike: "#ff4f93",
    spikeEdge: "#ffd447",
    particle: "#ffd447"
  };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const GRAVITY = 2500;
  const JUMP_SPEED = 880;
  const RUN_SPEED = 300;
  const DEFAULT_STATUS = "Click the level or press Space to jump.";
  const REDUCED_STATUS = "Motion is reduced. Press Jump to start.";

  let width = 640;
  let height = 400;
  let unit = 1;
  let groundY = 320;
  let cubeSize = 34;
  let cubeX = 90;
  let cameraX = 0;
  let cubeY = 0;
  let velocityY = 0;
  let rotation = 0;
  let onGround = true;
  let crashed = false;
  let crashTimer = 0;
  let attempts = 1;
  let jumps = 0;
  let obstacles = [];
  let particles = [];
  let nextObstacleX = 0;
  let spawnIndex = 0;
  let running = false;
  let started = false;
  let visible = true;
  let lastTime = 0;
  let rafId = 0;

  function updateStats() {
    attemptEl.textContent = String(attempts);
    jumpEl.textContent = String(jumps);
  }

  function spawnObstacles() {
    while (nextObstacleX < cameraX + width + 260 * unit) {
      const pattern = spawnIndex % 5;
      const count = pattern === 1 || pattern === 3 ? 2 : 1;
      const spikeWidth = 26 * unit;
      const startX = nextObstacleX;
      for (let i = 0; i < count; i += 1) {
        obstacles.push({ x: startX + i * spikeWidth, width: spikeWidth, height: 44 * unit });
      }
      const gap = (pattern === 0 ? 360 : pattern === 1 ? 420 : pattern === 2 ? 330 : pattern === 3 ? 460 : 380) * unit;
      nextObstacleX = startX + count * spikeWidth + gap;
      spawnIndex += 1;
    }
  }

  function resetRun(incrementAttempt) {
    if (incrementAttempt) {
      attempts += 1;
      updateStats();
    }
    cameraX = 0;
    cubeY = 0;
    velocityY = 0;
    rotation = 0;
    onGround = true;
    crashed = false;
    crashTimer = 0;
    particles = [];
    obstacles = [];
    spawnIndex = 0;
    nextObstacleX = cubeX + 360 * unit;
    spawnObstacles();
  }

  function jump() {
    if (!started) {
      started = true;
      statusEl.textContent = DEFAULT_STATUS;
      updateLoop();
    }
    if (crashed || !onGround) return;
    velocityY = -JUMP_SPEED * unit;
    onGround = false;
    rotation = 0;
    jumps += 1;
    updateStats();
  }

  function crash() {
    if (crashed) return;
    crashed = true;
    crashTimer = 0.75;
    onGround = false;
    velocityY = -420 * unit;
    rotation = 0;
    for (let i = 0; i < 14; i += 1) {
      particles.push({
        x: cubeX + cubeSize / 2,
        y: groundY + cubeY - cubeSize / 2,
        vx: (Math.random() - 0.5) * 520 * unit,
        vy: (Math.random() - 0.8) * 520 * unit,
        life: 0.6 + Math.random() * 0.25,
        maxLife: 0.85,
        size: (4 + Math.random() * 6) * unit,
        color: i % 3 === 0 ? COLORS.spike : i % 3 === 1 ? COLORS.particle : COLORS.cube
      });
    }
    statusEl.textContent = "Crash. Resetting the run.";
  }

  function collides(obstacle) {
    const screenX = obstacle.x - cameraX;
    const cubeLeft = cubeX + cubeSize * 0.2;
    const cubeRight = cubeX + cubeSize * 0.8;
    const cubeBottom = groundY + cubeY - cubeSize * 0.08;
    const cubeTop = groundY + cubeY - cubeSize * 0.92;
    const spikeLeft = screenX + obstacle.width * 0.28;
    const spikeRight = screenX + obstacle.width * 0.72;
    const spikeTop = groundY - obstacle.height * 0.82;
    return cubeRight > spikeLeft && cubeLeft < spikeRight && cubeBottom > spikeTop && cubeTop < groundY;
  }

  function step(dt) {
    if (crashed) {
      crashTimer -= dt;
      velocityY += GRAVITY * unit * dt;
      cubeY += velocityY * dt;
      particles.forEach(function (particle) {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += 1400 * unit * dt;
        particle.life -= dt;
      });
      particles = particles.filter(function (particle) {
        return particle.life > 0;
      });
      if (crashTimer <= 0) {
        resetRun(true);
        statusEl.textContent = DEFAULT_STATUS;
      }
      return;
    }

    cameraX += RUN_SPEED * unit * dt;

    if (!onGround) {
      velocityY += GRAVITY * unit * dt;
      cubeY += velocityY * dt;
      rotation = Math.min(Math.PI / 2, rotation + dt * 2.2);
      if (cubeY >= 0) {
        cubeY = 0;
        velocityY = 0;
        onGround = true;
        rotation = 0;
      }
    }

    spawnObstacles();
    obstacles = obstacles.filter(function (obstacle) {
      return obstacle.x + obstacle.width > cameraX - 80 * unit;
    });

    const hit = obstacles.some(collides);
    if (hit) crash();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, width, height);

    const gridSize = 48 * unit;
    const offset = -(cameraX % gridSize);

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offset; x < width; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = 0; y < height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();

    ctx.fillStyle = "rgba(61, 220, 255, 0.08)";
    ctx.fillRect(0, groundY, width, height - groundY);

    ctx.strokeStyle = "rgba(61, 220, 255, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offset; x < width; x += gridSize) {
      ctx.moveTo(x, groundY);
      ctx.lineTo(x - 18 * unit, height);
    }
    ctx.stroke();

    ctx.strokeStyle = COLORS.ground;
    ctx.lineWidth = 3 * unit;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width, groundY);
    ctx.stroke();

    obstacles.forEach(function (obstacle) {
      const screenX = obstacle.x - cameraX;
      if (screenX + obstacle.width < -20 || screenX > width + 20) return;
      ctx.beginPath();
      ctx.moveTo(screenX, groundY);
      ctx.lineTo(screenX + obstacle.width / 2, groundY - obstacle.height);
      ctx.lineTo(screenX + obstacle.width, groundY);
      ctx.closePath();
      ctx.fillStyle = COLORS.spike;
      ctx.fill();
      ctx.strokeStyle = COLORS.spikeEdge;
      ctx.lineWidth = 2 * unit;
      ctx.stroke();
    });

    particles.forEach(function (particle) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
    });
    ctx.globalAlpha = 1;

    const cubeTop = groundY + cubeY - cubeSize;
    ctx.save();
    ctx.translate(cubeX + cubeSize / 2, cubeTop + cubeSize / 2);
    ctx.rotate(rotation);
    ctx.fillStyle = COLORS.cube;
    ctx.fillRect(-cubeSize / 2, -cubeSize / 2, cubeSize, cubeSize);
    ctx.strokeStyle = COLORS.bg;
    ctx.lineWidth = 3 * unit;
    ctx.strokeRect(-cubeSize / 2, -cubeSize / 2, cubeSize, cubeSize);
    ctx.fillStyle = COLORS.cubeInner;
    const inner = cubeSize * 0.34;
    ctx.fillRect(-inner / 2, -inner / 2, inner, inner);
    ctx.restore();
  }

  function frame(time) {
    if (!running) return;
    if (!lastTime) lastTime = time;
    const dt = Math.min(0.033, (time - lastTime) / 1000);
    lastTime = time;
    step(dt);
    draw();
    rafId = window.requestAnimationFrame(frame);
  }

  function startLoop() {
    if (running) return;
    running = true;
    lastTime = 0;
    rafId = window.requestAnimationFrame(frame);
  }

  function stopLoop() {
    running = false;
    window.cancelAnimationFrame(rafId);
  }

  function updateLoop() {
    if (visible && !document.hidden && (started || !reducedMotion.matches)) {
      startLoop();
    } else {
      stopLoop();
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(280, rect.width);
    height = Math.max(180, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    unit = height / 320;
    groundY = height - 58 * unit;
    cubeSize = 34 * unit;
    cubeX = Math.max(64 * unit, width * 0.16);
    resetRun(false);
    if (!reducedMotion.matches || started) {
      statusEl.textContent = DEFAULT_STATUS;
    } else {
      statusEl.textContent = REDUCED_STATUS;
    }
    draw();
  }

  playfield.addEventListener("keydown", function (event) {
    if (event.target instanceof Element && event.target.closest("button, a, input")) return;
    if (event.code === "Space" || event.code === "ArrowUp") {
      event.preventDefault();
      jump();
    }
  });

  canvas.addEventListener("pointerdown", function (event) {
    event.preventDefault();
    jump();
  });

  jumpButton.addEventListener("click", function () {
    jump();
  });

  reducedMotion.addEventListener("change", function () {
    if (reducedMotion.matches && !started) {
      stopLoop();
      statusEl.textContent = REDUCED_STATUS;
      draw();
    } else {
      updateLoop();
    }
  });

  const observer = new IntersectionObserver(function (entries) {
    visible = entries.some(function (entry) {
      return entry.isIntersecting;
    });
    updateLoop();
  }, { threshold: 0.05 });
  observer.observe(playfield);

  document.addEventListener("visibilitychange", updateLoop);
  window.addEventListener("resize", resize);

  resize();
  updateStats();

  if (reducedMotion.matches) {
    statusEl.textContent = REDUCED_STATUS;
    draw();
  } else {
    started = true;
    updateLoop();
  }
})();
