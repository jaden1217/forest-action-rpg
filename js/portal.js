'use strict';

/* 텔레포트 비석 — 어디로 갈지 고른다 (로드맵 12주차).

   무대가 둘일 때는 비석이 "반대편"만 가리키면 됐다. 셋이 되면서 그게 안 된다 —
   설원에서 사막으로 돌아가려면, 숲에서 설원으로 곧장 가려면 **고를 수 있어야 한다.**

   그래서 비석 앞에서 F 를 누르면 작은 창이 뜨고, 세 무대가 한눈에 보인다.
     - 지금 있는 곳은 회색으로 '여기'
     - 아직 못 여는 곳은 무엇을 잡아야 열리는지 붉게
     - 열린 곳은 그곳 몬스터 레벨대와 함께

   관문(CONFIG.gate.needs)이 이 창 하나로 다 보이므로, "다음에 뭘 해야 하지"가
   비석 앞에 서면 답이 나온다. */

const Portal = {
  open: false,
  cursor: 0,
  message: '',
  messageTimer: 0,

  reset() {
    this.open = false;
    this.cursor = 0;
    this.message = '';
    this.messageTimer = 0;
  },

  // 이 맵에 들어가려면 잡아야 하는 보스 id 목록 (조건이 없으면 빈 배열)
  needOf(mapId) {
    const needs = (CONFIG.gate && CONFIG.gate.needs) || {};
    const n = needs[mapId];
    if (!n) return [];
    return Array.isArray(n) ? n : [n];
  },

  // 관문의 보스를 **모두** 잡았는가
  unlocked(mapId) {
    const slain = (Game && Game.bossSlain) || {};
    return this.needOf(mapId).every(id => slain[id]);
  },

  /* 잠긴 곳의 안내 — "태초의 숲 보스 처치 1/3" 과 아직 못 잡은 보스 이름들.
     관문 보스가 어느 맵의 동굴에 있는지는 CONFIG.maps 의 caves 에서 찾는다 */
  needInfo(mapId) {
    const list = this.needOf(mapId);
    if (!list.length) return null;
    const slain = (Game && Game.bossSlain) || {};
    let src = null;
    for (const id in CONFIG.maps) {
      if ((CONFIG.maps[id].caves || []).some(c => c.boss === list[0])) { src = CONFIG.maps[id].name; break; }
    }
    const done = list.filter(id => slain[id]).length;
    const left = list.filter(id => !slain[id]).map(id => (CONFIG.bosses[id] || {}).name || id);
    return {
      text: (src ? src + ' 보스' : '보스') + ' 처치 ' + done + '/' + list.length,
      left: left,
      src: src, done: done, total: list.length,
    };
  },

  // 갈 수 있는 곳 목록 — 지금 있는 곳도 넣는다 (지도처럼 읽히게)
  entries() {
    const list = [];
    for (const id in CONFIG.maps) {
      const spec = CONFIG.maps[id];
      const info = this.needInfo(id);
      list.push({
        id: id, name: spec.name, color: spec.color,
        range: spec.levelRange,
        here: World.mapId === id,
        ok: this.unlocked(id),
        need: info ? info.text : null,     // "태초의 숲 보스 처치 1/3"
        left: info ? info.left : [],       // 아직 못 잡은 보스 이름들
        info: info,                        // 조건 자체 (어느 맵의 보스 몇 마리, 몇 마리 잡았나) — 없으면 null
      });
    }
    return list;
  },

  openPortal() {
    this.open = true;
    this.message = '';
    this.messageTimer = 0;
    // 커서는 '지금 있는 곳' 다음 줄에서 시작한다 — 보통 가려는 곳이 그 아래다
    const list = this.entries();
    const here = list.findIndex(e => e.here);
    this.cursor = (here + 1) % list.length;
    Sound.play('shopOpen');
  },

  close() {
    this.open = false;
    Sound.play('shopClose');
  },

  say(text) { this.message = text; this.messageTimer = 1.8; },

  handleInput(player) {
    this.messageTimer = Math.max(0, this.messageTimer - 1 / 60);
    if (this.messageTimer <= 0) this.message = '';
    const list = this.entries(), P = Input.pressed;
    if (P.KeyW || P.ArrowUp) this.cursor = (this.cursor + list.length - 1) % list.length;
    if (P.KeyS || P.ArrowDown) this.cursor = (this.cursor + 1) % list.length;
    if (P.Space || P.Enter) {
      const pick = list[this.cursor];
      delete P.Space; delete P.Enter;
      if (pick.here) { this.say('지금 있는 곳이다'); Sound.play('error'); return; }
      if (!pick.ok) { this.say('남은 보스 ' + pick.left.join(' · ')); Sound.play('error'); return; }
      this.close();
      Game.beginTransition(() => Game.travel(pick.id));
      return;
    }
    if (P.KeyF || P.Escape) { this.close(); delete P.KeyF; }
  },

  /* 비석에 다가가면 옆에 뜨는 안내판 — 이 세계의 지역 목록과, 지역마다 **여는 조건**을 늘 보여준다.
     조건은 열렸든 안 열렸든 그대로 적고(채웠으면 초록, 아직이면 빨강), 지금 상태는 이름 옆에 작게 붙인다.

        ┌─────────────── 비석 ───────────────┐
        │ 태초의 숲                 현재 위치 │
        │   조건 없음                         │
        │ 작열하는 사막                봉인됨 │
        │   태초의 숲 보스 3마리 처치 1/3     │
        │ 얼어붙은 고원                봉인됨 │
        │   작열하는 사막 보스 3마리 처치 0/3 │
        └─────────────────────────────────────┘
     'F  비석'(갈 곳이 없으면 '봉인됨')은 비석 머리 위에 따로 뜬다. */
  conditionOf(it) {
    const c = it.info;
    if (!c) return { text: '조건 없음', color: '#8fe0a8' };
    const text = (c.src ? c.src + ' 보스 ' : '보스 ') + c.total + '마리 처치 ' + c.done + '/' + c.total;
    return { text: text, color: c.done >= c.total ? '#8fe0a8' : '#ff6b6b' };
  },

  statusOf(it) {
    if (it.here) return { text: '현재 위치', color: '#8f9aa8' };
    if (it.ok) return { text: '열림', color: '#8fe0a8' };
    return { text: '봉인됨', color: '#ff6b6b' };
  },

  drawPrompt(ctx, cam) {
    const p = World.portal;
    if (!p || this.open) return;   // 창을 열었으면 창이 대신한다
    const sx = Math.round(p.x - cam.x), sy = Math.round(p.y - cam.y);
    const list = this.entries();
    const rows = list.map(it => ({ it, cond: this.conditionOf(it), stat: this.statusOf(it) }));

    /* 작게 — 처음 판은 화면 가로 29%·세로 36% 를 덮어 너무 컸다(12-14).
       글자를 3/4 크기로 쓰고, 머리 줄('비석')은 뺀다 (비석 위에 간판이 이미 있다). 간격도 좁힌다.
       → 가로 약 22%·세로 약 22% */
    const S = UI.TEXT_SCALE * 0.75;
    const tw = (t) => UI.textWidth(t, S);
    const PAD = 4, INDENT = 4, LINE = 6, ROW = 14, SEP = 8;
    let textW = 0;
    for (const r of rows) {
      textW = Math.max(textW, tw(r.it.name) + SEP + tw(r.stat.text), INDENT + tw(r.cond.text));
    }
    const w = Math.ceil(textW + PAD * 2), h = rows.length * ROW + PAD;

    /* 비석 **옆** — 위에 얹으면 화면(216px) 가운데 선 비석과 그 앞의 나를 덮어버린다.
       오른쪽에 붙이고, 자리가 모자라면 왼쪽으로 넘긴다.
       위쪽 가운데에 이름표(맵 이름 등)가 떠 있으면 그 아래로 (동굴 이름판과 같은 규칙) */
    const g = Game;
    const bannerUp = g.lairBanner > 0 || g.forestBanner > 0 || g.gateBanner > 0 || g.finaleBanner > 0
      || (typeof Events !== 'undefined' && Events.notice > 0);
    const minY = bannerUp ? 42 : CONFIG.village.signMinY;
    const GAP = 16;   // 비석 가운데에서 판까지 (비석 폭의 절반 + 여유)
    let x = sx + GAP;
    if (x + w > CONFIG.VIEW_W - 2) x = sx - GAP - w;
    x = Util.clamp(x, 2, CONFIG.VIEW_W - w - 2);
    const y = Util.clamp(sy - 24 - Math.round(h / 2), minY, Math.max(minY, CONFIG.VIEW_H - h - 34));

    UI.panel(ctx, x, y, w, h, '#5ff0ff');
    for (let i = 0; i < rows.length; i++) {
      const { it, cond, stat } = rows[i], ry = y + PAD + i * ROW;
      // 지역 사이 가는 줄
      if (i > 0) UI.divider(ctx, x + 3, ry - 2, w - 6);
      // 이름 — 갈 수 있는 곳은 그 땅의 색, 지금 있는 곳과 잠긴 곳은 가라앉힌다. 상태는 오른쪽 끝에
      UI.drawText(ctx, it.name, x + PAD, ry, (it.ok && !it.here) ? it.color : '#8f9a88', false, undefined, S);
      UI.drawText(ctx, stat.text, x + w - PAD - tw(stat.text), ry, stat.color, false, undefined, S);
      // 조건 — 늘 적는다
      UI.drawText(ctx, cond.text, x + PAD + INDENT, ry + LINE, cond.color, false, undefined, S);
    }

    // 비석 머리 위 안내 — 갈 곳이 있으면 F 가 깜빡이고, 없으면 봉인됨
    const ly = Math.max(minY, sy - 52);
    const open = list.some(e => !e.here && e.ok);
    if (!open) { UI.drawText(ctx, '봉인됨', sx, ly, '#8f9aa8', true); return; }
    if (Math.floor(World.time * 3) % 2 === 0) return;
    UI.drawText(ctx, 'F  비석', sx, ly, '#5ff0ff', true);
  },

  /* ── 창 ──────────────────────────────────────────────── */
  draw(ctx, player) {
    const list = this.entries();
    const w = 216, h = 54 + list.length * 18;
    const x = Math.round((CONFIG.VIEW_W - w) / 2), y = Math.round((CONFIG.VIEW_H - h) / 2);
    UI.panel(ctx, x, y, w, h, '#5ff0ff');
    UI.divider(ctx, x + 6, y + 15, w - 12);
    UI.drawText(ctx, '비석', x + w / 2, y + 6, '#5ff0ff', true);

    const rowY = y + 24, rowH = 18;
    for (let i = 0; i < list.length; i++) {
      const it = list[i], ry = rowY + i * rowH;
      if (i === this.cursor) {
        ctx.fillStyle = 'rgba(95,240,255,0.12)';
        ctx.fillRect(x + 6, ry - 4, w - 12, rowH - 2);
        UI.drawText(ctx, '>', x + 9, ry, '#5ff0ff');
      }
      // 이름 — 지금 있는 곳은 가라앉히고, 잠긴 곳은 어둡게
      const nameColor = it.here ? '#6f7a68' : (it.ok ? it.color : '#6f7a68');
      UI.drawText(ctx, it.name, x + 18, ry, nameColor);

      // 오른쪽 — 여기 / 레벨대 / 잠금 조건
      if (it.here) {
        UI.drawText(ctx, '현재 위치', x + w - 12 - UI.textWidth('현재 위치'), ry, '#8f9aa8');
      } else if (it.ok) {
        const lv = it.range[0] + '~' + it.range[1] + '레벨';
        UI.drawText(ctx, lv, x + w - 12 - UI.textWidth(lv), ry, '#8f9aa8');
      } else {
        const need = it.need;
        UI.drawText(ctx, need, x + w - 12 - UI.textWidth(need), ry, '#c05a5a');
      }
      // 둘째 줄 — 잠긴 곳만, 왜 못 가는지 한 번 더 또렷하게는 않는다 (줄이 빽빽해진다)
    }

    const footY = y + h - 19;
    if (this.message) UI.drawText(ctx, this.message, x + w / 2, footY, '#ff6b6b', true);
    else UI.drawText(ctx, 'W S 고르기   스페이스 이동', x + w / 2, footY, '#7fa86a', true);
    UI.drawText(ctx, '일시정지 · F 닫기', x + w / 2, footY + 8, '#5f6b59', true);
  },
};
