'use strict';

/* 늙은 버섯 — 숲 셋째 보스 (동굴 '포자 둥지').

   이 보스만의 규칙 — **균사망.**
     - 뿌리내린 채 걷지 않는다. 대신 방 곳곳에 균사 덩이를 심고, 땅속으로 가라앉아 그중 하나로 솟아오른다.
       솟을 자리에는 붉은 원이 먼저 뜬다. 한 번 쓴 덩이는 없어진다
     - 균사 덩이는 부술 수 있다 (보상은 없다). **다 부숴 두면 숨을 곳이 없다** — 가라앉으려다 뿌리가 드러나
       한동안 무방비가 된다. 솟을 자리로 찍힌 덩이를 그 전에 부숴도 마찬가지로 뿌리째 튀어나온다
     - 환각 포자에 닿으면 잠깐 혼란 — 걷는 방향이 뒤집힌다
     체력으로 나뉘는 단계는 없다 — 덩이가 몇 개 남았느냐가 싸움의 흐름을 정한다

     PLANT    심기       — 방 곳곳에 균사 덩이를 심는다 (많아야 셋)
     BURROW   땅속 이동  — 가라앉았다가 내게 가까운 덩이에서 솟으며 충격파
     CONFUSE  환각 포자  — 천천히 나를 따라오는 보랏빛 구름. 닿으면 혼란 (대시로 뚫으면 흩어진다)
     RAIN     포자비     — 내 주변 여러 곳에 표시가 뜨고 1초 뒤 터진다
     PULSE    맥동       — 몸에서 고리가 퍼져나온다. 대시로 통과하거나 밖에 있어야 한다 */

class ElderShroom extends Boss {
  constructor(x, y) {
    super(x, y, CONFIG.bosses.mushroom, CONFIG.mushroom.levels);
    this.pulses = [];        // 퍼져나가는 고리 [{r, hit}]
    this.clouds = [];        // 환각 포자 [{x, y, a, life, t}]
    this.nodes = [];         // 균사 덩이
    this.grow = 0;           // 부풂 연출 (음수면 축 처진다)
    this.sink = 0;           // 땅속으로 가라앉은 정도 (0 땅 위 ~ 1 땅속)
    this.dest = null;        // 솟아오를 덩이
    this.from = { x: x, y: y };
    this.homeless = false;   // 내 덩이를 플레이어가 다 부쉈다 — 다음 수는 가라앉으려다 드러나기
    this.stranded = false;   // 솟을 덩이가 부서졌다 — 뿌리째 튀어나온다
    // 몸통: 버섯 도트 16x16 x3, 아랫단은 y+7
    this.bodyW = Math.round(16 * this.scale * 0.8);
    this.bodyH = Math.round(16 * this.scale * 0.9);
    this.bodyBottom = 7;
  }

  // 땅속에 있는 동안은 칠 수도, 겨눌 수도 없다
  get untargetable() { return this.state === 'under' || this.state === 'emergeMark'; }

  // 뿌리가 드러나 있으면 더 아프다
  damageTakenMult() { return this.state === 'exposed' ? this.spec.exposed.mult : 1; }

  think(dt, player) {
    const cfg = this.spec;
    this.tick(dt);
    this.nodes = this.nodes.filter(n => !n.dead);
    // 포자비·맥동·환각 포자는 상태와 무관하게 흘러간다 — 다음 패턴 예고와 겹칠 수 있어 더 위험하다
    this.updateBlasts(dt, player);
    this.updatePulses(dt, player);
    this.updateClouds(dt, player);

    switch (this.state) {
      case 'intro':
        this.grow = Math.max(0, Math.sin(this.timer * 5)) * 0.3;
        if (this.timer <= 0) { this.plant(cfg.nodes.start); this.toIdle(); }
        break;

      case 'idle':
        this.grow *= Math.pow(0.02, dt);
        if (this.timer <= 0) this.choose();
        break;

      case 'plantWind':
        this.grow = 0.3 * this.windProgress('plant');
        if (this.timer <= 0) { this.plant(cfg.plant.count); this.toIdle(); }
        break;

      /* ── 땅속 이동 — 가라앉고, 흙 둔덕이 덩이로 기어가고, 붉은 원이 뜨고, 솟는다 ── */
      case 'burrowWind':
        // 숨을 덩이가 없으면 반쯤 가라앉다가 뿌리가 걸린다
        this.sink = this.windProgress('burrow') * (this.nodes.length ? 1 : 0.4);
        this.grow = -0.2 * this.windProgress('burrow');
        if (this.timer <= 0) {
          if (!this.nodes.length) { this.expose(); break; }
          this.dest = this.nearestNode(player);
          this.dest.marked = true;
          this.from = { x: this.x, y: this.y };
          this.state = 'under';
          this.timer = cfg.burrow.under;
          FX.burst(this.x, this.y + 4, 18, ['#5a4632', '#8f7854', this.palette.M], { speed: 70, life: 0.5 });
          Sound.play('split');
        }
        break;

      case 'under': {
        // 흙 둔덕이 덩이 쪽으로 기어간다 — 어디서 솟을지 미리 보인다
        this.sink = 1;
        const d = this.dest, t = this.progress(cfg.burrow.under);
        this.x = Util.lerp(this.from.x, d.x, t);
        this.y = Util.lerp(this.from.y, d.y, t);
        if (Math.random() < 0.5) FX.burst(this.x, this.y + 4, 1, ['#5a4632', '#8f7854'], { speed: 30, life: 0.35, gravity: 60, size: 1 });
        if (this.timer <= 0) {
          this.x = d.x; this.y = d.y;
          this.state = 'emergeMark';
          this.timer = cfg.burrow.mark;
          this.warn = 0.6;
        }
        break;
      }

      case 'emergeMark':
        if (this.timer <= 0) this.emerge(player);
        break;

      case 'emerge':
        this.sink = Math.max(0, this.sink - dt * 6);
        this.grow = -0.3 * Math.max(0, this.timer) / cfg.burrow.recover;
        if (this.timer <= 0) this.toIdle();
        break;

      /* ── 무방비 — 뿌리가 드러나 축 처져 있다. 이때가 마음껏 때릴 기회 ── */
      case 'exposed':
        this.sink = Math.max(0, this.sink - dt * 2);
        this.grow = -0.35 + Math.sin(World.time * 3) * 0.04;
        if (Math.random() < 0.15) FX.burst(this.x + Util.rand(-14, 14), this.y + 6, 1, ['#d8c7a0', '#8f7854'], { speed: 10, life: 0.4, gravity: 30, size: 1 });
        if (this.timer <= 0) { this.phaseName = ''; this.toIdle(); }
        break;

      /* ── 환각 포자 ── */
      case 'confuseWind':
        this.grow = 0.35 * this.windProgress('confuse');
        if (this.timer <= 0) { this.releaseClouds(player); this.toIdle(); }
        break;

      /* ── 포자비 ── */
      case 'rainWind':
        this.grow = 0.3 * this.windProgress('rain');
        if (this.timer <= 0) { this.rain(player); this.toIdle(); }
        break;

      /* ── 맥동 ── */
      case 'pulseWind':
        this.grow = 0.5 * this.windProgress('pulse');
        if (this.timer <= 0) {
          this.pulses.push({ r: 4, hit: false });
          this.grow = -0.2;
          FX.addShake(5);
          Sound.play('slam');
          this.toIdle();
        }
        break;
    }

    // 땅속에 있거나 축 처져 있을 때는 몸에 닿아도 아프지 않다
    if (!this.untargetable && this.state !== 'exposed') this.touchPlayer(player, cfg.contactCooldown);
  }

  // 다음 수 — 덩이가 없으면 심거나(제가 다 썼을 때) 드러나거나(플레이어가 다 부쉈을 때)
  choose() {
    const n = this.nodes.length;
    if (!n) { this.pickPattern([this.homeless ? 'burrow' : 'plant']); return; }
    const names = ['burrow', 'confuse', 'rain', 'pulse'];
    if (n < this.spec.nodes.max) names.push('plant');
    this.pickPattern(names);
  }

  nearestNode(player) {
    let best = this.nodes[0], bd = Infinity;
    for (const n of this.nodes) {
      const d = player.dead ? 0 : Util.dist(n.x, n.y, player.x, player.y);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /* 균사 덩이를 심는다 — 나와 다른 덩이에서 떨어진 빈자리에 (많아야 nodes.max 개) */
  plant(count) {
    const cfg = this.spec.nodes, f = this.floorRect(), player = Game.player;
    const each = Math.round(this.maxHp * cfg.hp);
    for (let i = 0; i < count && this.nodes.length < cfg.max; i++) {
      for (let tries = 0; tries < 30; tries++) {
        const x = Util.rand(f.x0 + 26, f.x1 - 26), y = Util.rand(f.y0 + 24, f.y1 - 20);
        if (Util.dist(x, y, this.x, this.y) < cfg.minDist) continue;
        if (player && Util.dist(x, y, player.x, player.y) < 30) continue;
        if (this.nodes.some(n => Util.dist(n.x, n.y, x, y) < 56)) continue;
        if (!World.isFreeSpot(x, y, 14)) continue;
        const node = new MyceliumNode(this, x, y, each);
        this.nodes.push(node);
        Game.enemies.push(node);
        // 균사가 땅 밑으로 뻗어 가는 것처럼 — 나에게서 덩이까지 흙알갱이가 이어진다
        for (let k = 0.2; k < 1; k += 0.2) {
          FX.burst(Util.lerp(this.x, x, k), Util.lerp(this.y, y, k) + 4, 2, ['#d8c7a0', '#8f7854'], { speed: 16, life: 0.4, gravity: 30, size: 1 });
        }
        FX.burst(x, y, 12, [this.palette.M, '#d8c7a0', '#d6ff6a'], { speed: 50, life: 0.45 });
        break;
      }
    }
    Sound.play('split');
  }

  // 덩이가 부서졌다 — 마지막 것이었다면 다음 수는 드러나기, 솟을 자리였다면 뿌리째 튀어나온다
  onNodeBroken(node) {
    if (node === this.dest && (this.state === 'under' || this.state === 'emergeMark')) this.stranded = true;
    if (!this.nodes.some(n => n !== node && !n.dead)) this.homeless = true;
  }

  // 솟아오른다 — 덩이를 쓰고, 둘레를 충격파로 친다
  emerge(player) {
    const cfg = this.spec.burrow, d = this.dest;
    this.dest = null;
    if (this.stranded) {   // 솟을 덩이가 없다 — 뿌리째 튀어나와 무방비
      this.sink = 0.4;
      this.expose();
      return;
    }
    if (d && !d.dead) d.vanish();
    this.state = 'emerge';
    this.timer = cfg.recover;
    this.sink = 0.6;
    FX.addShake(7);
    FX.freeze(0.04);
    Sound.play('slam');
    const pal = this.palette;
    FX.burst(this.x, this.y + 2, 26, [pal.M, pal.n, '#8f7854', '#d6ff6a'], { speed: 95, life: 0.6 });
    FX.ring(this.x, this.y + 4, cfg.radius * 0.8, pal.n);
    if (!player.dead && Util.dist(this.x, this.y, player.x, player.y) < cfg.radius) {
      player.takeDamage(Math.round(this.stats.atk * cfg.damageMult), this.x, this.y);
    }
  }

  // 무방비 — 뿌리가 드러난다
  expose() {
    const cfg = this.spec.exposed;
    this.state = 'exposed';
    this.timer = cfg.time;
    this.homeless = false;
    this.stranded = false;
    this.phaseName = '무방비';
    this.phaseColor = '#ffe066';
    FX.number(this.x, this.y - 40, '뿌리가 드러났다!', '#ffe066', true);
    FX.addShake(5);
    FX.burst(this.x, this.y + 4, 22, ['#d8c7a0', '#8f7854', '#5a4632'], { speed: 80, life: 0.6 });
    Sound.play('heavy');
  }

  /* 환각 포자 — 나를 향해 부채꼴로 내보낸다. 천천히 방향을 틀며 따라온다 */
  releaseClouds(player) {
    const cfg = this.spec.confuse;
    const aim = player.dead ? Math.PI / 2 : this.angleTo(player);
    for (let i = 0; i < cfg.clouds; i++) {
      const a = aim + (i - (cfg.clouds - 1) / 2) * 0.75;
      this.clouds.push({ x: this.x + Math.cos(a) * 14, y: this.y - 2 + Math.sin(a) * 8, a: a, life: cfg.life, t: Math.random() * 6 });
    }
    Sound.play('spit');
  }

  updateClouds(dt, player) {
    const cfg = this.spec.confuse;
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.life -= dt; c.t += dt;
      if (!player.dead) {
        const turn = Util.angleDiff(Math.atan2(player.y - c.y, player.x - c.x), c.a);
        c.a += Util.clamp(turn, -cfg.turn * dt, cfg.turn * dt);
      }
      c.x += Math.cos(c.a) * cfg.speed * dt;
      c.y += Math.sin(c.a) * cfg.speed * dt;
      let gone = c.life <= 0 || World.blocked({ x: c.x - 2, y: c.y - 2, w: 4, h: 4 });
      if (!gone && !player.dead && Util.dist(c.x, c.y, player.x, player.y - 4) < cfg.radius + 3) {
        gone = true;
        // 대시로 뚫으면 흩어지기만 한다
        if (!(player.dashTimer > 0 || player.dashIFrames > 0)) Status.apply(player, 'confuse', 0, this);
      }
      if (gone) {
        FX.burst(c.x, c.y, 10, ['#d68cff', '#f2d9ff', '#8a4fb8'], { speed: 40, life: 0.45, gravity: -10 });
        this.clouds.splice(i, 1);
      }
    }
  }

  /* 포자비 — 플레이어 주변 여러 자리에 표시를 찍는다. 한 발은 반드시 플레이어 발밑이다 */
  rain(player) {
    const cfg = this.spec.rain, f = this.floorRect();
    const dmg = Math.round(this.stats.atk * cfg.damageMult);
    for (let i = 0; i < cfg.count; i++) {
      const r = i === 0 ? 0 : Util.rand(18, cfg.scatter), a = Math.random() * Math.PI * 2;
      const x = Util.clamp(player.x + Math.cos(a) * r, f.x0 + 8, f.x1 - 8);
      const y = Util.clamp(player.y + Math.sin(a) * r, f.y0 + 8, f.y1 - 8);
      this.addBlast(x, y, cfg.delay, cfg.radius, dmg, { quiet: i > 0 });
    }
    Sound.play('split');
  }

  /* 맥동 — 고리가 몸에서 퍼져나간다. 고리 선에 스치는 순간 한 번 맞는다 (대시 무적으로 통과 가능) */
  updatePulses(dt, player) {
    const cfg = this.spec;
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.r += cfg.pulse.speed * dt * this.speedUp();
      if (!p.hit && !player.dead) {
        const d = Util.dist(this.x, this.y + 2, player.x, player.y);
        if (Math.abs(d - p.r) < 7) {
          p.hit = true;
          player.takeDamage(Math.round(this.stats.atk * cfg.pulse.damageMult), this.x, this.y);
        }
      }
      if (p.r >= cfg.pulse.radius) this.pulses.splice(i, 1);
    }
  }

  // 바닥 표시 — 캐릭터들보다 먼저, 바닥 위에 그린다
  drawGround(ctx, cam) {
    const pal = this.palette;
    const sx = Math.round(this.x - cam.x), sy = Math.round(this.y - cam.y);

    this.drawBlasts(ctx, cam);

    // 솟을 자리 — 덩이 둘레에 붉은 원
    if (this.state === 'under' && this.dest) this.drawLandingCircle(ctx, cam, this.dest.x, this.dest.y, this.spec.burrow.radius, false);
    if (this.state === 'emergeMark') this.drawLandingCircle(ctx, cam, this.x, this.y, this.spec.burrow.radius, true);

    // 맥동 고리
    for (const p of this.pulses) {
      ctx.fillStyle = pal.n;
      const steps = Math.max(16, Math.round(p.r * 1.5));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        ctx.fillRect(Math.round(sx + Math.cos(a) * p.r), Math.round(sy + 2 + Math.sin(a) * p.r), 1, 1);
        ctx.fillRect(Math.round(sx + Math.cos(a) * (p.r - 2)), Math.round(sy + 2 + Math.sin(a) * (p.r - 2)), 1, 1);
      }
    }

    // 환각 포자 — 일렁이는 보랏빛 구름 (바닥에 그림자, 그 위로 덩어리 셋)
    for (const c of this.clouds) {
      const cx = Math.round(c.x - cam.x), cy = Math.round(c.y - cam.y);
      const fade = Math.min(1, c.life / 0.6);
      ctx.globalAlpha = 0.25 * fade;
      fillEllipse(ctx, cx, cy + 8, 9, 3, '#3a1f4d');
      for (let k = 0; k < 3; k++) {
        const a = c.t * 2.2 + k * 2.1;
        ctx.globalAlpha = (0.5 + 0.15 * Math.sin(c.t * 5 + k)) * fade;
        fillCircle(ctx, Math.round(cx + Math.cos(a) * 4), Math.round(cy + Math.sin(a) * 2.5 - 2), 5 + (k === 0 ? 1 : 0), k === 1 ? '#f2d9ff' : '#b56ee0');
      }
      ctx.globalAlpha = fade;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 2, cy - 4, 1, 1); ctx.fillRect(cx + 2, cy - 3, 1, 1);
      ctx.globalAlpha = 1;
    }

    // 땅속을 기어가는 흙 둔덕
    if (this.state === 'under' || this.state === 'emergeMark') {
      const wob = this.state === 'emergeMark' ? Math.round(Math.sin(World.time * 40)) : 0;
      fillEllipse(ctx, sx + wob, sy + 5, 11, 4, '#5a4632');
      fillEllipse(ctx, sx + wob - 1, sy + 4, 8, 2.5, '#8f7854');
    }
  }

  drawBody(ctx, sx, sy) {
    if (this.state === 'under' || this.state === 'emergeMark') return;   // 땅속 — 둔덕은 drawGround 가 그린다
    const cv = Creatures.mushroom(Math.round(16 * this.scale), 1 + this.grow * 0.5, this.hurtFlash > 0, true);
    const ground = sy + 7;
    const drop = Math.round(this.sink * cv.height);
    this.drawShadow(ctx, sx, sy, 6 * this.scale * (1 - this.sink * 0.5));
    // 가라앉은 만큼 땅 아래는 잘라낸다
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx - cv.width, ground - cv.height - 20, cv.width * 2, cv.height + 21);
    ctx.clip();
    const topY = Creatures.blit(ctx, cv, sx, sy, -drop);
    ctx.restore();
    if (this.sink > 0.05) {   // 가라앉는 자리의 흙테
      fillEllipse(ctx, sx, ground - 1, Math.round(cv.width * 0.45), 3, '#5a4632');
      fillEllipse(ctx, sx, ground - 2, Math.round(cv.width * 0.35), 2, '#8f7854');
    }
    // 무방비 — 드러난 뿌리가 양옆으로 뻗어 있다
    if (this.state === 'exposed') {
      ctx.fillStyle = '#d8c7a0';
      for (let i = -3; i <= 3; i++) {
        if (!i) continue;
        const len = 8 + Math.abs(i) * 3, x0 = sx + i * 3;
        for (let k = 0; k < len; k += 1) ctx.fillRect(Math.round(x0 + Math.sign(i) * k), Math.round(ground - 1 + (k * k) / (len * 3)), 1, 1);
      }
    }
    if (this.warn > 0 && this.state !== 'exposed') this.drawWarning(ctx, sx, topY, 1 - this.warn / 0.6);
  }
}

/* 균사 덩이 — 늙은 버섯이 심는 뿌리 혹. 움직이지도 공격하지도 않는다.
   버섯은 이걸 타고 땅속으로 옮겨 다닌다. 부수면 그만큼 버섯이 숨을 곳이 줄어든다 (보상은 없다) */
class MyceliumNode extends BossMinion {
  constructor(owner, x, y, hp) {
    super(owner, x, y, hp, { scale: 1.3 });
    this.marked = false;     // 버섯이 여기로 솟는다
    this.t = Math.random() * 6;
  }

  think(dt) {
    this.t += dt;
    if (Math.random() < (this.marked ? 0.4 : 0.03)) {
      FX.burst(this.x + Util.rand(-6, 6), this.y - Util.rand(2, 8), 1, ['#d6ff6a', '#ffffff'], { speed: 8, life: 0.6, gravity: -16, size: 1 });
    }
  }

  onBreak() { this.owner.onNodeBroken(this); }

  drawBody(ctx, sx, sy) {
    const lit = Math.floor(this.t * 2) % 2;
    const cv = MyceliumNode.art(this.hurtFlash > 0, lit);
    this.drawShadow(ctx, sx, sy, 8);
    const wob = this.marked ? Math.round(Math.sin(World.time * 40)) : 0;
    const top = Creatures.blit(ctx, cv, sx + wob, sy);
    this.drawLabel(ctx, sx, top);
  }

  /* 그림 — 흙 위로 불거진 하얀 뿌리 혹에 작은 버섯 셋. 혹 위의 점이 번갈아 빛난다 */
  static art(flash, lit) {
    return Creatures.get(['myc', flash ? 1 : 0, lit].join(':'), () => {
      const R = Creatures.ramp('mushroom', 8, 56), C = Art.ramp(40, 18, 5, 26, 78);
      const w = 22, h = 16, p = new Pix(w + 2, h + 2), ox = 1, oy = 1;
      // 혹 — 납작한 반달 덩이, 결이 진 하얀 균사
      const top = oy + h - 7;
      p.blob(ox + w / 2, oy + h - 1, w / 2, 7, C, { ambient: 0.3, mask: (x, y) => y < oy + h });
      for (let x = ox + 2; x < ox + w - 2; x += 3) for (let y = top + 2; y < oy + h - 1; y++) if ((x + y) % 4 === 0) p.over(x, y, C[1]);
      // 작은 버섯 셋 — 가운데가 가장 크다
      const caps = [[0.28, 4, 4], [0.52, 6, 7], [0.76, 4, 5]];
      for (const [fx, cw, sh] of caps) {
        const cx = Math.round(ox + w * fx), base = top + 2;
        for (let y = base - sh; y < base; y++) { p.set(cx, y, C[3]); if (cw > 4) p.set(cx + 1, y, C[2]); }
        const capY = base - sh - 2;
        p.blob(cx + (cw > 4 ? 0.5 : 0), capY + 1, cw / 2 + 0.5, 2, R, { ambient: 0.25 });
        p.over(cx, capY, '#d6ff6a');
      }
      // 빛나는 점 — 번갈아 깜빡인다
      const spots = lit ? [[0.2, 0.75], [0.62, 0.85]] : [[0.4, 0.8], [0.84, 0.78]];
      for (const [fx, fy] of spots) {
        const x = Math.round(ox + w * fx), y = Math.round(oy + h * fy);
        if (p.has(x, y)) { p.set(x, y, '#d6ff6a'); p.over(x + 1, y, '#8fbf3a'); }
      }
      return Creatures.finish(p, flash);
    });
  }
}
