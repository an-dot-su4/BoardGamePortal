// 追加ゲームのブラウザ通し確認（?local=1 で複数タブ）
//   node tests/e2e-games.mjs [ゲームID...]   … 省略すると全部
//   SHOTS=dir で各ゲームのスクリーンショットを保存、MOBILE=1 でスマホ幅（390px）、LANDSCAPE=1 でスマホの横画面（844×390）
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { GAMES } from '../games/registry.js';
import * as SB from '../games/sevenbridge/logic.js';
import * as TB from '../games/tobikoe/logic.js';
import * as NP from '../games/nanpure/logic.js';
import { CARDS as KR_CARDS } from '../games/karuta/cards.js';
import * as M10 from '../games/make10/logic.js';

const PORT = 8138;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const server = spawn('npx', ['--yes', 'http-server', '-p', String(PORT), '-c-1', '-s', '.'], { stdio: 'ignore' });
// この開発環境では Playwright 同梱版と違う Chromium が入っていることがあるので、あればそれを使う
// （通常の Chrome は操作の待ちが長く20倍以上遅いので、ヘッドレス版を優先する）
function localChromium() {
  const root = '/opt/pw-browsers';
  if (!existsSync(root)) return undefined;
  const shell = readdirSync(root).find(d => d.startsWith('chromium_headless_shell-'));
  const path = shell && `${root}/${shell}/chrome-headless-shell-linux64/chrome-headless-shell`;
  if (path && existsSync(path)) return path;
  return existsSync(`${root}/chromium`) ? `${root}/chromium` : undefined;
}
const executablePath = process.env.CHROMIUM_PATH ?? localChromium();
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const errors = [];

async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('サーバーが起動しません');
}

// gameName のゲームで部屋を作り、names の人数でゲーム開始まで進める
const VIEWPORT = process.env.LANDSCAPE ? { width: 844, height: 390 } : process.env.MOBILE ? { width: 390, height: 844 } : { width: 1100, height: 900 };

async function openGame(gameName, names, viewport = VIEWPORT, beforeStart = null) {
  const touch = process.env.MOBILE || process.env.LANDSCAPE ? { hasTouch: true, isMobile: true } : {};
  const context = await browser.newContext({ viewport, ...touch });
  const pages = [];
  for (const name of names) {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${gameName}/${name}: ${e.message}`));
    page.on('console', m => m.type() === 'error' && errors.push(`${gameName}/${name}: ${m.text()}`));
    page.on('dialog', d => d.accept());
    pages.push(page);
  }
  const [host, ...guests] = pages;
  // 試作ゲーム（trial）はメインのポータルではなく試作ページ（lab.html）に並ぶ
  const trial = GAMES.find(g => g.name === gameName)?.trial;
  await host.goto(`${BASE}/${trial ? 'lab.html' : ''}?local=1`);
  await host.fill('#name', names[0]);
  await host.locator('.game-card').filter({ has: host.locator('h3', { hasText: new RegExp(`^${gameName}$`) }) })
    .getByRole('button', { name: '部屋を作る' }).click();
  await host.waitForURL(/room\.html/);
  const code = new URL(host.url()).hash.slice(1);
  for (const [i, page] of guests.entries()) {
    await page.goto(`${BASE}/room.html?local=1#${code}`);
    await page.fill('input[placeholder="例: たろう"]', names[i + 1]);
    await page.getByRole('button', { name: '参加する' }).click();
  }
  await host.waitForFunction(n => document.querySelectorAll('#players li').length === n, names.length);
  if (beforeStart) await beforeStart(host, guests);
  await host.getByRole('button', { name: '▶ ゲーム開始' }).click();
  for (const p of pages) await p.waitForSelector('.game-root .table');
  return { pages, context };
}

const pause = (page, ms = 120) => page.waitForTimeout(ms);
const has = async (page, selector) => (await page.locator(selector).count()) > 0;

const scenarios = {
  async tenka() {
    let banned = null;
    const { pages } = await openGame('天下札', ['あき', 'はる'], VIEWPORT, async (host, [guest]) => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
      // 既定は平安＋鎌倉のおすすめセット。TENKA_ERAS="江戸" TENKA_PRESET=edo-chounin のように変えられる
      const eras = (process.env.TENKA_ERAS ?? '鎌倉').split(',');
      const preset = process.env.TENKA_PRESET ?? 'kamakura-houkou';
      for (const era of eras) await host.locator('label.tk-set-check', { hasText: era }).locator('input').check();
      await host.locator(`select:has(option[value="${preset}"])`).selectOption(preset);
      await guest.waitForSelector(`select:has(option[value="${preset}"]:checked)`);
      await host.locator('details.tk-ban summary').click();
      // おすすめセットに入っている検非違使を BAN する（代わりが入るはず）
      await host.locator('.tk-ban-grid [data-card="kebiishi"]').click();
      await host.waitForSelector('.tk-ban-grid [data-card="kebiishi"].tk-dim');
      banned = 'kebiishi';
      await guest.waitForSelector('.tk-ban-grid [data-card="kebiishi"]');
      await shot(host, 'tenka-0-lobby');
    });
    for (const p of pages) await p.waitForSelector('.tk-supply');
    for (const p of pages) assert.equal(await p.locator(`.tk-supply [data-card="${banned}"]`).count(), 0, 'BAN した札が出た');
    assert.equal(await pages[0].locator('.tk-supply .tk-row').first().locator('.tk-card').count(), 10);

    // 人間2人は「お金だけ」で遊ぶ。CPU の手番は自動で進む
    let humanTurns = 0;
    for (let i = 0; i < 120 && humanTurns < 8; i++) {
      for (const p of pages) {
        if (await has(p, '.tk-prompt')) {
          if (await has(p, '.tk-prompt button:text("決定")')) {
            const btn = p.locator('.tk-prompt button:text("決定")');
            const cards = p.locator('.tk-hand button.tk-card');
            for (let k = 0; k < (await cards.count()) && (await btn.isDisabled()); k++) await cards.nth(k).click();
            await btn.click();
          } else await p.locator('.tk-prompt button').first().click();
          continue;
        }
        if (!(await has(p, 'text=あなたの手番'))) continue;
        if (await has(p, 'button:text("💰 財宝をすべて出す")')) await p.getByRole('button', { name: '💰 財宝をすべて出す' }).click();
        if (await has(p, 'button:has-text("蓄えを使う")')) await p.locator('button:has-text("蓄えを使う")').click();
        const affordable = p.locator('.tk-supply .tk-selected');
        if ((await affordable.count()) > 0) {
          await affordable.last().click();
          if (humanTurns === 1) await shot(p, 'tenka-2-zoom');
          await p.locator('.tk-zoom button:has-text("文で購入")').click();
        }
        if (humanTurns === 2) await shot(p, 'tenka-1-game');
        if (await has(p, 'button:text("購入フェーズへ")')) {
          await p.getByRole('button', { name: '購入フェーズへ' }).click();
          await p.waitForSelector('button:text("手番を終える")');
        }
        await p.getByRole('button', { name: '手番を終える' }).click();
        await p.waitForSelector('button:text("手番を終える")', { state: 'detached' });
        humanTurns++;
      }
      await pause(pages[0], 150);
    }
    assert.ok(humanTurns >= 8, `手番が回らない (${humanTurns})`);
    const log = await pages[0].locator('.log').innerText();
    assert.match(log, /CPU/, 'CPU が手番を進めていない');
  },

  async wordwolf() {
    const { pages } = await openGame('ワード人狼', ['あ', 'い', 'う', 'え']);
    const words = await Promise.all(pages.map(p => p.locator('.big-word').innerText()));
    assert.equal(new Set(words).size, 2, 'お題は2種類');
    await shot(pages[0], 'wordwolf-1-talk');
    for (const p of pages.slice(0, 3)) await p.getByRole('button', { name: '🙋 投票に進みたい' }).click();
    for (const p of pages) await p.waitForSelector('text=人狼だと思う人に投票');
    // 全員が少数派のお題を持つ人に投票する
    const minority = words.find(w => words.filter(x => x === w).length === 1);
    const wolfIndex = words.indexOf(minority);
    const wolfName = ['あ', 'い', 'う', 'え'][wolfIndex];
    for (const [i, p] of pages.entries()) {
      const target = i === wolfIndex ? ['あ', 'い', 'う', 'え'][(i + 1) % 4] : wolfName;
      await p.locator('.game-actions').getByRole('button', { name: target, exact: true }).click();
    }
    const wolf = pages[wolfIndex];
    await wolf.waitForSelector('input[placeholder="多数派のお題は？"]');
    await shot(wolf, 'wordwolf-2-guess');
    await wolf.fill('input[placeholder="多数派のお題は？"]', words.find(w => w !== minority));
    await wolf.getByRole('button', { name: '答える' }).click();
    await pages[0].waitForSelector('text=人狼の勝利');
    await shot(pages[0], 'wordwolf-3-result');
    await pages[1].getByRole('button', { name: '次のお題へ' }).click();
    await pages[2].waitForSelector('text=第2回戦');
  },

  async jinro() {
    const names = ['A', 'B', 'C', 'D', 'E'];
    const { pages } = await openGame('人狼', names);
    await shot(pages[0], 'jinro-1-night');
    // 夜はチャット不可
    await pages[1].fill('#chat-input', 'こんばんは');
    await pages[1].press('#chat-input', 'Enter');
    await pages[1].waitForSelector('.toast:text("今はチャットできません")');
    let rounds = 0;
    while (rounds++ < 20) {
      const phase = await pages[0].locator('.table strong').first().innerText();
      if (phase.includes('決着')) break;
      for (const p of pages) {
        if (await has(p, 'button:text("😴 眠る")')) await p.getByRole('button', { name: '😴 眠る' }).click();
        else if (await has(p, 'button:text("決定")')) {
          await p.locator('.game-actions').first().locator('button').first().click();
          await p.getByRole('button', { name: '決定' }).click();
        } else if (await has(p, 'button:text("🙋 投票に進みたい")')) await p.getByRole('button', { name: '🙋 投票に進みたい' }).click();
        else if (await has(p, 'text=処刑する人を投票で')) {
          const buttons = p.locator('.game-actions').first().locator('button');
          if (await buttons.count()) await buttons.first().click();
        }
        await pause(p, 60);
      }
      if (rounds === 2) await shot(pages[0], 'jinro-2-day');
    }
    await pages[0].waitForSelector('text=もう一度（役職を配り直す）', { timeout: 10000 });
    await shot(pages[0], 'jinro-3-over');
    await pages[0].getByRole('button', { name: 'もう一度（役職を配り直す）' }).click();
    await pages[3].waitForSelector('text=1日目の夜');
  },

  async hoshi() {
    const { pages } = await openGame('ほしならべ', ['ほし', 'つき', 'そら']);
    for (let level = 1; level <= 2; level++) {
      for (const p of pages) await p.getByRole('button', { name: /集中（準備OK）/ }).click();
      await pages[0].waitForSelector('button.star-play');
      // いちばん小さい星を持つ人から順に出す
      for (let k = 0; k < 3 * level; k++) {
        const values = await Promise.all(pages.map(async p => {
          const t = await p.locator('button.star-play').innerText();
          const m = t.match(/(\d+)/);
          return m ? Number(m[1]) : Infinity;
        }));
        const min = Math.min(...values);
        await pages[values.indexOf(min)].locator('button.star-play').click();
        await pause(pages[0], 150);
      }
      await pages[0].waitForSelector(`text=レベル ${level + 1} / `);
    }
    await shot(pages[1], 'hoshi-1-level3');
    // わざと大きい星から出して失敗させる
    for (const p of pages) await p.getByRole('button', { name: /集中（準備OK）/ }).click();
    await pages[0].waitForSelector('button.star-play');
    const values = await Promise.all(pages.map(async p => Number((await p.locator('button.star-play').innerText()).match(/(\d+)/)[1])));
    await pages[values.indexOf(Math.max(...values))].locator('button.star-play').click();
    await pages[2].waitForSelector('text=より小さい星がありました');
    await shot(pages[2], 'hoshi-2-miss');
  },

  async sugoroku() {
    const { pages } = await openGame('わいわいすごろく', ['いぬ', 'ねこ', 'とり']);
    for (let i = 0; i < 24; i++) {
      for (const p of pages) {
        if (await has(p, 'button:text("このまま進む")')) await p.getByRole('button', { name: 'このまま進む' }).click();
        else if (await has(p, 'button:text("🎲 サイコロを振る")')) await p.getByRole('button', { name: '🎲 サイコロを振る' }).click();
        else continue;
        await pause(p, 80);
        break;
      }
      if (await has(pages[0], 'text=さんの優勝')) break;
    }
    await shot(pages[0], 'sugoroku-1-board');
    const positions = await pages[0].locator('.seat .small').allInnerTexts();
    assert.ok(positions.some(t => !t.startsWith('0マス目')), '誰も進んでいない');
  },

  async glico() {
    // 人2人で、ゴールを50マスにして最後まで（演出つき）
    const { pages } = await openGame('疾走グリコ', ['あお', 'あか'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="50"])').selectOption('50');
    });
    const hands = ['グー', 'チョキ', 'パー'];
    let shotDone = false;
    for (let i = 0; i < 80 && !(await has(pages[0], 'text=の勝ち！')); i++) {
      for (const [k, p] of pages.entries()) {
        await p.waitForSelector('.gl-hand-btn:not([disabled])', { timeout: 15000 }).catch(() => {});
        if (await has(p, 'text=の勝ち！')) break;
        await p.locator('.gl-hand-btn', { hasText: hands[(i + k * (i % 2 ? 1 : 2)) % 3] }).click();
      }
      if (!shotDone) {
        await pages[0].waitForSelector('.gl-die', { timeout: 5000 }).catch(() => {});
        await shot(pages[0], 'glico-1-roll');
        shotDone = true;
      }
    }
    await pages[0].waitForSelector('text=の勝ち！', { timeout: 20000 });
    await shot(pages[0], 'glico-2-goal');
    await pages[0].getByRole('button', { name: '❓ ヘルプ' }).click();
    await shot(pages[0], 'glico-3-help');
    await pages[0].getByRole('button', { name: '閉じる' }).click();
    const left = await pages[1].locator('.gl-left').allInnerTexts();
    assert.ok(left.some(t => t.includes('ゴール')), 'ゴールした人がいない');
  },

  async glicoCpu() {
    // 人1人＋強いCPU（ロビーで強さを選ぶ）で、50マスを最後まで
    const { pages } = await openGame('疾走グリコ', ['ひと'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="50"])').selectOption('50');
      await host.locator('select:has(option[value="strong"])').selectOption('strong');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
      await shot(host, 'glico-0-lobby');
    });
    const [p] = pages;
    const hands = ['グー', 'チョキ', 'パー'];
    for (let i = 0; i < 80 && !(await has(p, 'text=の勝ち！')); i++) {
      await p.waitForSelector('.gl-hand-btn:not([disabled])', { timeout: 15000 }).catch(() => {});
      if (await has(p, 'text=の勝ち！')) break;
      await p.locator('.gl-hand-btn', { hasText: hands[i % 3] }).click();
      await pause(p, 200);
    }
    await p.waitForSelector('text=の勝ち！', { timeout: 20000 });
  },

  async shima() {
    const { pages } = await openGame('島ひらき', ['うみ', 'やま']);
    // 準備: 自分の番の人が、光っている角・辺をタップ
    for (let k = 0; k < 8; k++) {
      let done = false;
      for (const p of pages) {
        if (await has(p, 'text=🟡 準備')) {
          await p.locator('.sh-board .sh-hit').first().dispatchEvent('click');
          await pause(p, 150);
          done = true;
          break;
        }
      }
      if (!done) await pause(pages[0], 200);
    }
    await pages[0].waitForSelector('text=ラウンド目');
    await shot(pages[0], 'shima-1-start');
    // 何手番か: 建てられれば道を建て、市場で買えれば買い、手番を終える
    for (let t = 0; t < 8; t++) {
      for (const p of pages) {
        if (!(await has(p, 'text=🟡 あなたの手番'))) continue;
        const road = p.locator('button.sh-build', { hasText: '道' });
        if (await road.isEnabled()) {
          await road.click();
          await p.waitForSelector('.sh-board .sh-hit', { state: 'attached' });
          await p.locator('.sh-board .sh-hit').first().dispatchEvent('click');
          await pause(p, 150);
        }
        if (t === 3) await shot(p, 'shima-2-turn');
        await p.getByRole('button', { name: '手番を終える' }).click();
        await pause(p, 150);
        break;
      }
    }
    const log = await pages[0].locator('.log').innerText();
    assert.ok(log.includes('の季節') || log.includes('台風'), '季節札がめくられていない');
  },

  async oekaki() {
    const names = ['え', 'が', 'く'];
    const { pages } = await openGame('お絵描き伝言', names);
    // お題
    for (const [i, p] of pages.entries()) {
      await p.fill('input[placeholder="例: 空を飛ぶ犬"]', ['りんごを食べる猫', '走る山', '笑う雲'][i]);
      await p.getByRole('button', { name: '提出' }).click();
    }
    // 絵（ゆっくり描いて、描いている途中に他の人の提出が来ても消えないことを確認）
    for (const [i, p] of pages.entries()) {
      await p.waitForSelector('canvas.ok-canvas');
      const box = await p.locator('canvas.ok-canvas').boundingBox();
      await p.mouse.move(box.x + 30, box.y + 30);
      await p.mouse.down();
      for (let k = 1; k <= 10; k++) await p.mouse.move(box.x + 30 + k * 15, box.y + 30 + k * (i + 3) * 2);
      await p.mouse.up();
      if (i === 0) await shot(p, 'oekaki-1-draw');
    }
    for (const p of pages) await p.getByRole('button', { name: '🎨 この絵で提出' }).click();
    // 当てる
    for (const p of pages) {
      await p.waitForSelector('input[placeholder="これは何の絵？"]');
      await p.fill('input[placeholder="これは何の絵？"]', 'たぶんへび');
    }
    await shot(pages[1], 'oekaki-2-guess');
    for (const p of pages) await p.getByRole('button', { name: '提出' }).click();
    await pages[0].waitForSelector('text=ノートを見返そう');
    await pages[0].getByRole('button', { name: /次のノートを開く/ }).click();
    await pages[0].getByRole('button', { name: /次のノートを開く/ }).click();
    await pages[2].waitForSelector('text=もう一度遊ぶ');
    assert.equal(await pages[2].locator('.ok-chain').count(), 3);
    await shot(pages[2], 'oekaki-3-reveal');
  },
  async akinai() {
    const { pages } = await openGame('あきない通り', ['あき', 'なつ', 'ふゆ']);
    await shot(pages[0], 'akinai-1-start');
    let bought = 0;
    let picked = 0;
    for (let t = 0; t < 24; t++) {
      let acted = false;
      for (const p of pages) {
        if (!(await has(p, 'text=🟡 あなたの手番'))) continue;
        acted = true;
        if (await has(p, 'button:has-text("🎲 サイコロを振る")')) {
          await p.getByRole('button', { name: '🎲 サイコロを振る' }).click();
          if (t === 0) {
            await pause(p, 450);
            await shot(p, 'akinai-0-dice');
          }
          await pause(p, 250);
        }
        if (await has(p, '.ak-fuku.picking')) {
          if (!picked) await shot(p, 'akinai-2-pick');
          await p.locator('.ak-fuku.picking button.ak-fk:not([disabled])').first().click();
          picked++;
          await pause(p, 250);
        }
        const buy = p.locator('.ak-actions button', { hasText: 'で買う' }).first();
        if ((await buy.count()) && (await buy.isEnabled()) && !(await buy.innerText()).includes('株')) {
          await buy.click();
          bought++;
          await pause(p, 200);
        }
        if (t === 6) await shot(p, 'akinai-3-action');
        const debt = await has(p, 'text=足りません');
        if (debt) break;
        const end = p.getByRole('button', { name: /手番を終える|もう一度振る/ });
        if (await end.count()) await end.click();
        await pause(p, 200);
        break;
      }
      if (!acted) await pause(pages[0], 200);
    }
    await shot(pages[1], 'akinai-4-later');
    assert.ok(bought > 0, '店を1軒も買えていない');
    const log = await pages[0].locator('.log').innerText();
    assert.ok(log.includes('が出た'), 'サイコロが振られていない');
  },

  async akinai8() {
    const { pages } = await openGame('あきない通り', ['あき', 'なつ', 'ふゆ'], VIEWPORT, async host => {
      await host.locator('select').filter({ has: host.locator('option[value="eight"]') }).selectOption('eight');
      await pause(host, 300);
    });
    await pages[0].waitForSelector('.ak-board.eight');
    let routed = 0;
    await shot(pages[0], 'akinai8-1-start');
    let bought = 0;
    let picked = 0;
    for (let t = 0; t < 24; t++) {
      let acted = false;
      for (const p of pages) {
        if (!(await has(p, 'text=🟡 あなたの手番'))) continue;
        acted = true;
        if (await has(p, 'button:has-text("🎲 サイコロを振る")')) {
          await p.getByRole('button', { name: '🎲 サイコロを振る' }).click();
          if (t === 0) {
            await pause(p, 450);
            await shot(p, 'akinai8-0-dice');
          }
          await pause(p, 250);
        }
        for (let k = 0; k < 3 && (await has(p, '.ak-route-btn')); k++) {
          if (!routed) await shot(p, 'akinai8-route');
          await p.locator('.ak-route-btn').first().click();
          routed++;
          await pause(p, 300);
        }
        if (await has(p, '.ak-fuku.picking')) {
          if (!picked) await shot(p, 'akinai8-2-pick');
          await p.locator('.ak-fuku.picking button.ak-fk:not([disabled])').first().click();
          picked++;
          await pause(p, 250);
        }
        const buy = p.locator('.ak-actions button', { hasText: 'で買う' }).first();
        if ((await buy.count()) && (await buy.isEnabled()) && !(await buy.innerText()).includes('株')) {
          await buy.click();
          bought++;
          await pause(p, 200);
        }
        if (t === 6) await shot(p, 'akinai8-3-action');
        const debt = await has(p, 'text=足りません');
        if (debt) break;
        const end = p.getByRole('button', { name: /手番を終える|もう一度振る/ });
        if (await end.count()) await end.click();
        await pause(p, 200);
        break;
      }
      if (!acted) await pause(pages[0], 200);
    }
    await shot(pages[1], 'akinai8-4-later');
    assert.ok(bought > 0, '店を1軒も買えていない');
    assert.ok(routed > 0, '分かれ道で道を選んでいない');
    const log = await pages[0].locator('.log').innerText();
    assert.ok(log.includes('が出た'), 'サイコロが振られていない');
  },

  async akinaiCross() {
    const { pages } = await openGame('あきない通り', ['あき', 'なつ', 'ふゆ'], VIEWPORT, async host => {
      await host.locator('select').filter({ has: host.locator('option[value="eight"]') }).selectOption('cross');
      await pause(host, 300);
    });
    await pages[0].waitForSelector('.ak-board.cross');
    let routed = 0;
    await shot(pages[0], 'akinaiX-1-start');
    let bought = 0;
    let picked = 0;
    for (let t = 0; t < 24; t++) {
      let acted = false;
      for (const p of pages) {
        if (!(await has(p, 'text=🟡 あなたの手番'))) continue;
        acted = true;
        if (await has(p, 'button:has-text("🎲 サイコロを振る")')) {
          await p.getByRole('button', { name: '🎲 サイコロを振る' }).click();
          if (t === 0) {
            await pause(p, 450);
            await shot(p, 'akinaiX-0-dice');
          }
          await pause(p, 250);
        }
        for (let k = 0; k < 3 && (await has(p, '.ak-route-btn')); k++) {
          if (!routed) await shot(p, 'akinaiX-route');
          await p.locator('.ak-route-btn').first().click();
          routed++;
          await pause(p, 300);
        }
        if (await has(p, '.ak-fuku.picking')) {
          if (!picked) await shot(p, 'akinaiX-2-pick');
          await p.locator('.ak-fuku.picking button.ak-fk:not([disabled])').first().click();
          picked++;
          await pause(p, 250);
        }
        const buy = p.locator('.ak-actions button', { hasText: 'で買う' }).first();
        if ((await buy.count()) && (await buy.isEnabled()) && !(await buy.innerText()).includes('株')) {
          await buy.click();
          bought++;
          await pause(p, 200);
        }
        if (t === 6) await shot(p, 'akinaiX-3-action');
        const debt = await has(p, 'text=足りません');
        if (debt) break;
        const end = p.getByRole('button', { name: /手番を終える|もう一度振る/ });
        if (await end.count()) await end.click();
        await pause(p, 200);
        break;
      }
      if (!acted) await pause(pages[0], 200);
    }
    await shot(pages[1], 'akinaiX-4-later');
    assert.ok(bought > 0, '店を1軒も買えていない');
    assert.ok(routed > 0, '分かれ道で道を選んでいない');
    const log = await pages[0].locator('.log').innerText();
    assert.ok(log.includes('が出た'), 'サイコロが振られていない');
  },
  async pitari() {
    const { pages } = await openGame('ぴたりトリック', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let bids = 0, plays = 0, shotPlay = false, shotRound = false;
    for (let i = 0; i < 600; i++) {
      if (await has(pages[0], 'text=最終結果')) break;
      let acted = false;
      for (const p of pages) {
        const bid = p.locator('button.pt-bid:not([disabled])');
        if (await bid.count()) {
          if (!bids) await shot(p, 'pitari-1-bid');
          await bid.first().click();
          bids++;
          acted = true;
          break;
        }
        const card = p.locator('.hand button.pcard:not([disabled])');
        if (await card.count()) {
          if (!shotPlay && plays >= 4) {
            await shot(p, 'pitari-2-play');
            shotPlay = true;
          }
          await card.first().click();
          plays++;
          acted = true;
          break;
        }
        const next = p.getByRole('button', { name: '次のラウンドへ' });
        if (await next.count()) {
          if (!shotRound) {
            await shot(p, 'pitari-3-round');
            shotRound = true;
          }
          await next.click();
          acted = true;
          break;
        }
      }
      if (acted) await pause(pages[0], 80);
      else await pause(pages[0], 250);
    }
    await pages[1].waitForSelector('text=最終結果');
    await shot(pages[1], 'pitari-4-end');
    assert.ok(bids >= 14 && plays >= 56, `宣言 ${bids}・出した ${plays}`);
    const log = await pages[0].locator('.log').innerText();
    assert.match(log, /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async usodice() {
    const { pages } = await openGame('うそつきダイス', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="3"])').selectOption('3');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let bids = 0, doubts = 0, shotBid = false, shotReveal = false;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'text=もう一度遊ぶ')) break;
      let acted = false;
      for (const p of pages) {
        const doubt = p.getByRole('button', { name: '🤥 ダウト！' });
        const say = p.locator('.ud-panel button.primary');
        if (await say.count() || await doubt.count()) {
          if (!shotBid && (await doubt.count())) {
            await p.locator('.ud-face:not([disabled])').last().click();
            await shot(p, 'usodice-1-bid');
            shotBid = true;
          }
          // 2回に1回はダウト、それ以外は宣言（上げられないときはダウト）
          if ((await doubt.count()) && (bids % 2 === 1 || !(await say.count()))) {
            await doubt.click();
            doubts++;
          } else {
            await say.click();
            bids++;
          }
          acted = true;
          break;
        }
        const next = p.getByRole('button', { name: '次のラウンドへ（振り直す）' });
        if (await next.count()) {
          if (!shotReveal) {
            await shot(p, 'usodice-2-reveal');
            shotReveal = true;
          }
          await next.click();
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('text=もう一度遊ぶ');
    await shot(pages[1], 'usodice-3-end');
    assert.ok(bids > 0 && doubts > 0, `宣言 ${bids}・ダウト ${doubts}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async kakoi() {
    const { pages } = await openGame('かこいとり', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="6"])').selectOption('3');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let lines = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const can = p.locator('.kk-l.can');
        if (await can.count()) {
          if (lines === 6) await shot(p, 'kakoi-1-play');
          await can.first().locator('.kk-hit').dispatchEvent('click');
          lines++;
          acted = true;
          await pause(p, 80);
          break;
        }
      }
      if (!acted) await pause(pages[0], 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'kakoi-2-end');
    const boxes = await pages[0].locator('.kk-box').count();
    assert.equal(boxes, 9, '箱が全部取られていない');
    assert.ok(lines > 3, `引いた線 ${lines}`);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async mekiki() {
    const { pages } = await openGame('目利き市', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="16"])').selectOption('8');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let bids = 0, shotBid = false, shotReveal = false;
    for (let i = 0; i < 200; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const bid = p.locator('button:has-text("で入れ札する")');
        if (await bid.count()) {
          // あきは +5 を1回、はるは +1 を2回
          if (k === 0) await p.getByRole('button', { name: '＋5' }).click();
          else for (let j = 0; j < 2; j++) await p.getByRole('button', { name: '＋1' }).click();
          if (!shotBid) {
            await shot(p, 'mekiki-1-bid');
            shotBid = true;
          }
          await bid.click();
          bids++;
          acted = true;
          break;
        }
        const next = p.getByRole('button', { name: '次の競りへ' });
        if (await next.count()) {
          if (!shotReveal) {
            await shot(p, 'mekiki-2-reveal');
            shotReveal = true;
          }
          await next.click();
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'mekiki-3-end');
    assert.ok(bids >= 16, `入れ札 ${bids}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1回 / 全8回');
  },
  async kazusaguri() {
    const { pages } = await openGame('かずさぐり', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="strong"])').selectOption('strong');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [a, b] = pages;
    // あきは数字を押して決める。はるはおまかせ
    for (const d of ['3', '0', '7']) await a.locator('.ks-key', { hasText: new RegExp(`^${d}$`) }).click();
    await shot(a, 'kazusaguri-1-secret');
    await a.getByRole('button', { name: 'この数に決める' }).click();
    await b.getByRole('button', { name: '🎲 おまかせ' }).click();
    for (const p of pages) await p.waitForSelector('button:has-text("回の予想を出す")');
    let guesses = 0;
    for (let i = 0; i < 200; i++) {
      if (await has(a, 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const submit = p.locator('button:has-text("回の予想を出す")');
        if (await submit.count()) {
          if (guesses === 4) await p.locator('.ks-m', { hasText: /^5$/ }).click();
          // 使える数字キーを順に押す（毎回ちがう組み合わせになるようずらす）
          const keys = p.locator('.ks-key:not([disabled])');
          for (let k = 0; k < 3; k++) await keys.nth((guesses + k * 2) % (await keys.count() - 1)).click();
          if (guesses === 5) await shot(p, 'kazusaguri-2-guess');
          await submit.click();
          guesses++;
          acted = true;
        }
      }
      await pause(a, acted ? 100 : 250);
    }
    await b.waitForSelector('button:has-text("もう一局")');
    await shot(b, 'kazusaguri-3-end');
    assert.ok(guesses >= 2, `予想 ${guesses}`);
    assert.match(await a.locator('.log').innerText(), /当てました/);
    await a.getByRole('button', { name: 'もう一局' }).click();
    await b.waitForSelector('button:has-text("この数に決める")');
  },
  async yokubari() {
    const { pages } = await openGame('よくばりダイス', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="150"])').selectOption('50');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let rolls = 0, holds = 0, shotRoll = false;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const roll = p.getByRole('button', { name: '🎲 振る' });
        if (!(await roll.count())) continue;
        const hold = p.locator('button:has-text("💰 ためる")');
        // 2回振ったらためる
        const rolled = Number((await p.locator('.yk-potnum').innerText()).replace(/\D/g, '')) > 0;
        if (rolled && (await p.locator('.yk-info').innerText()).includes('2回振った')) {
          if (!shotRoll) {
            await shot(p, 'yokubari-1-play');
            shotRoll = true;
          }
          await hold.click();
          holds++;
        } else {
          await roll.click();
          rolls++;
        }
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 120 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'yokubari-2-end');
    assert.ok(rolls > 4, `振った ${rolls}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async shinkei() {
    const { pages } = await openGame('神経衰弱', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="52"])').selectOption('20');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let flips = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const down = p.locator('button.sk-card.can');
        if (await down.count()) {
          if (flips === 7) await shot(p, 'shinkei-1-play');
          await down.nth(flips % (await down.count())).click();
          flips++;
          acted = true;
          await pause(p, 80);
          break;
        }
      }
      if (!acted) await pause(pages[0], 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'shinkei-2-end');
    assert.ok(flips > 4, `めくった ${flips}`);
    assert.equal(await pages[0].locator('.sk-card.taken').count(), 20);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async shichinarabe() {
    const { pages } = await openGame('七並べ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let plays = 0, passes = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const pass = p.locator('.game-actions button:has-text("パス")');
        if (!(await pass.count())) continue;
        const card = p.locator('.hand button.pcard:not([disabled])');
        if (await card.count()) {
          if (plays === 4) await shot(p, 'shichinarabe-1-play');
          await card.first().click();
          plays++;
        } else {
          await pass.click();
          passes++;
        }
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'shichinarabe-2-end');
    assert.ok(plays > 5, `出した ${plays}`);
    assert.match(await pages[0].locator('.log').innerText(), /1位/);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async soroete() {
    const { pages } = await openGame('みんなでそろえて', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="12"])').selectOption('5');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [a, b] = pages;
    for (let round = 1; round <= 5; round++) {
      for (const p of pages) await p.waitForSelector('.sr-input');
      // 入力中に画面が更新されても文字が消えないこと（はるが先に答えると、あきの画面が更新される）
      await a.fill('.sr-input', 'りんご');
      await b.fill('.sr-input', round === 1 ? '林檎' : 'リンゴ');
      await b.getByRole('button', { name: '答える' }).click();
      await a.waitForSelector('text=✅');
      assert.equal(await a.inputValue('.sr-input'), 'りんご', '入力中の文字が消えた');
      if (round === 1) await shot(a, 'soroete-1-answer');
      await a.press('.sr-input', 'Enter');
      for (const p of pages) await p.waitForSelector('.sr-groups');
      if (round === 1) {
        // 「林檎」と「りんご」をまとめる
        await a.locator('.sr-group', { hasText: 'りんご' }).click();
        await a.locator('.sr-group', { hasText: '林檎' }).click();
        await b.waitForSelector('.sr-group:has-text("あき・はる")');
        await shot(b, 'soroete-2-reveal');
      }
      await a.getByRole('button', { name: round === 5 ? '結果を見る' : '次のお題へ' }).click();
    }
    await b.waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(b, 'soroete-3-end');
    const score = await a.locator('.seat.me').innerText();
    assert.match(score, /(\d+)点/);
    assert.ok(Number(score.match(/(\d+)点/)[1]) >= 10, `あきの点 ${score}`);
    await a.getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await b.waitForSelector('text=第1問 / 全5問');
  },
  async babanuki() {
    const { pages } = await openGame('ババ抜き', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let draws = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const backs = p.locator('button.bb-back');
        if (await backs.count()) {
          if (draws === 2) await p.getByRole('button', { name: '🔀 混ぜる' }).click();
          if (draws === 3) await shot(p, 'babanuki-1-play');
          await backs.nth(draws % (await backs.count())).click();
          draws++;
          acted = true;
          await pause(p, 100);
          break;
        }
      }
      if (!acted) await pause(pages[0], 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'babanuki-2-end');
    assert.ok(draws > 3, `引いた ${draws}`);
    assert.match(await pages[0].locator('.log').innerText(), /ババ！/);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async yacht() {
    const { pages } = await openGame('ヨット', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let turns = 0;
    for (let i = 0; i < 600; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const roll = p.locator('button:has-text("振る"), button:has-text("振り直す")').first();
        if (!(await roll.count())) continue;
        const picks = p.locator('button.yt-pick');
        if (!(await picks.count())) {
          await roll.click(); // 1回目
        } else if ((await roll.innerText()).includes('あと2回')) {
          // 1つキープして振り直す
          await p.locator('button.yt-die').first().click();
          await p.waitForSelector('.yt-die.held');
          if (turns === 2) await shot(p, 'yacht-1-play');
          await roll.click();
        } else {
          // いちばん点の高い役を選ぶ
          const vals = await picks.evaluateAll(els => els.map(e => Number(e.textContent)));
          await picks.nth(vals.indexOf(Math.max(...vals))).click();
          turns++;
        }
        acted = true;
        await pause(p, 120);
        break;
      }
      if (!acted) await pause(pages[0], 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")', { timeout: 60000 });
    await shot(pages[1], 'yacht-2-end');
    assert.ok(turns >= 24, `役を埋めた回数 ${turns}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async pageone() {
    const { pages } = await openGame('ページワン', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let plays = 0, draws = 0, eights = 0;
    for (let i = 0; i < 500; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        if (await has(p, 'text=8を出します')) {
          if (!eights) await shot(p, 'pageone-2-eight');
          await p.locator('.game-actions button:has-text("♠")').click();
          eights++;
          acted = true;
          break;
        }
        const say = p.getByRole('button', { name: '☝️ ページワン！と言う' });
        if (await say.count()) await say.click();
        const card = p.locator('.hand button.pcard');
        if (await card.count()) {
          if (plays === 3) await shot(p, 'pageone-1-play');
          await card.first().click();
          plays++;
          acted = true;
          break;
        }
        const pass = p.getByRole('button', { name: 'パス' });
        if (await pass.count()) {
          await pass.click();
          acted = true;
          break;
        }
        const draw = p.locator('.game-actions button:has-text("引く")');
        if (await draw.count()) {
          await draw.first().click();
          draws++;
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'pageone-3-end');
    assert.ok(plays > 3, `出した ${plays}`);
    assert.match(await pages[0].locator('.log').innerText(), /上がり/);
    await pages[0].getByRole('button', { name: /もう一局/ }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async bakudan() {
    const { pages } = await openGame('みんなでばくだんさがし', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="easy"])').selectOption('easy');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [a, b] = pages;
    // 最初の1マスを開けたあと、はるが手番外で旗を立てて外せる
    await a.locator('button.bk-cell.closed').first().click();
    await b.waitForSelector('.bk-cell.open');
    await b.locator('button:has-text("旗モードにする")').click();
    const target = b.locator('button.bk-cell.closed').last();
    await target.click();
    await a.waitForSelector('button.bk-cell.flag');
    await shot(a, 'bakudan-0-flag');
    await b.locator('button.bk-cell.flag').first().click();
    await a.waitForSelector('button.bk-cell.flag', { state: 'detached' });
    await b.locator('button:has-text("旗モード中")').click();
    let opens = 1;
    for (let i = 0; i < 300; i++) {
      if (await has(a, 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        if (!(await has(p, 'text=あなたの番です'))) continue;
        const cells = p.locator('button.bk-cell.closed:not(.flag)');
        const n = await cells.count();
        if (!n) break;
        await cells.nth((opens * 7) % n).click();
        opens++;
        if (opens === 3) await shot(p, 'bakudan-1-play');
        acted = true;
        await pause(p, 120);
        break;
      }
      if (!acted) await pause(a, 250);
    }
    await b.waitForSelector('button:has-text("もう一局")');
    await shot(b, 'bakudan-2-end');
    assert.ok(opens > 0, `開けた ${opens}`);
    assert.match(await a.locator('.log').innerText(), /チームの(勝ち|負け)/);
    await a.getByRole('button', { name: /もう一局/ }).click();
    await b.waitForSelector('text=第2局');
  },
  async blackjack() {
    const { pages } = await openGame('ブラックジャック', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="12"])').selectOption('5');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let bets = 0, moves = 0, shotPlay = false, shotResult = false;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const bet = p.locator('button:has-text("枚賭ける")');
        if (await bet.count()) {
          if (k === 1) await p.getByRole('button', { name: '25', exact: true }).click();
          await bet.click();
          bets++;
          acted = true;
          break;
        }
        const hit = p.locator('button:has-text("ヒット")');
        if (await hit.count()) {
          if (!shotPlay) {
            await shot(p, 'blackjack-1-play');
            shotPlay = true;
          }
          const total = Number((await p.locator('.seat.me').innerText()).match(/合計 (\d+)/)?.[1] ?? 0);
          await (total < 15 ? hit : p.locator('button:has-text("スタンド")')).click();
          moves++;
          acted = true;
          break;
        }
        const next = p.getByRole('button', { name: '次の回へ' });
        if (await next.count()) {
          if (!shotResult) {
            await shot(p, 'blackjack-2-result');
            shotResult = true;
          }
          await next.click();
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 120 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'blackjack-3-end');
    assert.ok(bets >= 8, `賭けた ${bets}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1回 / 全5回');
  },
  async kazutouch() {
    const { pages } = await openGame('かずタッチ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="5"])').first().selectOption('3');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    for (let round = 1; round <= 3; round++) {
      for (const p of pages) await p.getByRole('button', { name: '👍 準備OK' }).click();
      for (const p of pages) await p.waitForSelector('.kt-grid');
      // 2人で交互に次の数字をタッチする（はるは1回おてつきする）
      let missed = false;
      for (let i = 0; i < 80; i++) {
        let moved = false;
        for (const [k, p] of pages.entries()) {
          const next = p.locator('.kt-next strong');
          if (!(await next.count())) continue;
          const n = await next.innerText();
          if (k === 1 && !missed) {
            const wrong = p.locator('.kt-cell:not(.done)').filter({ hasNotText: new RegExp(`^${n}$`) }).first();
            await wrong.dispatchEvent('pointerdown');
            missed = true;
          }
          await p.locator('.kt-cell', { hasText: new RegExp(`^${n}$`) }).dispatchEvent('pointerdown');
          await p.waitForFunction(old => document.querySelector('.kt-next strong')?.textContent !== old, n).catch(() => {});
          if (round === 1 && i === 6 && k === 0) await shot(p, 'kazutouch-1-race');
          moved = true;
        }
        if (!moved) break;
      }
      await pages[0].waitForSelector(round === 3 ? 'button:has-text("もう一度遊ぶ")' : 'button:has-text("次の回へ")', { timeout: 60000 });
      if (round === 1) await shot(pages[1], 'kazutouch-2-result');
      if (round < 3) await pages[0].getByRole('button', { name: '次の回へ' }).click();
    }
    await shot(pages[1], 'kazutouch-3-end');
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    assert.match(await pages[1].locator('.log').innerText(), /おてつき/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1回 / 全3回');
  },
  async quiz() {
    const { pages } = await openGame('4択クイズ大会', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="15"])').selectOption('5');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    for (let q = 1; q <= 5; q++) {
      for (const [k, p] of pages.entries()) {
        await p.waitForSelector('.qz-choice:not([disabled])');
        if (q === 1 && k === 0) await shot(p, 'quiz-1-question');
        await p.locator('.qz-choice').nth((q + k) % 4).click();
      }
      await pages[1].waitForSelector('.qz-choice.right');
      if (q === 1) await shot(pages[1], 'quiz-2-reveal');
      if (q < 5) await pages[0].getByRole('button', { name: '次の問題へ' }).click();
    }
    await pages[1].waitForSelector('button:has-text("もう一度")');
    await shot(pages[1], 'quiz-3-end');
    assert.match(await pages[0].locator('.log').innerText(), /優勝/);
    await pages[0].getByRole('button', { name: /もう一度/ }).click();
    await pages[1].waitForSelector('text=第1問 / 全5問');
  },
  async domino() {
    const { pages } = await openGame('ドミノ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="5"])').selectOption('1');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let plays = 0, draws = 0, sides = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        if (await has(p, 'button:has-text("左はし")')) {
          if (!sides) await shot(p, 'domino-2-side');
          await p.locator('button:has-text("左はし")').click();
          sides++;
          acted = true;
          break;
        }
        const t = p.locator('.dm-hand button.dm-tile');
        if (await t.count()) {
          if (plays === 2) await shot(p, 'domino-1-play');
          await t.first().click();
          plays++;
          acted = true;
          break;
        }
        const draw = p.locator('button:has-text("山から1枚引く")');
        if (await draw.count()) { await draw.click(); draws++; acted = true; break; }
        const pass = p.getByRole('button', { name: 'パス' });
        if (await pass.count()) { await pass.click(); acted = true; break; }
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'domino-3-end');
    assert.ok(plays > 2, `置いた ${plays}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async sevenbridge() {
    const { pages } = await openGame('セブンブリッジ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="5"])').selectOption('1');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const card = id => ({ id, s: id[0], r: Number(id.slice(1)) });
    const ids = loc => loc.evaluateAll(els => els.map(e => e.dataset.card));
    let melds = 0, layoffs = 0, discards = 0, took = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        const stock = p.locator('button:has-text("山札から引く")');
        if (await stock.count()) {
          const takeBtn = p.locator('.sb-draw button:has-text("を取る")');
          if (!took && (await takeBtn.count())) { await takeBtn.click(); took++; } else await stock.click();
          acted = true;
          break;
        }
        const discardBtn = p.locator('button:has-text("捨てて終わる"), button:has-text("1枚選んで捨てる")');
        if (!(await discardBtn.count())) continue;
        const hand = (await ids(p.locator('.hand .pcard'))).map(card);
        const meld = SB.findMeld(hand);
        if (meld) {
          for (const c of meld) await p.locator(`.hand .pcard[data-card="${c.id}"]`).click();
          if (melds === 0) await shot(p, 'sevenbridge-1-meld');
          await p.locator('button:has-text("組を出す（")').click();
          melds++;
          acted = true;
          break;
        }
        const table = [];
        for (const m of await p.locator('.sb-meld').all()) table.push((await ids(m.locator('.pcard'))).map(card));
        const lay = hand.find(c => table.some(m => SB.meldOf([...m, c])));
        if (lay) {
          await p.locator(`.hand .pcard[data-card="${lay.id}"]`).click();
          if (layoffs === 0) await shot(p, 'sevenbridge-2-layoff');
          await p.locator('.sb-add').first().click();
          layoffs++;
          acted = true;
          break;
        }
        const taken = await ids(p.locator('.hand .pcard.sb-taken'));
        const pick = hand.filter(c => !taken.includes(c.id) || hand.length === 1).sort((a, b) => SB.cardPoints(b) - SB.cardPoints(a))[0];
        await p.locator(`.hand .pcard[data-card="${pick.id}"]`).click();
        await p.locator('button:has-text("捨てて終わる")').click();
        discards++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'sevenbridge-3-end');
    assert.ok(discards > 2, `捨てた ${discards}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち|引き分け/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
    console.log(`  sevenbridge: 組 ${melds}・つけ札 ${layoffs}・捨て ${discards}`);
  },
  async bingo() {
    const { pages } = await openGame('ならべてビンゴ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    // あきは2マスを入れ替える。はるは「ばらばらにする」
    const first = await pages[0].locator('.bg-cell').nth(0).innerText();
    await pages[0].locator('.bg-cell').nth(0).click();
    await pages[0].locator('.bg-cell').nth(24).click();
    await pages[0].waitForFunction(n => document.querySelectorAll('.bg-cell')[24]?.textContent === n, first);
    await shot(pages[0], 'bingo-1-arrange');
    await pages[1].getByRole('button', { name: '🔀 ばらばらにする' }).click();
    for (const p of pages) await p.getByRole('button', { name: '✅ 準備OK' }).click();
    await pages[1].waitForSelector('text=呼ばれた数');
    let calls = 0;
    for (let i = 0; i < 200; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const cell = p.locator('button.bg-cell.can');
        if (await cell.count()) {
          if (calls === 6) await shot(p, 'bingo-2-call');
          await cell.first().click();
          calls++;
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 120 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'bingo-3-end');
    assert.ok(calls > 2, `呼んだ ${calls}`);
    assert.match(await pages[0].locator('.log').innerText(), /ビンゴ！/);
    await pages[0].getByRole('button', { name: 'もう一局' }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async tobikoe() {
    const { pages } = await openGame('とびこえチェッカー', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    // 盤の data-cell / data-owner から状態を組み立て、人の手も CPU と同じ考え方で最後まで指す
    const readBoard = p => p.locator('svg.tb-board g.tb-cell').evaluateAll(els =>
      Object.fromEntries(els.filter(e => e.dataset.owner).map(e => [e.dataset.cell, e.dataset.owner])));
    const corner = {};
    let moves = 0;
    for (let i = 0; i < 1500; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        if (!(await has(p, 'svg.tb-board g.tb-cell.can'))) continue;
        const board = await readBoard(p);
        for (const [k, o] of Object.entries(board)) if (!(o in corner)) {
          const c = TB.CORNERS.findIndex(cs => cs.includes(k));
          if (c >= 0 && moves === 0) corner[o] = c;
        }
        const me = await p.locator('g.tb-cell.can').first().getAttribute('data-owner');
        const players = Object.keys(corner);
        const a = TB.bot({ phase: 'play', turn: me, board, players, corner }, me);
        await p.locator(`g.tb-cell[data-cell="${a.from}"]`).click();
        if (moves === 1) await shot(p, 'tobikoe-1-select');
        await p.locator(`g.tb-cell[data-cell="${a.to}"]`).click();
        moves++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 60 : 150);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'tobikoe-2-end');
    assert.ok(moves > 20, `動かした ${moves}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち|運びきりました/);
    await pages[0].getByRole('button', { name: 'もう一局' }).click();
    await pages[1].waitForSelector('text=第2局');
    console.log(`  tobikoe: 人の手 ${moves}`);
  },
  async holdem() {
    const { pages } = await openGame('ホールデム・ポーカー', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="30"])').selectOption('10');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let acts = 0, raises = 0, showdowns = 0;
    for (let i = 0; i < 600; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        const next = p.locator('button:has-text("次のハンドへ")');
        if (await next.count()) {
          if (showdowns === 0 && (await has(p, 'h3:has-text("ショーダウン")'))) { await shot(p, 'holdem-2-showdown'); showdowns++; }
          await next.click(); acted = true; break;
        }
        const call = p.locator('.hd-actions button.primary');
        if (!(await call.count())) continue;
        if (acts === 2) await shot(p, 'holdem-1-bet');
        // ときどき最小レイズ、ふだんはチェック／コール
        const raise = p.locator('.hd-actions button:has-text("レイズ"), .hd-actions button:has-text("ベット")');
        if (raises < 3 && acts % 4 === 1 && (await raise.count())) { await raise.first().click(); raises++; } else await call.click();
        acts++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 120 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'holdem-3-end');
    assert.ok(acts > 5, `賭けた ${acts}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ハンド');
    console.log(`  holdem: 操作 ${acts}・レイズ ${raises}・ショーダウン画面 ${showdowns}`);
  },
  async ngword() {
    const { pages } = await openGame('NGワードゲーム', ['あき', 'はる', 'なつ'], VIEWPORT);
    const [aki, haru, natsu] = pages;
    // あきの画面で、ほかの2人の NGワードを読む（自分のものは ？？？）
    await aki.waitForSelector('.ng-word');
    const seatWord = async (page, name) => (await page.locator('.seat', { hasText: name }).locator('.ng-word').innerText()).replace('NG: ', '');
    assert.equal(await seatWord(aki, 'あき'), '？？？');
    const haruWord = await seatWord(aki, 'はる');
    const natsuWord = await seatWord(aki, 'なつ');
    // 書きかけの文字が描き直しで消えない
    await aki.fill('.ng-input', '書きかけ');
    await haru.fill('.ng-input', 'こんにちは、よろしく');
    await haru.press('.ng-input', 'Enter');
    await aki.waitForSelector('.ng-msg:has-text("よろしく")');
    assert.equal(await aki.inputValue('.ng-input'), '書きかけ');
    await aki.fill('.ng-input', '');
    await natsu.getByRole('button', { name: '🔄 お題を変える' }).click();
    await aki.waitForSelector('.ng-msg.sys');
    await shot(aki, 'ngword-1-talk');
    // はるが自分の NGワードを言ってアウト
    await haru.fill('.ng-input', `そういえば${haruWord}の話なんだけど`);
    await haru.locator('.ng-form button').click();
    await haru.waitForSelector('.ng-msg.hit');
    await haru.waitForSelector(`text=あなたはアウト`);
    await shot(haru, 'ngword-2-out');
    // なつもアウト → あきの勝ち
    await natsu.fill('.ng-input', `${natsuWord}って言ったらどうなる？`);
    await natsu.press('.ng-input', 'Enter');
    await aki.waitForSelector('button:has-text("もう一回")');
    await shot(aki, 'ngword-3-end');
    assert.match(await aki.locator('.result-box').last().innerText(), /あき さんの勝ち/);
    await aki.getByRole('button', { name: /もう一回/ }).click();
    await natsu.waitForSelector('text=第2回');
  },
  async nanpure() {
    const { pages } = await openGame('みんなでナンプレ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="easy"])').selectOption('easy');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    // 盤の数字を読み、見えている盤から解いて入れる（ナンプレの解き方そのものは logic の solve を使う）
    const readGrid = p => p.locator('.np-cell').evaluateAll(els => els.map(e => (e.classList.contains('given') || e.classList.contains('placed') ? Number(e.textContent) : 0)));
    // まちがいを1回（ライフが減る）
    let grid = await readGrid(aki);
    const sol = [];
    NP.solve(grid, 1, null, sol);
    let cell = grid.findIndex(v => !v);
    await aki.locator(`.np-cell[data-cell="${cell}"]`).click();
    const wrong = sol[cell] === 9 ? 1 : sol[cell] + 1;
    await aki.keyboard.press(String(wrong));
    await aki.waitForSelector('.np-misstext');
    await shot(aki, 'nanpure-1-miss');
    // メモを書く
    await haru.locator(`.np-cell[data-cell="${cell}"]`).click();
    await haru.getByRole('button', { name: '💡 候補をメモ' }).click();
    await haru.waitForSelector('.np-memo');
    // 2人で交互に正しい数字を入れていく（CPU も入れる）
    let placed = 0;
    for (let i = 0; i < 200; i++) {
      if (await has(aki, 'button:has-text("次の問題へ")')) break;
      const p = pages[i % 2];
      grid = await readGrid(p);
      cell = grid.findIndex(v => !v);
      if (cell < 0) { await pause(p, 200); continue; }
      await p.locator(`.np-cell[data-cell="${cell}"]`).click();
      const btn = p.locator('.np-num').nth(sol[cell] - 1);
      if (await btn.isDisabled()) { await pause(p, 100); continue; }
      await btn.click();
      placed++;
      if (placed === 10) await shot(p, 'nanpure-2-play');
      await pause(p, 60);
    }
    await haru.waitForSelector('button:has-text("次の問題へ")');
    await shot(haru, 'nanpure-3-clear');
    assert.ok(placed > 5, `入れた ${placed}`);
    assert.match(await aki.locator('.result-box').innerText(), /クリア/);
    await aki.getByRole('button', { name: '次の問題へ' }).click();
    await haru.waitForSelector('text=第2問');
  },
  async kabu() {
    const { pages } = await openGame('うわさの株式市場', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="8"])').selectOption('4');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let trades = 0;
    for (let i = 0; i < 200; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        const next = p.locator('button:has-text("次のラウンドへ")');
        if (await next.count()) {
          if (trades <= 2) await shot(p, 'kabu-2-result');
          await next.click(); acted = true; break;
        }
        if (!(await has(p, 'button:has-text("取引を決める"), button:has-text("見送る")'))) continue;
        // 持ち株は全部売り、うわさで上がる会社（なければ鉄道）を買えるだけ買う
        const rows = p.locator('.kb-row');
        for (let k = 0; k < 4; k++) {
          const sell = rows.nth(k).getByRole('button', { name: '全売' });
          if (!(await sell.isDisabled())) await sell.click();
        }
        const up = await p.locator('.kb-mine .kb-card.up').first().textContent().catch(() => null);
        const names = ['おにぎり屋', '鉄道', 'ゲーム会社', '農園'];
        const k = Math.max(0, names.findIndex(n => up?.startsWith(n)));
        const buy = rows.nth(k === -1 ? 1 : k).getByRole('button', { name: '全買' });
        if (!(await buy.isDisabled())) await buy.click();
        if (trades === 0) await shot(p, 'kabu-1-trade');
        await p.locator('button:has-text("取引を決める"), button:has-text("見送る")').first().click();
        trades++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 120 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'kabu-3-end');
    assert.ok(trades >= 8, `取引 ${trades}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async ennichi() {
    const { pages } = await openGame('縁日めぐり', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let picks = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        const next = p.locator('button:has-text("次のラウンドへ")');
        if (await next.count()) {
          if (picks < 30) await shot(p, 'ennichi-2-result');
          await next.click(); acted = true; break;
        }
        const card = p.locator('.en-hand button.en-card');
        if (!(await card.count())) continue;
        if (picks === 4) await shot(p, 'ennichi-1-pick');
        await card.first().click();
        picks++;
        acted = true;
      }
      await pause(pages[0], acted ? 120 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'ennichi-3-end');
    assert.ok(picks >= 40, `選んだ ${picks}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async hearts() {
    const { pages } = await openGame('ハーツ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="50"])').selectOption('50');
      for (let i = 0; i < 2; i++) await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForFunction(() => document.querySelectorAll('#players li').length === 4);
    });
    let plays = 0, passes = 0;
    for (let i = 0; i < 2000; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        const next = p.locator('button:has-text("次のディールへ")');
        if (await next.count()) { await next.click(); acted = true; break; }
        const give = p.locator('button:has-text("へ渡す")');
        if (await give.count()) {
          const cards = p.locator('.hand button.pcard');
          for (let k = 0; k < 3; k++) await cards.nth(k).click();
          if (passes === 0) await shot(p, 'hearts-1-pass');
          await give.click();
          passes++;
          acted = true;
          break;
        }
        const card = p.locator('.hand button.pcard:not(.ht-dim)');
        if (!(await card.count())) continue;
        if (plays === 6) await shot(p, 'hearts-2-play');
        await card.first().click();
        plays++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 60 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'hearts-3-end');
    assert.ok(plays > 20 && passes >= 2, `出した ${plays}・渡した ${passes}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ディール');
  },
  async masume() {
    const { pages } = await openGame('さいころマス目', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let placed = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const p of pages) {
        const cell = p.locator('.ms-grid:not(.mini) button.ms-cell');
        if (!(await cell.count())) continue;
        if (placed === 20) await shot(p, 'masume-1-play');
        await cell.nth(placed % 3 === 0 ? 0 : (await cell.count()) - 1).click();
        placed++;
        acted = true;
      }
      await pause(pages[0], acted ? 80 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一回")');
    await shot(pages[1], 'masume-2-end');
    assert.equal(placed, 50, `書いた ${placed}`);
    assert.match(await pages[0].locator('.result-box').last().innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一回' }).click();
    await pages[1].waitForSelector('text=第2回');
  },
  async nawabari() {
    const { pages } = await openGame('なわばり争奪', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let plans = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const next = p.locator('button:has-text("次のラウンドへ")');
        if (await next.count()) {
          if (plans <= 2) await shot(p, 'nawabari-2-result');
          await next.click(); acted = true; break;
        }
        const done = p.locator('button:has-text("これで決める"), button:has-text("今回は兵を出さない")');
        if (!(await done.count())) continue;
        // あきは2か所に4人ずつ、はるは3か所に2人ずつ
        const plus = p.locator('.nw-land button:has-text("＋")');
        const targets = k === 0 ? [0, 0, 0, 0, 2, 2, 2, 2] : [1, 1, 3, 3, 4, 4];
        for (const t of targets) if (!(await plus.nth(t).isDisabled())) await plus.nth(t).click();
        if (plans === 0) await shot(p, 'nawabari-1-plan');
        await done.first().click();
        plans++;
        acted = true;
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'nawabari-3-end');
    assert.equal(plans, 10, `決めた ${plans}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async ludo() {
    const { pages } = await openGame('ルドー', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="4"])').selectOption('2');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let rolls = 0, moves = 0;
    for (let i = 0; i < 3000; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const p of pages) {
        const roll = p.locator('button:has-text("サイコロを振る")');
        if (await roll.count()) { await roll.click(); rolls++; acted = true; break; }
        // 盤の光っているコマ（ときどき下のボタン）を押す
        const cell = p.locator('.ld-board button.ld-cell.can');
        if (await cell.count()) {
          if (moves === 3) await shot(p, 'ludo-1-move');
          if (moves % 2) await p.locator('.ld-picks button').last().click(); else await cell.last().click();
          moves++;
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 50 : 150);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'ludo-2-end');
    assert.ok(moves > 10, `動かした ${moves}・振った ${rolls}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForFunction(() => !document.querySelector('.result-box'));
  },
  async hebi() {
    const { pages } = await openGame('のびのびヘビ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let moves = 0;
    for (let i = 0; i < 600; i++) {
      if (await has(pages[0], 'button:has-text("もう一戦")')) break;
      let acted = false;
      for (const p of pages) {
        const cell = p.locator('.hb-board button.hb-cell.can');
        if (!(await cell.count())) continue;
        if (moves === 6) await shot(p, 'hebi-1-move');
        // 盤のマス・矢印ボタン・キーボードを順に使う
        if (moves % 3 === 0) await cell.first().click();
        else if (moves % 3 === 1) await p.locator('.hb-pad button:not([disabled])').first().click();
        else await p.keyboard.press({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[await cell.last().getAttribute('data-dir')]);
        moves++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 80 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一戦")');
    await shot(pages[1], 'hebi-2-end');
    assert.ok(moves > 5, `伸ばした ${moves}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち|脱落/);
    await pages[0].getByRole('button', { name: 'もう一戦' }).click();
    await pages[1].waitForSelector('text=第2戦');
  },
  async kifu() {
    const { pages } = await openGame('お祭りの寄付あつめ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let gives = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(pages[0], 'button:has-text("もう一度遊ぶ")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const next = p.locator('button:has-text("次のラウンドへ")');
        if (await next.count()) {
          if (gives <= 2) await shot(p, 'kifu-2-result');
          await next.click(); acted = true; break;
        }
        const plus = p.locator('.kf-amount button:has-text("＋")');
        if (!(await plus.count())) continue;
        // あきは毎回3枚（＋ボタン）、はるは毎回2枚（スライダー）
        if (k === 0) for (let t = 0; t < 3; t++) await plus.click();
        else await p.locator('.kf-range').fill('2');
        if (gives === 0) await shot(p, 'kifu-1-give');
        await p.locator('.kf-give button.primary').click();
        gives++;
        acted = true;
      }
      await pause(pages[0], acted ? 100 : 250);
    }
    await pages[1].waitForSelector('button:has-text("もう一度遊ぶ")');
    await shot(pages[1], 'kifu-3-end');
    assert.equal(gives, 12, `寄付 ${gives}`);
    assert.match(await pages[0].locator('.log').innerText(), /大成功|中止/);
    await pages[0].getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await pages[1].waitForSelector('text=第1ラウンド');
  },
  async karuta() {
    const { pages } = await openGame('いろはかるた', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="12"])').selectOption('12');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    // 読み札の答え（最初の音）は、札の文字と読み札の対応表から引く
    const answerOf = text => KR_CARDS.find(c => c.text === text)?.kana;
    let grabs = 0, misses = 0;
    for (let i = 0; i < 600; i++) {
      if (await has(pages[0], 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const k of grabs % 2 ? [1, 0] : [0, 1]) {
        const p = pages[k];
        const next = p.locator('button:has-text("次の札へ")');
        if (await next.count()) { await next.click(); acted = true; break; }
        if (!(await has(p, 'button.kr-card'))) continue;
        const text = await p.evaluate(() => document.querySelector('.kr-text')?.textContent);
        // 1文字出たら取りにいく（はるは1回だけわざとお手つき）
        if (!text) continue;
        const full = KR_CARDS.find(c => c.text.startsWith(text))?.text ?? '';
        const ans = answerOf(full);
        if (k === 1 && misses === 0) {
          await p.locator(`button.kr-card:not([data-kana="${ans}"])`).first().click();
          misses++;
          await pause(p, 300);
          await shot(p, 'karuta-2-miss');
          acted = true;
          break;
        }
        const btn = p.locator(`button.kr-card[data-kana="${ans}"]`);
        if (await btn.count()) {
          if (grabs === 1) await shot(p, 'karuta-1-read');
          await btn.click();
          grabs++;
          acted = true;
          break;
        }
      }
      await pause(pages[0], acted ? 150 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一回")');
    await shot(pages[1], 'karuta-3-end');
    assert.ok(grabs > 2, `取りにいった ${grabs}`);
    assert.equal(misses, 1, 'お手つきを1回通る');
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    assert.match(await pages[0].locator('.log').innerText() + (await pages[0].locator('.result-box').innerText()), /お手つき1/);
    await pages[0].getByRole('button', { name: 'もう一回' }).click();
    await pages[1].waitForSelector('text=第2回');
  },
  async doubt() {
    const { pages } = await openGame('ダウト', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let plays = 0, doubts = 0;
    for (let i = 0; i < 1500; i++) {
      if (await has(pages[0], 'button:has-text("もう一戦")')) break;
      let acted = false;
      for (const p of pages) {
        // ときどきダウト
        const dbt = p.locator('button.dt-doubt');
        if ((await dbt.count()) && (plays % 5 === 2) && doubts < 6) {
          await dbt.click(); doubts++;
          await pause(p, 200);
          if (doubts === 1) await shot(p, 'doubt-2-reveal');
          acted = true; break;
        }
        const cards = p.locator('.hand button.pcard');
        if (!(await cards.count())) continue;
        // 言う数字の札があればそれを、なければ1枚うそ
        const match = p.locator('.hand button.pcard.dt-match');
        if (await match.count()) await match.first().click(); else await cards.first().click();
        if (plays === 3) await shot(p, 'doubt-1-play');
        await p.locator('.game-actions button.primary').click();
        plays++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 80 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一戦")');
    await shot(pages[1], 'doubt-3-end');
    assert.ok(plays > 5 && doubts >= 1, `出した ${plays}・ダウト ${doubts}`);
    assert.match(await pages[0].locator('.log').innerText(), /勝ち！/);
    await pages[0].getByRole('button', { name: 'もう一戦' }).click();
    await pages[1].waitForSelector('text=第2戦');
  },
  async reversi() {
    const { pages } = await openGame('リバーシ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let moves = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(pages[0], 'button:has-text("もう一局")')) break;
      let acted = false;
      for (const p of pages) {
        const cell = p.locator('.rv-board button.rv-cell.can');
        if (!(await cell.count())) continue;
        if (moves === 4) { await cell.first().hover(); await shot(p, 'reversi-1-play'); }
        await cell.nth(moves % (await cell.count())).click();
        moves++;
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 80 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一局")');
    await shot(pages[1], 'reversi-2-end');
    assert.ok(moves > 10, `置いた ${moves}`);
    assert.match(await pages[0].locator('.log').innerText(), /さんの勝ち/);
    await pages[0].getByRole('button', { name: 'もう一局' }).click();
    await pages[1].waitForSelector('text=第2局');
  },
  async oboete() {
    const { pages } = await openGame('おぼえてリレー', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let pressed = 0, rounds = 0, missed = false, sawLight = false;
    while (rounds < 3) {
      // 「覚えた！」が押せる = 見る時間で、最初の再生が終わったところ
      for (const p of pages) await p.waitForSelector('button:has-text("覚えた！"):not([disabled])');
      const pats = await Promise.all(pages.map(p => p.locator('.ob-dots').getAttribute('data-pattern')));
      assert.equal(pats[0], pats[1], '2人に同じ並び');
      const pattern = pats[0].split(',').map(Number);
      if (!sawLight) {
        // 「もう一度見る」でボタンが光る
        await pages[0].getByRole('button', { name: '🔁 もう一度見る' }).click();
        await pages[0].waitForSelector('.ob-pad.on');
        await shot(pages[0], 'oboete-1-show');
        sawLight = true;
        await pages[0].waitForSelector('button:has-text("覚えた！"):not([disabled])');
      }
      for (const p of pages) await p.getByRole('button', { name: '覚えた！' }).click();
      // 答える時間: 自分の番なら押す（2回目の回で1回だけわざとまちがえる）
      for (let k = 0; k < 200; k++) {
        let acted = false;
        for (const p of pages) {
          const pad = p.locator('button.ob-pad');
          if (!(await pad.count())) continue;
          const pos = await p.locator('.ob-dot.done').count();
          const wrong = !missed && rounds === 1;
          await p.locator(`button.ob-pad[data-color="${wrong ? (pattern[pos] + 1) % 4 : pattern[pos]}"]`).click();
          if (wrong) { missed = true; await pause(p, 300); await shot(p, 'oboete-2-miss'); }
          pressed++;
          acted = true;
          break;
        }
        if (await has(pages[0], 'button:has-text("覚えた")') && await has(pages[1], 'button:has-text("覚えた")')) break;
        await pause(pages[0], acted ? 80 : 150);
      }
      rounds++;
    }
    assert.ok(pressed >= 6, `押した ${pressed}`);
    assert.ok(missed, 'まちがいを1回通る');
    const text = await pages[0].locator('.log').innerText();
    assert.match(text, /クリア/);
    assert.match(text, /まちがえた/);
  },
  async make10() {
    const { pages } = await openGame('10をつくれ！', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="15"])').selectOption('5');
      await host.locator('select:has(option[value="slow"])').selectOption('slow');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    let answered = 0, missed = false;
    for (let i = 0; i < 300; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      const next = aki.locator('button:has-text("次の問題へ"), button:has-text("結果を見る")');
      if (await next.count()) { await next.first().click(); await pause(aki, 150); continue; }
      if (!(await has(aki, '.m10-pad'))) { await pause(aki, 150); continue; }
      const nums = (await aki.locator('.m10-num').allInnerTexts()).map(Number);
      if (!missed) {
        // はるは数字を全部足しただけの式（たいてい10にならない）で、お休みになる
        for (let k = 0; k < 4; k++) {
          await haru.locator(`.m10-num[data-i="${k}"]`).click();
          if (k < 3) await haru.locator('.m10-ops button[data-op="+"]').click();
        }
        const sum = nums.reduce((a, b) => a + b, 0);
        await haru.getByRole('button', { name: 'これで答える' }).click();
        if (sum !== 10) { await haru.waitForSelector('.m10-out'); missed = true; await shot(haru, 'make10-2-miss'); }
      }
      // あきは解き方で式を作り、キーボードで入力する
      const sol = M10.solve(nums).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
      await aki.locator('.m10-expr').click();
      for (const ch of sol) await aki.keyboard.press(ch === '*' ? '*' : ch);
      if (answered === 0) await shot(aki, 'make10-1-solve');
      if (await has(aki, '.m10-pad')) { await aki.keyboard.press('Enter'); answered++; }
      await pause(aki, 200);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'make10-3-end');
    assert.ok(answered >= 3, `答えた ${answered}`);
    assert.match(await aki.locator('.log').innerText(), /さんの勝ち/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第1問');
  },
  async gofish() {
    const { pages } = await openGame('ゴーフィッシュ', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let asks = 0;
    for (let i = 0; i < 800; i++) {
      if (await has(pages[0], 'button:has-text("もう一戦")')) break;
      let acted = false;
      for (const p of pages) {
        const cards = p.locator('.hand button.pcard');
        if (!(await cards.count())) continue;
        await cards.nth(asks % (await cards.count())).click();
        const seats = p.locator('button.gf-seat');
        await seats.nth(asks % (await seats.count())).click();
        if (asks === 2) await shot(p, 'gofish-1-ask');
        await p.locator('.game-actions button.primary').click();
        asks++;
        acted = true;
        if (asks === 3) { await pause(p, 300); await shot(p, 'gofish-2-result'); }
        break;
      }
      await pause(pages[0], acted ? 80 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一戦")');
    await shot(pages[1], 'gofish-3-end');
    assert.ok(asks > 5, `たずねた ${asks}`);
    assert.match(await pages[0].locator('.log').innerText(), /勝ち！/);
    await pages[0].getByRole('button', { name: 'もう一戦' }).click();
    await pages[1].waitForSelector('text=第2戦');
  },
  async uoichi() {
    const { pages } = await openGame('朝の魚市場', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    let bids = 0, passes = 0;
    for (let i = 0; i < 800; i++) {
      if (await has(pages[0], 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const pass = p.locator('button.uo-pass');
        if (!(await pass.count())) continue;
        // あきはよく競る（高くなりすぎたらおりる）、はるは +2 を1回だけつけて、あとはおりる
        const high = Number((await p.locator('.uo-high').innerText()).match(/(\d+)文/)?.[1] ?? 0);
        const raise = p.locator('.game-actions button:not(.uo-pass):not([disabled])');
        if (bids === 1) await shot(p, 'uoichi-1-bid');
        if ((k === 0 ? high < 6 : bids % 4 === 0) && (await raise.count())) { await raise.first().click(); bids++; }
        else { await pass.click(); passes++; }
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 80 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一回")');
    await shot(pages[1], 'uoichi-2-end');
    assert.ok(bids > 3 && passes > 3, `値上げ ${bids}・おりた ${passes}`);
    assert.match(await pages[0].locator('.log').innerText(), /落札/);
    assert.match(await pages[0].locator('.log').innerText(), /勝ち！/);
    await pages[0].getByRole('button', { name: 'もう一回' }).click();
    await pages[1].waitForSelector('text=第2回の市');
  },
  async kaisen() {
    const { pages } = await openGame('海戦ゲーム', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    // 船を並べる: あきは並べ直してからOK、はるはそのままOK
    await pages[0].waitForSelector('button:has-text("これでOK")');
    await pages[0].getByRole('button', { name: '🔀 並べ直す' }).click();
    await pause(pages[0], 150);
    await shot(pages[0], 'kaisen-1-place');
    assert.equal(await pages[0].locator('.ks-mine .ks-cell.ks-ship').count(), 11);
    await pages[0].getByRole('button', { name: 'これでOK' }).click();
    await pages[1].getByRole('button', { name: 'これでOK' }).click();
    await pages[0].waitForSelector('.ks-tabs');
    let fired = 0, shotMid = false;
    for (let i = 0; i < 1500; i++) {
      if (await has(pages[0], 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const p of pages) {
        const cells = p.locator('.ks-target .ks-cell.can');
        const n = await cells.count();
        if (!n) continue;
        // 命中した印のとなりを優先して撃つ（なければ適当に）
        const idx = await p.evaluate(() => {
          const all = [...document.querySelectorAll('.ks-target .ks-cell')];
          const hit = all.map((el, i) => (el.classList.contains('ks-h') ? i : -1)).filter(i => i >= 0);
          for (const i of hit) for (const d of [-1, 1, -7, 7]) {
            const j = i + d;
            if (all[j]?.classList.contains('can') && (Math.abs(d) === 7 || Math.floor(j / 7) === Math.floor(i / 7))) return Number(all[j].dataset.cell);
          }
          const can = all.filter(el => el.classList.contains('can'));
          return Number(can[Math.floor(Math.random() * can.length)].dataset.cell);
        });
        await p.locator(`.ks-target .ks-cell[data-cell="${idx}"]`).click();
        fired++;
        if (!shotMid && fired >= 12) { await pause(p, 150); await shot(p, 'kaisen-2-play'); shotMid = true; }
        acted = true;
        break;
      }
      await pause(pages[0], acted ? 60 : 200);
    }
    await pages[1].waitForSelector('button:has-text("もう一回")');
    await shot(pages[1], 'kaisen-3-end');
    assert.ok(fired > 10, `撃った ${fired}`);
    const logText = await pages[0].locator('.log').innerText();
    assert.match(logText, /撃沈/);
    assert.match(logText, /勝ち！/);
    await pages[0].getByRole('button', { name: 'もう一回' }).click();
    await pages[1].waitForSelector('text=第2戦');
  },
  async itsudoko() {
    const { pages } = await openGame('いつどこで作文', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    for (let round = 1; round <= 3; round++) {
      await aki.waitForSelector('.id-form');
      await haru.waitForSelector('.id-form');
      // あきは手で書く。途中で状態が届いても書きかけが消えないこと
      await aki.fill('.id-form input[name="when"]', `${round}回目の朝`);
      for (const b of await haru.locator('.id-omakase').all()) await b.click();
      if (round === 1) await shot(haru, 'itsudoko-1-write');
      await haru.getByRole('button', { name: 'これで出す' }).click();
      await aki.waitForSelector('.seat:has-text("はる") >> text=書いた');
      assert.equal(await aki.inputValue('.id-form input[name="when"]'), `${round}回目の朝`);
      await aki.fill('.id-form input[name="where"]', '体育館で');
      await aki.fill('.id-form input[name="who"]', 'しろくまが');
      await aki.getByRole('button', { name: 'これで出す' }).click();
      await aki.fill('.id-form input[name="what"]', 'スキップした');
      await aki.getByRole('button', { name: 'これで出す' }).click();
      // 投票
      for (const p of pages) {
        await p.waitForSelector('button.id-sentence');
        await p.locator('button.id-sentence').nth(round % 3).click();
        if (round === 1 && p === aki) await shot(aki, 'itsudoko-2-vote');
        await p.getByRole('button', { name: 'この文に投票' }).click();
      }
      await aki.waitForSelector('text=結果');
      const text = await aki.locator('.id-list').innerText();
      assert.match(text, new RegExp(`${round}回目の朝`));
      assert.match(text, /票/);
      if (round === 1) await shot(haru, 'itsudoko-3-result');
      await aki.getByRole('button', { name: round === 3 ? '最終結果へ' : '次の回へ' }).click();
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'itsudoko-4-end');
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第1回 / 全3回');
  },
  async gomoku() {
    const { pages } = await openGame('五目並べ', ['あき'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki] = pages;
    await aki.waitForSelector('.gm-board');
    let placed = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(aki, 'button:has-text("もう一局")')) break;
      const n = await aki.locator('.gm-pt.can').count();
      if (!n) { await pause(aki, 150); continue; }
      // 中央付近の空いた点に置く（自分の石のとなりを優先）
      const cell = await aki.evaluate(() => {
        const pts = [...document.querySelectorAll('.gm-pt')];
        const size = Math.round(Math.sqrt(pts.length));
        const mine = pts.map((el, i) => (el.querySelector('.gm-stone.white, .gm-stone.black') && el.querySelector('.gm-stone')?.classList.contains(document.querySelector('.gm-pt.can')?.className.includes('ghost-black') ? 'black' : 'white') ? i : -1)).filter(i => i >= 0);
        const free = pts.map((el, i) => (el.classList.contains('can') ? i : -1)).filter(i => i >= 0);
        const near = free.filter(i => mine.some(m => Math.abs((m % size) - (i % size)) <= 1 && Math.abs(Math.floor(m / size) - Math.floor(i / size)) <= 1));
        const c = (size - 1) / 2;
        const pool = near.length ? near : free.filter(i => Math.abs((i % size) - c) <= 3 && Math.abs(Math.floor(i / size) - c) <= 3);
        const list = pool.length ? pool : free;
        return list[Math.floor(Math.random() * list.length)];
      });
      await aki.locator(`.gm-pt[data-cell="${cell}"]`).click();
      placed++;
      if (placed === 6) { await pause(aki, 900); await shot(aki, 'gomoku-1-play'); }
      await pause(aki, 100);
    }
    await aki.waitForSelector('button:has-text("もう一局")');
    await shot(aki, 'gomoku-2-end');
    assert.ok(placed >= 4, `置いた ${placed}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！|引き分け/);
    await aki.getByRole('button', { name: 'もう一局' }).click();
    await aki.waitForSelector('text=第2局');
    await aki.getByRole('button', { name: '🏳️ 投了' }).click();
    await aki.waitForSelector('.log >> text=投了');
    assert.match(await aki.locator('.log').innerText(), /投了/);
  },
  async napoleon() {
    const { pages } = await openGame('ナポレオン', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="5"])').selectOption('1');
      for (let k = 0; k < 3; k++) {
        await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
        await host.waitForSelector(`#players li:has-text("CPU") >> nth=${k}`);
      }
    });
    const [aki, haru] = pages;
    const seen = new Set();
    for (let i = 0; i < 600; i++) {
      if (await has(aki, 'button:has-text("最終結果へ")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        if (await has(p, 'button.np-bid')) {
          // あきはいちばん低い宣言、はるはパス
          if (k === 0) await p.locator('button.np-bid').first().click();
          else await p.locator('button.np-pass').click();
          seen.add('bid'); acted = true; break;
        }
        if (await has(p, '.np-call')) {
          await p.locator('button.np-suit').first().click();
          if (!seen.has('call')) await shot(p, 'napoleon-1-call');
          await p.getByRole('button', { name: 'これで決定' }).click();
          seen.add('call'); acted = true; break;
        }
        if (await has(p, 'button:has-text("枚を捨てる")')) {
          const cards = p.locator('.hand button.pcard');
          await cards.nth(0).click();
          await cards.nth(1).click();
          await p.locator('button:has-text("枚を捨てる")').click();
          seen.add('exchange'); acted = true; break;
        }
        const playable = p.locator('.hand button.pcard:not(.np-dim)');
        if (await playable.count()) {
          if (!seen.has('play')) { await pause(p, 300); await shot(p, 'napoleon-2-play'); }
          await playable.first().click();
          seen.add('play'); acted = true; break;
        }
      }
      await pause(aki, acted ? 80 : 200);
    }
    await haru.waitForSelector('button:has-text("最終結果へ")');
    await shot(haru, 'napoleon-3-result');
    assert.ok(seen.has('bid') && seen.has('play'), [...seen].join(','));
    assert.match(await aki.locator('.log').innerText(), /ナポレオン側の勝ち|連合軍の勝ち/);
    await aki.getByRole('button', { name: '最終結果へ' }).click();
    await haru.waitForSelector('button:has-text("もう一度遊ぶ")');
    await aki.getByRole('button', { name: 'もう一度遊ぶ' }).click();
    await haru.waitForSelector('text=第1回 / 全1回');
  },
  async chinchiro() {
    const { pages } = await openGame('チンチロリン', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    let rolls = 0, bets = 0, shots = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        if (await has(p, 'button.cc-bet')) {
          await p.locator('button.cc-bet').nth(k === 0 ? 2 : 7).click();
          bets++; acted = true; break;
        }
        if (await has(p, 'button.cc-roll')) {
          await p.locator('button.cc-roll').click();
          rolls++; acted = true;
          if (rolls === 2 && !shots++) { await pause(p, 600); await shot(p, 'chinchiro-1-roll'); }
          break;
        }
      }
      if (!acted && await has(aki, 'button:has-text("次の回へ")')) {
        if (shots === 1) { await shot(haru, 'chinchiro-2-result'); shots++; }
        await aki.getByRole('button', { name: '次の回へ' }).click(); acted = true;
      } else if (!acted && await has(aki, 'button:has-text("最終結果へ")')) {
        await aki.getByRole('button', { name: '最終結果へ' }).click(); acted = true;
      }
      await pause(aki, acted ? 120 : 200);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'chinchiro-3-end');
    assert.ok(bets >= 2 && rolls >= 2, `賭け ${bets}・振った ${rolls}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第1回 / 全3回');
  },
  async dotpuzzle() {
    const { pages } = await openGame('みんなでドット絵パズル', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="fast"])').selectOption('fast');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    await aki.waitForSelector('.dp-board');
    // 画面のヒントと盤から、確実に塗る（1）・塗らない（0）マスを探す
    const solve = p => p.evaluate(async () => {
      const S = await import('/games/dotpuzzle/solver.js');
      const nums = el => [...el.querySelectorAll('span')].map(x => Number(x.textContent)).filter(n => n > 0);
      const cols = [...document.querySelectorAll('.dp-clue.col')].map(nums);
      const rows = [...document.querySelectorAll('.dp-clue.row')].map(nums);
      const cells = [...document.querySelectorAll('.dp-cell')];
      const known = cells.map(el => (el.classList.contains('fill') ? 1 : el.classList.contains('miss') ? 0 : -1));
      const res = S.solveGrid(rows, cols, known);
      const fill = res.map((x, i) => (x === 1 && known[i] === -1 && !cells[i].classList.contains('mark') ? i : -1)).filter(i => i >= 0);
      const empty = res.map((x, i) => (x === 0 && known[i] === -1 ? i : -1)).filter(i => i >= 0);
      return { fill, empty };
    });
    // ✕メモをつけて外す
    let { empty } = await solve(aki);
    await aki.getByRole('button', { name: '✕ メモ' }).click();
    await aki.locator(`.dp-cell[data-cell="${empty[0]}"]`).click();
    await haru.waitForSelector(`.dp-cell.mark[data-cell="${empty[0]}"]`);
    await aki.locator(`.dp-cell[data-cell="${empty[0]}"]`).click();
    await aki.getByRole('button', { name: '■ 塗る' }).click();
    // はるが1回まちがえる
    await haru.locator(`.dp-cell[data-cell="${empty[1]}"]`).click();
    await aki.waitForSelector('.dp-cell.miss');
    assert.match(await aki.locator('.dp-lives').innerText(), /🖤/);
    let fills = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(aki, 'button:has-text("次の問題へ")')) break;
      const p = pages[i % 2];
      const { fill } = await solve(p);
      if (fill.length) {
        await p.locator(`.dp-cell[data-cell="${fill[0]}"]`).click().catch(() => {});
        fills++;
        if (fills === 15) { await pause(p, 200); await shot(p, 'dotpuzzle-1-play'); }
      }
      await pause(p, 120);
    }
    await haru.waitForSelector('button:has-text("次の問題へ")');
    await shot(haru, 'dotpuzzle-2-clear');
    assert.match(await aki.locator('.table').innerText(), /クリア！/);
    assert.match(await aki.locator('.dp-seats').innerText(), /CPU[\s\S]*塗った [1-9]/);
    await aki.getByRole('button', { name: '次の問題へ' }).click();
    await haru.waitForSelector('text=第2問');
  },
  async speed() {
    const { pages } = await openGame('スピード', ['あき', 'はる'], VIEWPORT);
    const [aki, haru] = pages;
    await aki.waitForSelector('button.sp-go');
    await shot(aki, 'speed-1-ready');
    await aki.locator('button.sp-go').click();
    await haru.locator('button.sp-go').click();
    await aki.waitForSelector('.sp-center .pcard:not(.sp-empty)');
    let plays = 0, flips = 0;
    for (let i = 0; i < 800; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      // 2人が交互に、出せる札を押す（はるは少しゆっくり）
      const p = i % 3 === 2 ? haru : aki;
      if (await has(p, 'button.sp-flip')) { await p.locator('button.sp-flip').click().catch(() => {}); flips++; await pause(p, 80); continue; }
      const ok = p.locator('.sp-side.mine .pcard.sp-ok');
      if (await ok.count()) {
        await ok.first().click().catch(() => {});
        if (await has(p, 'button.sp-pile.can')) await p.locator('button.sp-pile.can').first().click().catch(() => {});
        plays++;
        if (plays === 8) { await pause(p, 300); await shot(p, 'speed-2-play'); }
      }
      await pause(p, 60);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'speed-3-end');
    assert.ok(plays > 20, `出した ${plays}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！|引き分け/);
    await aki.getByRole('button', { name: /もう一回/ }).click();
    await haru.waitForSelector('text=第2局');
  },
  async nyusatsu() {
    const { pages } = await openGame('いっせい入札', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    for (let round = 1; round <= 13; round++) {
      await aki.waitForSelector(`text=第${round}回 / 全13回`);
      for (const [k, p] of pages.entries()) {
        const cards = p.locator('.ny-hand .ny-card');
        // あきは大きい札から、はるは小さい札から出す。1回目のあきは一度選び直す
        await cards.nth(k === 0 ? (await cards.count()) - 1 : 0).click();
        if (round === 1 && k === 0) {
          await p.locator('.game-actions .btn.primary').click();
          await cards.nth(0).click();
          await p.getByRole('button', { name: /に変える/ }).click();
          await p.waitForSelector('text=A で入札中');
          await cards.nth((await cards.count()) - 1).click();
          if (round === 1) await shot(p, 'nyusatsu-1-bid');
        }
        await p.locator('.game-actions .btn.primary').click();
      }
      if (round < 13) await aki.waitForSelector(`text=第${round + 1}回 / 全13回`);
      if (round === 3) await shot(haru, 'nyusatsu-2-reveal');
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'nyusatsu-3-end');
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第2戦');
  },
  async nazotoki() {
    const { pages } = await openGame('かくしたのはだれ？', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    await aki.waitForSelector('.nz-note');
    // メモを押すと印が変わる
    const memoBtn = aki.locator('.nz-memo:not(.auto)').first();
    await memoBtn.click();
    assert.match(await memoBtn.innerText(), /✕/);
    let asks = 0, shows = 0, accused = false, shotAsk = false;
    for (let i = 0; i < 300; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const showBtn = p.locator('.result-box button:has-text("を見せる")');
        if (await showBtn.count()) { await showBtn.first().click(); shows++; acted = true; break; }
        if (await has(p, '.nz-picker')) {
          for (const cat of await p.locator('.nz-cat').all()) {
            const opts = cat.locator('.nz-opt:not(.known)');
            const n = await opts.count();
            await (n ? opts.nth(Math.floor(Math.random() * n)) : cat.locator('.nz-opt').first()).click();
          }
          if (!shotAsk) { await shot(p, 'nazotoki-1-ask'); shotAsk = true; }
          if (k === 1 && asks >= 4 && !accused) {
            // はるは当てずっぽうで告発して外れる（2回押して確かめる）
            await p.getByRole('button', { name: '⚖️ 告発する' }).click();
            await p.getByRole('button', { name: /本当に告発する/ }).click();
            accused = true;
          } else {
            await p.getByRole('button', { name: '🔍 推理する' }).click();
            asks++;
          }
          acted = true; break;
        }
      }
      await pause(aki, acted ? 120 : 250);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(aki, 'nazotoki-2-end');
    const logText = await aki.locator('.log').innerText();
    assert.ok(asks >= 3, `推理 ${asks}`);
    assert.match(logText, /勝ち！|全員はずれ/);
    assert.match(await aki.locator('.nz-answer').innerText(), /答え/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第2戦');
  },
  async koikoi() {
    const { pages } = await openGame('こいこい', ['あき'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="12"])').selectOption('3');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki] = pages;
    await aki.waitForSelector('.kk-field');
    let plays = 0, shots = 0, koi = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      if (await has(aki, 'button:has-text("こいこい（続ける）")')) {
        // 1回目はこいこい、あとは勝負
        await aki.locator(koi++ === 0 ? 'button:has-text("こいこい（続ける）")' : 'button:has-text("勝負（ここで上がる）")').click();
        continue;
      }
      if (await has(aki, 'button:has-text("次の月へ")')) { if (shots === 1) { await shot(aki, 'koikoi-2-result'); shots++; } await aki.getByRole('button', { name: '次の月へ' }).click(); continue; }
      if (await has(aki, 'button:has-text("最終結果へ")')) { await aki.getByRole('button', { name: '最終結果へ' }).click(); continue; }
      if (await has(aki, '.kk-field .kk-card.can')) { await aki.locator('.kk-field .kk-card.can').first().click(); plays++; continue; }
      const hand = aki.locator('.kk-hand button.kk-card');
      if (await hand.count()) {
        const ok = aki.locator('.kk-hand button.kk-card.ok');
        if (plays === 3 && !shots) { await shot(aki, 'koikoi-1-play'); shots++; }
        await ((await ok.count()) ? ok.first() : hand.first()).click();
        if (!(await has(aki, '.kk-field .kk-card.can'))) plays++;
      }
      await pause(aki, 150);
    }
    await aki.waitForSelector('button:has-text("もう一回")');
    await shot(aki, 'koikoi-3-end');
    assert.ok(plays > 8, `出した ${plays}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await aki.waitForSelector('text=第1月 / 全3か月');
  },
  async highlow() {
    const { pages } = await openGame('ハイ＆ロー', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="8"])').selectOption('3');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    let picks = 0, shots = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      if (await has(aki, 'button:has-text("次の回へ")')) {
        if (shots === 1) { await shot(haru, 'highlow-2-round'); shots++; }
        await aki.getByRole('button', { name: '次の回へ' }).click(); continue;
      }
      if (await has(aki, 'button:has-text("最終結果へ")')) { await aki.getByRole('button', { name: '最終結果へ' }).click(); continue; }
      let acted = false;
      for (const [k, p] of pages.entries()) {
        if (!(await has(p, '.hl-choices'))) continue;
        if (await has(p, '.hl-choices .btn.on')) continue; // 選んだ
        // あきは2回当てたら降りる、はるは当たりやすい方をずっと選ぶ
        const pot = Number((await p.locator('.hl-player.me .hl-pot').innerText()).match(/\d+/)?.[0] ?? 0);
        const hi = p.locator('.btn.hl-high'), lo = p.locator('.btn.hl-low');
        const gh = Number((await hi.innerText()).match(/\+(\d+)/)?.[1] ?? 99), gl = Number((await lo.innerText()).match(/\+(\d+)/)?.[1] ?? 99);
        if (k === 0 && pot >= 3) await p.locator('.btn.hl-bank').click();
        else await (gh <= gl ? hi : lo).click();
        picks++; acted = true;
        if (picks === 3 && !shots) { await pause(p, 200); await shot(p, 'highlow-1-guess'); shots++; }
      }
      await pause(aki, acted ? 120 : 200);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'highlow-3-end');
    assert.ok(picks >= 4, `選んだ ${picks}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第1回 / 全3回');
  },
  async irotori() {
    const { pages } = await openGame('いろどり陣取り', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="16"])').selectOption('8');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    await aki.waitForSelector('.ir-board');
    let picks = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        const btns = p.locator('.ir-picker .ir-color:not(:disabled)');
        const n = await btns.count();
        if (!n) continue;
        // あきはいちばん増える色、はるは適当に選ぶ
        let idx = 0;
        if (k === 0) {
          let best = -1;
          for (let j = 0; j < n; j++) {
            const g = Number((await btns.nth(j).innerText()).replace('+', ''));
            if (g > best) { best = g; idx = j; }
          }
        } else idx = picks % n;
        if (picks === 4) await shot(p, 'irotori-1-play');
        await btns.nth(idx).click();
        picks++; acted = true;
        break;
      }
      await pause(aki, acted ? 120 : 200);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'irotori-2-end');
    assert.ok(picks >= 4, `選んだ ${picks}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: /もう一回/ }).click();
    await haru.waitForSelector('text=第2戦');
  },
  async kokon() {
    const { pages } = await openGame('古今東西ゲーム', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="5"])').selectOption('1');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    let said = [0, 0], votes = 0, shots = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(aki, 'button:has-text("最終結果へ")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        if (await has(p, '.ko-form')) {
          // はるは2回言ったらパス。あきは書きかけで状態が変わっても消えないことを確かめる
          if (k === 1 && said[1] >= 2) { await p.getByRole('button', { name: 'パス（抜ける）' }).click(); acted = true; break; }
          await p.fill('.ko-input', `${k ? 'はる' : 'あき'}のことば${said[k] + 1}`);
          if (!shots++) await shot(p, 'kokon-1-say');
          await p.getByRole('button', { name: '言う' }).click();
          said[k]++; acted = true; break;
        }
        if (await has(p, '.ko-vote')) {
          await p.getByRole('button', { name: '⭕ OK' }).click();
          if (shots === 1) { await shot(p, 'kokon-2-vote'); shots++; }
          votes++; acted = true; break;
        }
      }
      await pause(aki, acted ? 120 : 200);
    }
    await haru.waitForSelector('button:has-text("最終結果へ")');
    assert.ok(said[0] >= 1 && votes >= 1, `言った ${said}・判定 ${votes}`);
    assert.match(await aki.locator('.log').innerText(), /抜けた|だめ|もう出ていた/);
    await aki.getByRole('button', { name: '最終結果へ' }).click();
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'kokon-3-end');
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第1回 / 全1回');
  },
  async fukuwarai() {
    const { pages } = await openGame('福笑い', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="4"])').selectOption('1');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    // あきはだいたい正しい場所、はるはでたらめに押す
    const spots = [[0.33, 0.36], [0.67, 0.36], [0.34, 0.46], [0.66, 0.46], [0.5, 0.58], [0.5, 0.72]];
    for (const [k, p] of pages.entries()) {
      await p.waitForSelector('.fw-face.can');
      for (let i = 0; i < 6; i++) {
        const face = p.locator('.fw-face.can');
        const box = await face.boundingBox();
        const [x, y] = k === 0 ? spots[i] : [0.1 + 0.8 * Math.random(), 0.1 + 0.8 * Math.random()];
        await face.click({ position: { x: box.width * x, y: box.height * y } });
        await p.waitForSelector(`.fw-chip:nth-child(${i + 1}).done`);
        if (k === 0 && i === 2) await shot(p, 'fukuwarai-1-place');
      }
    }
    await aki.waitForSelector('.fw-gallery');
    await shot(haru, 'fukuwarai-2-reveal');
    const aScore = Number((await aki.locator('.fw-card.me .fw-score').innerText()).match(/\d+/)[0]);
    assert.ok(aScore >= 40, `あきの点 ${aScore}`);
    await aki.getByRole('button', { name: '最終結果へ' }).click();
    await haru.waitForSelector('button:has-text("もう一回")');
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('.fw-face.can');
  },
  async odeko() {
    const { pages } = await openGame('おでこポーカー', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="12"])').selectOption('5');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    await aki.waitForSelector('.od-seats');
    // 自分の札は「？」、ほかの人の札は見える
    assert.equal(await aki.locator('.od-seat.me .pcard.od-back').count(), 1);
    assert.equal(await aki.locator('.od-seat:not(.me) .pcard:not(.od-back)').count(), 2);
    let acts = 0, shots = 0;
    for (let i = 0; i < 300; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      if (await has(aki, 'button:has-text("次の回へ")')) {
        if (shots === 1) { await shot(haru, 'odeko-2-show'); shots++; }
        await aki.getByRole('button', { name: '次の回へ' }).click(); continue;
      }
      if (await has(aki, 'button:has-text("最終結果へ")')) { await aki.getByRole('button', { name: '最終結果へ' }).click(); continue; }
      let acted = false;
      for (const [k, p] of pages.entries()) {
        if (!(await has(p, '.od-actions'))) continue;
        if (!shots) { await shot(p, 'odeko-1-bet'); shots++; }
        // あきは1回目だけレイズ、あとはコール。はるは3回に1回おりる
        if (k === 0 && acts === 0) await p.getByRole('button', { name: 'レイズ +1' }).click();
        else if (k === 1 && acts % 3 === 2) await p.getByRole('button', { name: 'おりる' }).click();
        else await p.locator('.od-actions .btn.primary').click();
        acts++; acted = true; break;
      }
      await pause(aki, acted ? 120 : 200);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'odeko-3-end');
    assert.ok(acts >= 3, `操作 ${acts}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第1回 / 全5回');
  },
  async bozu() {
    const { pages } = await openGame('坊主めくり', ['あき', 'はる'], VIEWPORT, async host => {
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    let draws = 0, stops = 0, shots = 0;
    for (let i = 0; i < 600; i++) {
      if (await has(aki, 'button:has-text("もう一回")')) break;
      let acted = false;
      for (const [k, p] of pages.entries()) {
        if (!(await has(p, '.bz-actions'))) continue;
        const pend = Number((await p.locator('.bz-stop').innerText()).match(/\+(\d+)/)?.[1] ?? 0);
        // あきは3枚、はるは1枚めくり中になったら止める
        if (pend >= (k === 0 ? 3 : 1) && !(await p.locator('.bz-stop').isDisabled())) { await p.locator('.bz-stop').click(); stops++; }
        else { await p.locator('.bz-draw').click(); draws++; }
        if (draws === 5 && !shots++) { await pause(p, 400); await shot(p, 'bozu-1-play'); }
        acted = true; break;
      }
      await pause(aki, acted ? 80 : 150);
    }
    await haru.waitForSelector('button:has-text("もう一回")');
    await shot(haru, 'bozu-2-end');
    assert.ok(draws > 10 && stops > 2, `めくった ${draws}・止めた ${stops}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: 'もう一回' }).click();
    await haru.waitForSelector('text=第2戦');
  },
  async takara() {
    const { pages } = await openGame('みんなで宝さがし', ['あき', 'はる'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="easy"])').selectOption('easy');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki, haru] = pages;
    await aki.waitForSelector('.tr-map');
    assert.ok((await aki.locator('.tr-clues li').count()) >= 1, '自分のヒントが見える');
    let erases = 0, digs = 0, shots = 0;
    for (let i = 0; i < 200; i++) {
      if (await has(aki, 'button:has-text("次の地図へ")')) break;
      let acted = false;
      for (const p of pages) {
        if (!(await has(p, '.tr-controls'))) continue;
        const can = p.locator('.tr-cell.can');
        if ((await can.count()) > 0 && erases < 8) {
          const n = Math.min(3, await can.count());
          for (let k = 0; k < n; k++) await p.locator('.tr-cell.can:not(.sel)').first().click();
          if (!shots++) await shot(p, 'takara-1-erase');
          await p.getByRole('button', { name: /マス消す/ }).click();
          erases++;
        } else {
          await p.getByRole('button', { name: '⛏️ 掘る' }).click();
          await p.locator('.tr-cell.can').first().click();
          await p.getByRole('button', { name: 'ここを掘る！' }).click();
          digs++;
        }
        // 自分の番の表示が消える（次の人の番になる）まで待ってから次へ
        await p.waitForSelector('.tr-controls', { state: 'detached' });
        acted = true; break;
      }
      await pause(aki, acted ? 150 : 250);
    }
    await haru.waitForSelector('button:has-text("次の地図へ")');
    await shot(haru, 'takara-2-end');
    assert.ok(erases >= 1, `消した ${erases}・掘った ${digs}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち|なくなった|使い切った/);
    assert.ok((await aki.locator('.tr-cell.treasure').count()) === 1, '宝の場所が見える');
    await aki.getByRole('button', { name: '次の地図へ' }).click();
    await haru.waitForSelector('text=第2の地図');
  },
  async hasami() {
    const { pages } = await openGame('はさみ将棋', ['あき'], VIEWPORT, async host => {
      await host.locator('select:has(option[value="8"])').selectOption('3');
      await host.getByRole('button', { name: '🤖 CPUを追加' }).click();
      await host.waitForSelector('#players li:has-text("CPU")');
    });
    const [aki] = pages;
    await aki.waitForSelector('.hs-board');
    let moves = 0;
    for (let i = 0; i < 400; i++) {
      if (await has(aki, 'button:has-text("もう一局")')) break;
      const mine = aki.locator('.hs-cell:not(:disabled):has(.hs-piece)');
      const n = await mine.count();
      if (!n) { await pause(aki, 200); continue; }
      await mine.nth(Math.floor(Math.random() * n)).click();
      const go = aki.locator('.hs-cell.go');
      const g = await go.count();
      if (!g) { await aki.locator('.hs-cell.sel').click(); continue; }
      if (moves === 2) await shot(aki, 'hasami-1-select');
      await go.nth(Math.floor(Math.random() * g)).click();
      moves++;
      await aki.waitForSelector('.hs-cell.go', { state: 'detached' });
      await pause(aki, 150);
    }
    await aki.waitForSelector('button:has-text("もう一局")');
    await shot(aki, 'hasami-2-end');
    assert.ok(moves >= 2, `動かした ${moves}`);
    assert.match(await aki.locator('.log').innerText(), /勝ち！/);
    await aki.getByRole('button', { name: /もう一局/ }).click();
    await aki.waitForSelector('text=第2局');
  },
};

try {
  await waitForServer();
  const only = process.argv.slice(2);
  for (const [id, run] of Object.entries(scenarios)) {
    if (only.length && !only.includes(id)) continue;
    await run();
    console.log(`✅ ${id}`);
  }
  assert.deepEqual(errors, [], 'ブラウザでエラーが出た');
  console.log('✅ e2e-games OK');
} finally {
  await browser.close();
  server.kill();
}
