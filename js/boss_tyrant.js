'use strict';

/* 가시 폭군 — 사막의 둘째 보스 (동굴 '가시 뜰').

   천 년 묵은 선인장이다. **한 발짝도 움직이지 않는다** — 대신 방 전체가 사거리다.
   늙은 버섯도 붙박이였지만 그쪽은 덩이를 옮겨 다녔고, 이쪽은 **"언제 파고드느냐"**의 싸움이다.

   이 보스만의 규칙 — **가시 갑옷.**
     - 몸의 가시를 **세웠다 눕혔다** 한다 (3.5초 세우고 3초 눕힌다 — 체력바 아래 가는 막대가 그 주기).
       세운 동안은 받는 피해가 60%로 줄고, 붙어서 때리면 가시가 되찌른다. 눕힌 틈에 파고들어 몰아친다
     - 체력이 절반 아래로 내려가면 **가시밭** — 몸 둘레에 가시덤불 고리가 천천히 돈다.
       덤불 안에 서 있으면 찔리고 튕겨 나간다. 고리의 틈으로만 드나들 수 있다

     SPIRAL  가시 소용돌이  몇 갈래의 가시 줄기가 돌면서 쏟아진다     → 도는 방향으로 같이 돌거나 줄기 사이로 파고든다
     ROOTS   뿌리 가시      땅속 뿌리가 여러 줄로 뻗으며 차례로 솟는다 → 줄과 줄 사이에 선다 (몸 가까이는 줄이 붙어 있다)
     RAIN    가시비         내 둘레가 바둑판처럼 나뉘어 한 칸씩 건너 번갈아 터진다 → 붉은 칸에서 빈 칸으로 옮겨 디딘다

   몸에 닿으면 가시에 찔린다. 방 한가운데에 서 있다 — 들어서면 바로 앞이 폭군이다.

   상태 흐름
     intro → idle → (패턴)Wind → [spiral] → idle    (가시 세우기와 가시밭은 패턴과 따로 돈다) */

class ThornTyrant extends Boss {
  constructor(x, y) {
    /* 다른 보스는 방 위쪽에서 기다리지만 폭군은 **방 한가운데**에 뿌리내렸다.
       움직이지 않는 상대라 어느 쪽으로든 돌아 들어갈 수 있어야 하고(위쪽 벽에 붙어 있으면 뒤가 막힌다),
       키가 커서 위쪽에 두면 머리의 꽃이 화면 위 체력바에 가려진다 */
    super(x, World.isArena ? Math.round(World.h / 2) - 2 : y, CONFIG.bosses.tyrant, CONFIG.cactus.levels);
    this.grow = 0;             // 부풂 (-1 ~ 1) — 예고 동작
    this.windTotal = 1;
    this.spin = 0;             // 소용돌이가 지금 겨눈 각도
    this.spinDir = 1;
    this.fireTimer = 0;
    this.spiralTotal = 1;
    this.flipped = false;      // 가시밭 — 도는 방향을 이미 뒤집었는가
    this.bristled = false;     // 가시를 세웠는가
    this.bristleT = this.spec.bristle.off;   // 다음에 바뀌기까지
    this.bristleK = 0;         // 세운 정도 (0 눕힘 ~ 1 세움) — 그림이 부드럽게 따라간다
    this.thornTip = 0;         // '가시!' 글자를 너무 자주 띄우지 않게
    this.cells = [];           // 가시비가 떨어질 칸 [{x, y, t, total, wave}]
    this.thicket = 0;          // 가시밭 고리가 돈 각도 (둘째 단계에서만 쓴다)
    this.thicketTick = 0;
    // 몸통 판정 — 선인장 도트(16x17)를 덩치만큼 키운 것. 팔까지 넣으면 너무 넓어 기둥 쪽만 잡는다
    this.bodyW = Math.round(16 * this.scale * 0.7);
    this.bodyH = Math.round(17 * this.scale * 0.9);
    this.bodyBottom = 7;
  }

  // 가시를 세운 동안은 덜 아프다
  damageTakenMult() { return this.bristled ? this.spec.bristle.guard : 1; }

  // 체력바 아래 막대 — 세운 동안은 남은 시간이 줄어들고(주황), 눕힌 동안은 다시 세울 때까지 차오른다(초록)
  subBar() {
    const b = this.spec.bristle;
    return this.bristled ? { ratio: this.bristleT / b.on, color: '#ff9a5c' } : { ratio: 1 - this.bristleT / b.off, color: '#8fbf3a' };
  }

  think(dt, player) {
    const cfg = this.spec;
    this.checkPhase2();
    this.tick(dt);
    this.thornTip = Math.max(0, this.thornTip - dt);
    this.updateBlasts(dt, player);     // 뿌리 가시는 상태와 무관하게 차례로 솟는다
    this.updateCells(dt, player);      // 가시비도
    if (this.state !== 'intro') this.updateBristle(dt);
    this.bristleK = Util.clamp(this.bristleK + (this.bristled ? dt : -dt) * 7, 0, 1);
    if (this.phase2) this.updateThicket(dt, player);

    switch (this.state) {
      case 'intro':
        this.grow = Math.max(0, Math.sin(this.timer * 6)) * 0.3;
        if (this.timer <= 0) this.toIdle();
        break;

      case 'idle':
        this.grow *= Math.pow(0.02, dt);
        if (this.timer <= 0) this.choose(player);
        break;

      /* ── 가시 소용돌이 ── */
      case 'spiralWind':
        this.grow = 0.3 * this.progress(this.windTotal);
        if (this.timer <= 0) {
          this.state = 'spiral';
          this.timer = this.spiralTotal = this.byPhase(cfg.spiral.time);
          this.spinDir = Math.random() < 0.5 ? 1 : -1;
          this.spin = this.angleTo(player) - this.spinDir * 0.6;   // 첫 줄기는 나를 살짝 비껴 시작해 내 쪽으로 돌아온다
          this.fireTimer = 0;
          this.flipped = false;
          Sound.play('spin');
        }
        break;

      case 'spiral': {
        const sp = cfg.spiral;
        this.grow = 0.12 + Math.sin(World.time * 30) * 0.04;      // 쏘는 동안 부르르 떤다
        this.spin += sp.turn * this.spinDir * dt;
        // 가시밭 — 절반쯤에서 도는 방향이 뒤집힌다 (따라 돌던 발을 되돌려야 한다)
        if (this.phase2 && !this.flipped && this.timer < this.spiralTotal * 0.5) {
          this.flipped = true;
          this.spinDir *= -1;
          FX.ring(this.x, this.y - 10, 18, '#ffffff');
          Sound.play('growl');
        }
        this.fireTimer -= dt;
        while (this.fireTimer <= 0) { this.fireTimer += sp.interval; this.fireArms(); }
        if (this.timer <= 0) this.toIdle();
        break;
      }

      /* ── 뿌리 가시 ── */
      case 'rootsWind':
        this.grow = -0.3 * this.progress(this.windTotal);         // 몸을 낮춰 뿌리에 힘을 싣는다
        if (this.timer <= 0) { this.roots(player); this.toIdle(); }
        break;

      /* ── 가시비 ── */
      case 'rainWind':
        this.grow = 0.45 * this.progress(this.windTotal);         // 머리를 치켜들고 부푼다
        if (this.timer <= 0) { this.rain(player); this.toIdle(); }
        break;
    }

    // 몸에 닿으면 가시에 찔린다
    this.touchPlayer(player, cfg.contactCooldown, Math.max(1, Math.round(this.stats.atk * cfg.thornMult)));
  }

  choose(player) {
    const pick = this.pickPattern(['spiral', 'roots', 'rain']);
    this.windTotal = this.spec[pick].windup;
  }

  /* 가시 세우기 — 패턴과 따로 도는 주기 */
  updateBristle(dt) {
    const b = this.spec.bristle;
    this.bristleT -= dt;
    if (this.bristleT > 0) return;
    this.bristled = !this.bristled;
    this.bristleT = this.bristled ? b.on : b.off;
    if (this.bristled) {
      // 가시가 한꺼번에 곤두선다
      FX.burst(this.x, this.y - 22, 16, ['#efe6c4', '#ffffff', '#8fbf3a'], { speed: 70, life: 0.35, gravity: 0, size: 1 });
      FX.ring(this.x, this.y - 18, 20, '#efe6c4');
      Sound.play('stab');
    } else {
      FX.burst(this.x, this.y - 18, 8, ['#8fbf3a', '#6b4a2a'], { speed: 30, life: 0.4, gravity: 60, size: 1 });
    }
  }

  // 가시를 세운 채 붙어서 때리면 가시가 되찌른다 (원거리로 던진 비수·검기는 닿지 않는다)
  onHit(damage, player) {
    const b = this.spec.bristle;
    if (!this.bristled || !player || player.dead) return;
    if (Util.dist(player.x, player.y, this.x, this.y) > b.reach + this.bodyW / 2) return;
    const before = player.hp;
    player.takeDamage(Math.max(1, Math.round(this.stats.atk * b.thornMult)), this.x, this.y);
    if (player.hp < before && this.thornTip <= 0) {
      this.thornTip = 3;
      FX.number(this.x, this.y - 50, '가시!', '#efe6c4');
    }
  }

  // 갈래마다 가시 한 발 — 겨눈 각도는 think 가 계속 돌린다
  fireArms() {
    const sp = this.spec.spiral, n = this.byPhase(sp.arms);
    const dmg = Math.round(this.stats.atk * sp.damageMult);
    for (let i = 0; i < n; i++) {
      Projectiles.spawn(this.x, this.y - 8, this.spin + (i / n) * Math.PI * 2, {
        speed: sp.speed, damage: dmg, life: sp.life, type: 'cactus', kind: 'needle',
      });
    }
  }

  /* 뿌리 가시 — 나를 겨눈 줄을 가운데 두고 부채처럼 여러 줄. 줄마다 표시가 한꺼번에 깔리고
     몸에서 가까운 것부터 차례로 솟는다. 벽에 닿으면 그 줄은 거기서 끝난다 */
  roots(player) {
    const cfg = this.spec.roots, n = this.byPhase(cfg.lines);
    const base = this.angleTo(player), dmg = Math.round(this.stats.atk * cfg.damageMult);
    const mid = Math.floor(n / 2);
    for (let l = 0; l < n; l++) {
      const a = base + (l - (n - 1) / 2) * cfg.spread;
      for (let s = 0; s < cfg.steps; s++) {
        const d = cfg.first + s * cfg.gap;
        const x = this.x + Math.cos(a) * d, y = this.y + Math.sin(a) * d;
        if (!World.isFreeSpot(x, y, 4)) break;
        this.addBlast(x, y, cfg.delay + s * cfg.stepDelay, cfg.radius, dmg, {
          colors: ['#8fbf3a', '#efe6c4', '#6b4a2a'],
          quiet: l !== mid || s % 3 !== 0,     // 수십 개가 줄지어 터진다 — 소리와 흔들림은 가운데 줄 몇 개만
        });
      }
    }
    this.grow = 0.2;
    FX.addShake(4);
    Sound.play('quake');
  }

  /* 가시비 — 방 바닥을 cell 칸 바둑판으로 나눠, 내 둘레 reach 안의 칸이 한 칸씩 건너 번갈아 터진다.
     칸은 방 모서리에 맞춰 나누므로 늘 같은 자리다. 첫 차례는 내가 선 칸이 들어가는 쪽이다 */
  rain(player) {
    const cfg = this.spec.rain, F = this.floorRect(), C = cfg.cell;
    const waves = this.byPhase(cfg.waves);
    const pi = Math.floor((player.x - F.x0) / C), pj = Math.floor((player.y - F.y0) / C);
    const first = (pi + pj) & 1;
    const n = Math.ceil(cfg.reach / C) + 1;
    for (let i = pi - n; i <= pi + n; i++) {
      for (let j = pj - n; j <= pj + n; j++) {
        const x = F.x0 + (i + 0.5) * C, y = F.y0 + (j + 0.5) * C;
        if (x < F.x0 || x > F.x1 || y < F.y0 || y > F.y1) continue;
        if (Util.dist(x, y, player.x, player.y) > cfg.reach) continue;
        const parity = (i + j) & 1;
        for (let w = 0; w < waves; w++) {
          if (((first + w) & 1) !== parity) continue;
          const t = cfg.delay + w * cfg.gap;
          this.cells.push({ x: x, y: y, t: t, total: t, wave: w });
        }
      }
    }
    this.grow = -0.2;
    FX.burst(this.x, this.y - 30, 22, ['#efe6c4', '#8fbf3a', '#ffffff'], { speed: 120, life: 0.5, gravity: -80 });
    Sound.play('spit');
  }

  updateCells(dt, player) {
    const C = this.spec.rain.cell, dmg = Math.round(this.stats.atk * this.spec.rain.damageMult);
    let boomed = -1;
    for (let i = this.cells.length - 1; i >= 0; i--) {
      const c = this.cells[i];
      c.t -= dt;
      if (c.t > 0) continue;
      this.cells.splice(i, 1);
      FX.burst(c.x, c.y - 2, 4, ['#efe6c4', '#8fbf3a', '#ffffff'], { speed: 40, life: 0.3, gravity: 40, size: 1 });
      boomed = c.wave;
      if (player.dead || Math.abs(player.x - c.x) > C / 2 || Math.abs(player.y - c.y) > C / 2) continue;
      const before = player.hp;
      player.takeDamage(dmg, c.x, c.y);
      // 위에서 꽂히는 가시라 옆으로 밀지 않는다 — 밀려서 다음 차례 칸으로 넘어가면 억울하다
      if (player.hp < before) { player.kx = 0; player.ky = 0; }
    }
    if (boomed >= 0) { FX.addShake(2.5); Sound.play('stab'); }
  }

  /* 가시밭 — 둘째 단계. 덤불 고리가 돌고, 틈이 아닌 곳에 서 있으면 찔려서 가까운 가장자리로 튕겨 나간다 */
  inGap(a) {
    const T = this.spec.thicket, step = Math.PI * 2 / T.gaps;
    for (let k = 0; k < T.gaps; k++) if (Math.abs(Util.angleDiff(a, this.thicket + k * step)) < T.gapHalf) return true;
    return false;
  }

  updateThicket(dt, player) {
    const T = this.spec.thicket;
    this.thicket += T.turn * dt;
    this.thicketTick = Math.max(0, this.thicketTick - dt);
    if (player.dead || this.thicketTick > 0) return;
    const d = Util.dist(player.x, player.y, this.x, this.y + 2);
    if (d < T.inner || d > T.outer) return;
    const a = Math.atan2(player.y - this.y - 2, player.x - this.x);
    if (this.inGap(a)) return;
    this.thicketTick = T.tick;
    // 가까운 쪽 가장자리로 — 바깥이 가까우면 몸 쪽에서, 안쪽이 가까우면 바깥에서 민다
    const out = (T.outer - d) < (d - T.inner);
    const fx = out ? this.x : this.x + Math.cos(a) * (T.outer + 40), fy = out ? this.y : this.y + Math.sin(a) * (T.outer + 40);
    player.takeDamage(Math.max(1, Math.round(this.stats.atk * T.damageMult)), fx, fy);
    FX.burst(player.x, player.y - 4, 6, ['#8fbf3a', '#efe6c4'], { speed: 40, life: 0.3, size: 1 });
  }

  onPhase2() {
    this.thicket = this.angleTo(Game.player);   // 내 쪽이 틈으로 시작한다 — 덤불이 돌아와 덮기 전에 비킬 틈이 있다
    FX.burst(this.x, this.y, 40, ['#4a6b2a', '#8fbf3a', '#6b4a2a'], { speed: 110, life: 0.7, gravity: 30 });
  }

  // 바닥 예고 — 가시밭 고리, 뿌리가 솟을 자리, 가시비가 떨어질 칸
  drawGround(ctx, cam) {
    if (this.phase2) this.drawThicket(ctx, cam);
    this.drawBlasts(ctx, cam);
    this.drawCells(ctx, cam);
  }

  drawCells(ctx, cam) {
    if (!this.cells.length) return;
    const C = this.spec.rain.cell, h = C / 2;
    let next = Infinity;
    for (const c of this.cells) next = Math.min(next, c.wave);
    for (const c of this.cells) {
      const x = Math.round(c.x - cam.x - h), y = Math.round(c.y - cam.y - h);
      if (x < -C || x > CONFIG.VIEW_W || y < -C || y > CONFIG.VIEW_H) continue;
      if (c.wave !== next) {
        // 그다음 차례 — 테두리만 흐리게 (어디로 옮겨 디딜지 미리 보이게)
        ctx.fillStyle = 'rgba(255,138,138,0.35)';
        ctx.fillRect(x + 1, y + 1, C - 2, 1); ctx.fillRect(x + 1, y + C - 2, C - 2, 1);
        ctx.fillRect(x + 1, y + 1, 1, C - 2); ctx.fillRect(x + C - 2, y + 1, 1, C - 2);
        continue;
      }
      const urgent = c.t < 0.3;
      if (urgent && Math.floor(c.t * 20) % 2 === 0) continue;
      ctx.globalAlpha = 0.16 + (1 - c.t / c.total) * 0.24;
      ctx.fillStyle = '#ff5c5c';
      ctx.fillRect(x + 1, y + 1, C - 2, C - 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = urgent ? '#ffffff' : '#ff8a8a';
      ctx.fillRect(x + 1, y + 1, C - 2, 1); ctx.fillRect(x + 1, y + C - 2, C - 2, 1);
      ctx.fillRect(x + 1, y + 1, 1, C - 2); ctx.fillRect(x + C - 2, y + 1, 1, C - 2);
    }
  }

  /* 가시덤불 고리 — 덤불 포기를 세 줄로 촘촘히 심는다. 포기 자리는 고리에 붙어 함께 돌므로
     틈 가장자리에서 포기가 나타났다 사라지지 않는다. 화면 아래쪽 포기가 위쪽을 덮게 y 순서로 그린다 */
  drawThicket(ctx, cam) {
    const T = this.spec.thicket, cx = this.x - cam.x, cy = this.y + 2 - cam.y;
    const spots = [];
    [T.inner + 6, (T.inner + T.outer) / 2, T.outer - 6].forEach((r, row) => {
      const n = Math.round(Math.PI * 2 * r / 8);
      for (let i = 0; i < n; i++) {
        const a = ((i + row * 0.5) / n) * Math.PI * 2 + this.thicket;
        if (this.inGap(a)) continue;
        const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
        if (x < -8 || x > CONFIG.VIEW_W + 8 || y < -8 || y > CONFIG.VIEW_H + 8) continue;
        spots.push({ x: x, y: y, v: (i + row) % 3 });
      }
    });
    spots.sort((p, q) => p.y - q.y);
    for (const s of spots) {
      const cv = ThornTyrant.bramble(s.v);
      ctx.drawImage(cv, s.x - (cv.width >> 1), s.y - (cv.height >> 1));
    }
  }

  // 가시덤불 한 포기 (세 가지 모양) — 짙은 초록 덤불에 갈색 줄기, 희게 삐져나온 가시
  static bramble(v) {
    return Creatures.get('bramble:' + v, () => {
      const p = new Pix(12, 10);
      p.blob(6, 5.5, v === 1 ? 4.6 : 5.2, v === 2 ? 3.4 : 3.9, Art.ramp(100, 38, 5, 14, 46), { ambient: 0.3 });
      [[1, 3], [2, 2], [10, 3], [9, 2], [5, 1], [7, 0]].forEach(([x, y], i) => { if ((i + v) % 3 !== 0) p.set(x, y, '#6b4a2a'); });
      [[0, 5], [3, 1], [8, 1], [11, 5], [2, 8], [9, 8], [6, 0], [4, 9]].forEach(([x, y], i) => { if ((i + v) % 2 === 0) p.set(x, y, '#efe6c4'); });
      return Creatures.finish(p, false);
    });
  }

  drawBody(ctx, sx, sy) {
    this.drawShadow(ctx, sx, sy, 6 * this.scale);
    // 폭군 — 팔이 넷, 머리 위에 핏빛 꽃 왕관. 부푼 크기 그대로 새로 그린다
    const cv = Creatures.cactusMob(Math.round(16 * this.scale), 1 + this.grow * 0.5, this.hurtFlash > 0, true);
    const topY = Creatures.blit(ctx, cv, sx, sy);
    // 곤두선 가시 — 몸 둘레로 희게 뻗는다 (세운 정도만큼 길게)
    if (this.bristleK > 0) {
      const k = this.bristleK, cxp = sx, cyp = sy + 7 - cv.height * 0.5;
      const rx = cv.width * 0.42, ry = cv.height * 0.48;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + 0.17;
        const len = Math.round((2 + (i % 3)) * k);
        const x0 = cxp + Math.cos(a) * rx, y0 = cyp + Math.sin(a) * ry;
        for (let s = 0; s <= len; s++) {
          ctx.fillStyle = s === len ? '#ffffff' : '#efe6c4';
          ctx.fillRect(Math.round(x0 + Math.cos(a) * s), Math.round(y0 + Math.sin(a) * s), 1, 1);
        }
      }
    }
    if (this.warn > 0) this.drawWarning(ctx, sx, topY + 2, 1 - this.warn / 0.6);
  }
}
