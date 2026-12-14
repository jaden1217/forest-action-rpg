'use strict';

/* 미니맵 — 지형을 "1타일 = 1픽셀"로 미리 그려두고 필요한 부분만 잘라 쓴다.
   지형은 변하지 않으므로 맵을 만들 때 한 번만 그리면 되고,
   움직이는 것(플레이어·몬스터·드랍)만 매 프레임 점으로 찍는다.

     구석 미니맵 : 플레이어 주변만 잘라서 항상 표시
     전체 지도(M): 맵 전체를 2배로 키워 화면 가운데 표시 (시간 정지) */

const Minimap = {
  canvas: null,
  W: 0,
  H: 0,
  VIEW_W: 50,   // 구석 미니맵이 보여주는 타일 수
  VIEW_H: 38,

  /* 타일 색 — [지역][타일종류]. 지역마다 바닥색이 달라서
     지도만 봐도 "여기부터 깊은 숲, 저기부터 포자 골짜기"가 바로 보인다.
     (TILE_GRASS, TILE_DIRT, TILE_SAND, TILE_WATER, TILE_MEADOW 순서) */
  // 바닥·나무 색은 맵마다 다르다 (CONFIG.maps[*].minimap — [색 줄][타일 종류])

  build() {
    const W = World.cols, H = World.rows;
    this.W = W; this.H = H;
    this.canvas = makeCanvas(W, H);
    const ctx = this.canvas.getContext('2d');

    const pal = World.spec.minimap;
    const img = ctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const row = pal.tiles[World.colorRow[i]] || pal.tiles[0];
      const c = row[World.tiles[i]] || row[0];
      img.data[i * 4] = c[0];
      img.data[i * 4 + 1] = c[1];
      img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    // 나무를 어두운 점으로 찍으면 숲이 빽빽한 곳이 한눈에 보인다
    for (const p of World.props) {
      if (!p.tree) continue;
      const tx = Math.floor(p.x / CONFIG.TILE), ty = Math.floor(p.y / CONFIG.TILE);
      ctx.fillStyle = pal.tree[World.colorRow[ty * W + tx]] || pal.tree[0];
      ctx.fillRect(tx, ty, 1, 1);
    }

    // 동굴 입구·상인·비석은 이정표라 눈에 띄게 찍는다 (동굴 주황, 상인 노랑, 비석 하늘색)
    for (const p of World.props) {
      if (!p.landmark) continue;
      ctx.fillStyle = p.landmark === 'shop' ? '#ffe066'
        : (p.landmark === 'portal' ? '#5ff0ff'
        : (p.landmark === 'board' ? '#e8dcc0' : (p.landmark === 'forge' ? '#ff8a3c'
        : (p.landmark === 'alchemist' ? '#7dff8a' : (p.landmark === 'stash' ? '#ffffff' : '#e08a4f')))));
      ctx.fillRect(Math.floor(p.x / CONFIG.TILE) - 1, Math.floor(p.y / CONFIG.TILE) - 1, 3, 3);
      ctx.fillStyle = '#1d1a17';
      ctx.fillRect(Math.floor(p.x / CONFIG.TILE), Math.floor(p.y / CONFIG.TILE), 1, 1);
    }

    // 거점 안전구역 — 울타리 경계를 지도에도 네모로 그린다
    try {
      const z = (typeof Village !== 'undefined' && Village.zoneFor) ? Village.zoneFor(World.mapId) : null;
      if (z) {
        const T = CONFIG.TILE;
        ctx.strokeStyle = '#e8dcc0';
        ctx.lineWidth = 1;
        ctx.strokeRect(z.x0 / T, z.y0 / T, (z.x1 - z.x0) / T, (z.y1 - z.y0) / T);
      }
    } catch (err) { /* 지도 장식은 실패해도 된다 */ }
  },

  /* ── 구석 미니맵 ───────────────────────────────────────── */

  drawCorner(ctx, player, enemies) {
    if (!this.canvas) return;
    const bw = Math.min(this.VIEW_W, this.W), bh = Math.min(this.VIEW_H, this.H);
    const x = CONFIG.VIEW_W - bw - 6, y = CONFIG.VIEW_H - bh - 6;

    // 플레이어를 가운데 두되 맵 밖으로는 나가지 않게 자른다
    const sx = Util.clamp(Math.round(player.x / CONFIG.TILE - bw / 2), 0, this.W - bw);
    const sy = Util.clamp(Math.round(player.y / CONFIG.TILE - bh / 2), 0, this.H - bh);

    ctx.fillStyle = '#17110d';
    ctx.fillRect(x - 1, y - 1, bw + 2, bh + 2);
    ctx.globalAlpha = 0.82;
    ctx.drawImage(this.canvas, sx, sy, bw, bh, x, y, bw, bh);
    ctx.globalAlpha = 1;
    Fog.draw(ctx, World.mapId, x, y, sx, sy, bw, bh, 1);   // 안 가본 곳은 덮인다

    this.drawDots(ctx, x, y, sx, sy, bw, bh, 1, player, enemies);

    // 지역 이름 대신 이 자리의 몬스터 기준 레벨을 붙여둔다 — 어디까지 왔는지 한눈에 보인다
    const lv = World.levelAt(player.x, player.y);
    const label = lv + '레벨 지역';
    UI.drawText(ctx, label, x + bw - UI.textWidth(label), y - 7, difficultyColor(lv, player.level), false);
  },

  /* ── 전체 지도 ─────────────────────────────────────────── */

  drawFull(ctx, player, enemies) {
    if (!this.canvas) return;
    // 맵이 커져도 화면 안에 들어오도록 배율을 맞춘다 (도트가 뭉개지지 않게 정수 배율만)
    const scale = Math.max(1, Math.floor(Math.min(
      (CONFIG.VIEW_W - 36) / this.W,
      (CONFIG.VIEW_H - 40) / this.H
    )));
    const w = this.W * scale, h = this.H * scale;
    const x = Math.round((CONFIG.VIEW_W - w) / 2), y = Math.round((CONFIG.VIEW_H - h) / 2);

    ctx.fillStyle = 'rgba(10,12,10,0.78)';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
    ctx.fillStyle = '#17110d';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.drawImage(this.canvas, 0, 0, this.W, this.H, x, y, w, h);
    Fog.draw(ctx, World.mapId, x, y, 0, 0, this.W, this.H, scale);

    this.drawDots(ctx, x, y, 0, 0, this.W, this.H, scale, player, enemies);

    // 얼마나 밝혔는지 — 지도가 '내가 만든 기록'이 되는 숫자
    const pct = Math.round(Fog.percent(World.mapId) * 100);
    UI.drawText(ctx, '지도  ' + pct + '%', CONFIG.VIEW_W / 2, y - 11, '#9be564', true);
    UI.drawText(ctx, 'M 닫기', CONFIG.VIEW_W / 2, y + h + 5, '#7fa86a', true);
  },

  /* ── 움직이는 것들 ─────────────────────────────────────── */

  // ox,oy = 화면상 지도 왼쪽 위 / sx,sy = 잘라낸 시작 타일 / scale = 타일당 픽셀 수
  drawDots(ctx, ox, oy, sx, sy, bw, bh, scale, player, enemies) {
    const T = CONFIG.TILE;
    const put = (wx, wy, color, size) => {
      const mx = Math.floor(wx / T) - sx, my = Math.floor(wy / T) - sy;
      if (mx < 0 || my < 0 || mx >= bw || my >= bh) return;
      ctx.fillStyle = color;
      ctx.fillRect(ox + mx * scale, oy + my * scale, size * scale, size * scale);
    };

    /* 보물 상자 — 아직 안 연 것만 금빛으로 깜빡인다. 연 것은 어둡게 남아
       "저기는 이미 다녀왔다"가 보인다 */
    if (World.chests) {
      for (const c of World.chests) {
        if (!Fog.seenAt(World.mapId, c.x, c.y)) continue;   // 안 가본 곳의 상자는 안 보인다
        const open = Landmarks.isOpened(c.mapId, c.index);
        if (open) { put(c.x, c.y, '#6f6a5c', 1); continue; }
        if (Math.floor(World.time * 3) % 2 === 0) continue;
        put(c.x, c.y, '#ffe066', 1);
      }
    }

    /* 바닥 물건과 몬스터도 **가본 곳에서만** 찍는다 —
       안 그러면 안개로 덮어놓고 그 위에 점을 뿌려서 가리는 의미가 없다 */
    for (const d of Items.drops) {
      if (!Fog.seenAt(World.mapId, d.x, d.y)) continue;
      put(d.x, d.y, d.kind === 'weapon' ? '#ffffff' : '#ffd93d', 1);
    }
    for (const s of enemies) {
      if (s.dead) continue;
      if (!Fog.seenAt(World.mapId, s.x, s.y)) continue;
      // 엘리트는 접두사 색으로 두 칸 — 점들 사이에서 혼자 눈에 띈다
      if (s.elite) { put(s.x, s.y, Elite.dotColor(s), 2); continue; }
      // 점 색도 이름표와 같은 규칙 — 지도만 봐도 어느 쪽이 버거운지 보인다
      put(s.x, s.y, difficultyColor(s.level, player.level), 1);
    }

    this.drawBossCaves(ctx, ox, oy, sx, sy, bw, bh, scale);

    this.drawPlayerMark(ctx, ox, oy, sx, sy, bw, bh, scale, player);
  },

  /* 플레이어 — 예전엔 흰 십자였는데, 쉬운 몬스터 점(흰색)이 잔뜩 깔리면 그 사이에 묻혔다.
     밝은 **노랑**으로, 팔을 두 칸씩 늘린 큰 십자에 어두운 테두리를 두르고,
     둘레에 퍼져 나가는 고리를 1초마다 띄운다. 깜빡이지 않는다 (사라지는 순간이 없게).
     (처음엔 분홍이었다가 12-14 에 노랑으로. 포션·상자 점도 노란 기운이지만 1칸짜리라 크기와 테두리로 갈린다) */
  PLAYER_COLOR: '#fff200',

  drawPlayerMark(ctx, ox, oy, sx, sy, bw, bh, scale, player) {
    const T = CONFIG.TILE;
    const mx = Math.floor(player.x / T) - sx, my = Math.floor(player.y / T) - sy;
    if (mx < 0 || my < 0 || mx >= bw || my >= bh) return;
    const u = scale;
    const px = ox + mx * u, py = oy + my * u;   // 가운데 칸의 왼쪽 위
    const arm = 2;                               // 가운데에서 팔이 뻗는 칸 수

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, bw * scale, bh * scale);    // 지도 밖으로 넘치지 않게
    ctx.clip();

    // 퍼지는 고리 — 1.2초마다 가운데에서 바깥으로 번지며 옅어진다
    const t = (World.time % 1.2) / 1.2;
    const r = Math.round((3 + t * 5) * u);
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = this.PLAYER_COLOR;
    ctx.lineWidth = Math.max(1, u);
    ctx.strokeRect(px + u / 2 - r, py + u / 2 - r, r * 2, r * 2);
    ctx.globalAlpha = 1;

    // 어두운 테두리 (십자보다 한 칸씩 두껍게)
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(px - (arm + 1) * u, py - u, (arm * 2 + 3) * u, u * 3);
    ctx.fillRect(px - u, py - (arm + 1) * u, u * 3, (arm * 2 + 3) * u);
    // 노란 십자
    ctx.fillStyle = this.PLAYER_COLOR;
    ctx.fillRect(px - arm * u, py, (arm * 2 + 1) * u, u);
    ctx.fillRect(px, py - arm * u, u, (arm * 2 + 1) * u);
    // 한가운데는 흰 점 — 정확한 자리
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px, py, u, u);
    ctx.restore();
  },

  /* 보스 동굴 — 안개와 상관없이 **늘** 해골로 찍는다.
     어디에 보스가 있는지는 처음부터 알려주고, 가는 길은 직접 밝히게 한다.
     아직 못 잡은 보스는 붉게, 잡은 보스는 회색으로 가라앉힌다. */
  SKULL: [
    '.###.',
    '#####',
    '#.#.#',
    '#####',
    '.#.#.',
  ],

  drawBossCaves(ctx, ox, oy, sx, sy, bw, bh, scale) {
    if (World.isArena || !World.caves) return;
    const T = CONFIG.TILE;
    // 구석 미니맵은 1픽셀 도트, 전체 지도는 배율만큼 키운다
    const u = Math.max(1, scale);
    const rows = this.SKULL, n = rows.length;
    for (let i = 0; i < World.caves.length; i++) {
      const cave = World.caves[i];
      if (!cave) continue;
      const mx = Math.floor(cave.x / T) - sx, my = Math.floor(cave.y / T) - sy;
      if (mx < 0 || my < 0 || mx >= bw || my >= bh) continue;
      const key = Game.bossKey(i);
      const slain = !!(key && Game.bossSlain && Game.bossSlain[key]);
      // 해골 한가운데가 동굴 자리에 오게
      const cx = ox + mx * scale + Math.floor(scale / 2), cy = oy + my * scale + Math.floor(scale / 2);
      const left = cx - Math.floor(n * u / 2), top = cy - Math.floor(n * u / 2);
      // 어두운 테두리 — 밝은 모래·눈 위에서도 보이게. 지도 밖으로는 넘치지 않게 자른다
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, bw * scale, bh * scale);
      ctx.clip();
      ctx.fillStyle = '#17110d';
      ctx.fillRect(left - u, top - u, (n + 2) * u, (n + 2) * u);
      ctx.fillStyle = slain ? '#8f9aa8' : '#ff5a4a';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < rows[r].length; c++) {
          if (rows[r][c] === '#') ctx.fillRect(left + c * u, top + r * u, u, u);
        }
      }
      ctx.restore();
    }
  },
};
