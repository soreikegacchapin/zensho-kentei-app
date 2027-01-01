// 簿記実務検定の過去問PDFを、全商のCBT体験版と同じ形式（大問ごとの画面・解答用紙への直接入力）に変換する部品
//
// しくみ：
//   1. 問題PDFを大問ごとに切り分け、問題のページを画像にする（画面の左側に表示する）
//   2. 問題PDFの後ろにある「解答用紙」を、⑴⑵…ごとに切り分けて画像にする（画面の右側に表示する）
//   3. 解答PDFは、解答用紙を縮めて横向きにし、答えを書き加えたものになっている。
//      同じ文字の位置を手がかりに解答用紙と重ね、解答PDFにだけある文字を「答え」として取り出す
//   4. 答えのある場所に入力欄を置く。金額は数字の入力、勘定科目や摘要は一覧からの選択にする
// 仕訳の問題は、問題文と正解を文字で取り出す（問題文は index.html の extractJournalItems、正解は下の journalRows を使う）。
window.BokiCbt = (() => {
  const Z = 3;                 // 画像にするときの倍率
  const squash = s => s.replace(/[\u0000-\u001f\s　]/g, "");
  const isNum = s => /^[\d,]+$/.test(s);

  // ページの文字を、読む向きにそろえた座標（u＝行の向き、v＝下向き）で取り出す
  async function readPage(page) {
    const tc = await page.getTextContent();
    const H = page.view[3];
    const items = tc.items.filter(i => squash(i.str)).map(i => {
      const [a, b, , , x, y] = i.transform, n = Math.hypot(a, b) || 1, ux = a / n, uy = b / n;
      const dir = Math.abs(ux) > Math.abs(uy) ? (ux > 0 ? 0 : 2) : (uy > 0 ? 1 : 3);
      // 横書きのページでは v をページの上からの距離にする
      return { s: i.str, u: x * ux + y * uy, v: (dir === 0 ? H : 0) - (-x * uy + y * ux), h: n, w: i.width, dir };
    });
    return { page, items, W: page.view[2], H, text: squash(items.map(i => i.s).join("")) };
  }
  // 文字列を1文字ずつの位置に分ける
  function glyphs(items) {
    const out = [];
    items.forEach(i => {
      const cs = Array.from(i.s), step = i.w / cs.length;
      cs.forEach((c, k) => { if (squash(c)) out.push({ c, u: i.u + step * k, v: i.v, h: i.h, w: step }); });
    });
    return out;
  }
  // ページを画像にする
  async function drawPage(p) {
    const vp = p.page.getViewport({ scale: Z });
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height);
    await p.page.render({ canvasContext: cx, viewport: vp, intent: "print" }).promise;   // print：別のタブを見ていても止まらない
    p.cv = cv; p.px = cx.getImageData(0, 0, cv.width, cv.height).data;
    return p;
  }
  // 線や文字があるか（座標はポイント単位）
  function inked(p, x0, y0, x1, y1) {
    const W = p.cv.width, H = p.cv.height;
    const a = Math.max(0, Math.round(x0 * Z)), b = Math.min(W - 1, Math.round(x1 * Z)), c = Math.max(0, Math.round(y0 * Z)), d = Math.min(H - 1, Math.round(y1 * Z));
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) {
      const i = (y * W + x) * 4;
      if (p.px[i] < 190 || p.px[i + 1] < 190 || p.px[i + 2] < 190) return true;
    }
    return false;
  }
  // 上下左右の余白を取りのぞいた範囲
  function trim(p, x0, y0, x1, y1) {
    const st = 1 / Z;
    while (y0 < y1 && !inked(p, x0, y0, x1, y0)) y0 += st;
    while (y1 > y0 && !inked(p, x0, y1, x1, y1)) y1 -= st;
    while (x0 < x1 && !inked(p, x0, y0, x0, y1)) x0 += st;
    while (x1 > x0 && !inked(p, x1, y0, x1, y1)) x1 -= st;
    return { x: Math.max(0, x0 - 4), y: Math.max(0, y0 - 4), w: x1 - x0 + 8, h: y1 - y0 + 8 };
  }
  function cut(p, r, scale) {
    const cv = document.createElement("canvas");
    cv.width = Math.round(r.w * scale); cv.height = Math.round(r.h * scale);
    const cx = cv.getContext("2d");
    cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height);
    cx.imageSmoothingQuality = "high";
    cx.drawImage(p.cv, r.x * Z, r.y * Z, r.w * Z, r.h * Z, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/webp", 0.85);
  }

  // 大問の番号（左端にある大きな数字）。「得点」の欄の番号は除く
  function partMarks(p) {
    return p.items.filter(i => i.dir === 0 && /^[1-9]$/.test(squash(i.s).normalize("NFKC")) && i.h >= 14 && i.u < 90 &&
      !p.items.some(o => /^得点$|^得$/.test(squash(o.s)) && Math.abs(o.u - i.u) < 30 && o.v > i.v && o.v - i.v < 32))
      .map(i => ({ no: Number(squash(i.s).normalize("NFKC")), v: i.v, h: i.h })).sort((a, b) => a.v - b.v);
  }
  // ページを大問ごとの範囲に切り分ける [{ page, no, y0, y1 }]
  function splitParts(pages, bottomOf) {
    const out = []; let cur = null;
    pages.forEach(p => {
      const bottom = bottomOf(p), marks = partMarks(p);
      const top = Math.min(...p.items.filter(i => i.dir === 0).map(i => i.v - i.h)) - 10;
      if (cur !== null && (!marks.length || marks[0].v - marks[0].h - 12 > top + 8)) out.push({ p, no: cur, y0: Math.max(0, top), y1: marks.length ? marks[0].v - marks[0].h - 6 : bottom });
      marks.forEach((m, k) => {
        out.push({ p, no: m.no, y0: Math.max(0, m.v - m.h - 6), y1: marks[k + 1] ? marks[k + 1].v - marks[k + 1].h - 6 : bottom });
        cur = m.no;
      });
    });
    return out;
  }

  // 解答PDFのどのページのどこが、この解答用紙にあたるかを調べる（同じ文字列の位置のずれで多数決をとる）
  function align(sheet, answerPages) {
    let best = null;
    const mine = sheet.items.filter(i => i.dir === 0);
    answerPages.forEach(ap => [0, 1, 2, 3].forEach(dir => {
      const its = ap.items.filter(i => i.dir === dir);
      if (its.length < 20) return;
      const by = {};
      its.forEach(i => { const k = squash(i.s); (by[k] = by[k] || []).push(i); });
      const votes = new Map();
      mine.forEach(m => (by[squash(m.s)] || []).forEach(a => {
        const s = m.h / a.h; if (s < 0.5 || s > 3) return;
        const key = [Math.round(s * 50), Math.round((m.u - s * a.u) / 8), Math.round((m.v - s * a.v) / 8)].join();
        if (!votes.has(key)) votes.set(key, []);
        votes.get(key).push([m, a]);
      }));
      votes.forEach(list => { if (!best || list.length > best.list.length) best = { ap, dir, list }; });
    }));
    if (!best || best.list.length < 8) return null;
    // 一致した文字から、倍率とずれを計算しなおす
    let pairs = best.list, t = null;
    for (let r = 0; r < 3; r++) {
      const n = pairs.length, mu = k => pairs.reduce((s, x) => s + k(x), 0) / n;
      const au = mu(x => x[1].u), av = mu(x => x[1].v), su = mu(x => x[0].u), sv = mu(x => x[0].v);
      const num = pairs.reduce((s, [m, a]) => s + (a.u - au) * (m.u - su) + (a.v - av) * (m.v - sv), 0);
      const den = pairs.reduce((s, [, a]) => s + (a.u - au) ** 2 + (a.v - av) ** 2, 0);
      const s = num / den;
      t = { s, tu: su - s * au, tv: sv - s * av };
      const by = {};
      best.ap.items.filter(i => i.dir === best.dir).forEach(i => { const k = squash(i.s); (by[k] = by[k] || []).push(i); });
      pairs = [];
      mine.forEach(m => { const a = (by[squash(m.s)] || []).find(a => Math.abs(s * a.u + t.tu - m.u) < 4 && Math.abs(s * a.v + t.tv - m.v) < 4); if (a) pairs.push([m, a]); });
      if (pairs.length < 8) return null;
    }
    return { ap: best.ap, dir: best.dir, t, hit: pairs.length, all: mine.length };
  }

  // 解答PDFでは、表のまとまりごとに上下へ少しずれていることがある。行ごとに、見出しなどの同じ文字を手がかりに位置を合わせ直す
  function placed(sheet, al) {
    const mine = sheet.items.filter(i => i.dir === 0);
    const its = al.ap.items.filter(i => i.dir === al.dir && !/級.?.?解答|^[（(]\d[）)]$/.test(squash(i.s))).map(i => ({
      s: i.s, key: squash(i.s), u: al.t.s * i.u + al.t.tu, v: al.t.s * i.v + al.t.tv, h: al.t.s * i.h, w: al.t.s * i.w
    })).filter(g => g.u > -5 && g.u < sheet.W + 5 && g.v > -30 && g.v < sheet.H + 30);
    const rows = [];
    its.sort((a, b) => a.v - b.v).forEach(i => { const r = rows[rows.length - 1]; if (r && Math.abs(r.v - i.v) < 2.5) r.items.push(i); else rows.push({ v: i.v, items: [i] }); });
    let shift = 0, first = true, last = -1e9;   // last：1つ前の行の位置（行の順番が入れかわらないようにする）
    const have = glyphs(mine), isGiven = g => have.some(o => o.c === g.c && Math.abs(o.u - g.u) < 5 && Math.abs(o.v - g.v) < 5);
    rows.forEach(r => {
      const votes = {};
      r.items.forEach(i => mine.forEach(m => {
        const d = m.v - i.v;
        if (squash(m.s) !== i.key || Math.abs(m.u - i.u) > 5 || Math.abs(d - shift) > 45 || m.v < last - 3) return;
        const k = Math.round(d / 1.5); (votes[k] = votes[k] || []).push([d, i.key.length]);
      }));
      // となりの目もり（±1）も合わせて数える
      const score = k => [k - 1, k, k + 1].reduce((t, x) => t + (votes[x] || []).reduce((n, v) => n + v[1], 0), 0);
      const top = Object.keys(votes).map(Number).sort((a, b) => score(b) - score(a) || Math.abs(a * 1.5 - shift) - Math.abs(b * 1.5 - shift))[0];
      // 近くのずれは3文字以上、大きなずれ（次の表に移ったときなど）は、行のほとんどの文字が一致したときだけ採用する
      const all = r.items.reduce((n, i) => n + i.key.length, 0);
      if (top !== undefined && (Math.abs(top * 1.5 - shift) <= (first ? 25 : 13) ? score(top) >= 3 || (r.items.length >= 2 && score(top) >= all) : score(top) >= 4 && score(top) >= all * 0.7)) {
        const l = [top - 1, top, top + 1].flatMap(x => votes[x] || []).map(v => v[0]).sort((a, b) => a - b);
        shift = l[l.length >> 1]; first = false;
      }
      // 答えの文字が罫線に重なるときは、いちばん近い空いている行へ動かす（解答PDFは行の間隔がせまいことがある）
      const fresh = glyphs(r.items.map(i => Object.assign({}, i, { v: i.v + shift }))).filter(g => !isGiven(g) && g.c !== "\\");
      if (fresh.length) {
        const free = d => !fresh.some(g => inked(sheet, g.u + 0.5, g.v + d - g.h * 0.72, g.u + g.w - 0.5, g.v + d));
        const d = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8].find(free);
        if (d !== undefined) {
          shift += d;
          const g = fresh[0], mid = g.v + d - g.h * 0.36; let y0 = mid, y1 = mid;
          while (mid - y0 < 14 && !inked(sheet, g.u, y0 - 0.5, g.u + g.w, y0 - 0.5)) y0 -= 0.5;
          while (y1 - mid < 14 && !inked(sheet, g.u, y1 + 0.5, g.u + g.w, y1 + 0.5)) y1 += 0.5;
          if (y1 - y0 < 22) shift += (y0 + y1) / 2 - mid;
        }
      }
      r.items.forEach(i => i.v += shift);
      last = r.v + shift;
    });
    return its;
  }

  // 解答用紙にはなく、解答PDFにだけある文字を、答えのまとまり（1つのマス）ごとに取り出す
  function findAnswers(sheet, al) {
    const have = glyphs(sheet.items.filter(i => i.dir === 0));
    const add = glyphs(placed(sheet, al)).filter(g => !have.some(o => o.c === g.c && Math.abs(o.u - g.u) < 5 && Math.abs(o.v - g.v) < 5));
    const rows = [];
    add.filter(g => g.c !== "\\").sort((a, b) => a.v - b.v).forEach(g => {
      const r = rows.find(r => Math.abs(r.v - g.v) < 3.5);
      if (r) r.g.push(g); else rows.push({ v: g.v, g: [g] });
    });
    const groups = [];
    rows.forEach(r => {
      r.g.sort((a, b) => a.u - b.u);
      let cur = null;
      r.g.forEach(g => {
        const num = /[\d,]/.test(g.c);
        if (cur) {
          const last = cur.g[cur.g.length - 1], x1 = last.u + last.w, gap = g.u - x1, lastNum = /[\d,]/.test(last.c), em = g.h;
          // 間に線や（ ）があれば別のマス。数字どうしは離れていたら別（日付と金額など）。漢字は「現　　金」のように広く空くことがある
          const limit = num && lastNum ? 0.7 : num || lastNum ? 2 : 7;
          if (gap < limit * em && !(gap > 1 && inked(sheet, x1 + 0.5, g.v - em * 0.75, g.u - 0.5, g.v))) { cur.g.push(g); return; }
        }
        groups.push(cur = { v: g.v, g: [g] });
      });
    });
    groups.forEach(k => {
      k.s = k.g.map(g => g.c).join("");
      k.u0 = k.g[0].u; const l = k.g[k.g.length - 1]; k.u1 = l.u + l.w; k.h = l.h;
    });
    // 商品の明細（「Ａ品　200個　＠165」など）は、1つの欄にまとめる
    const joined = [];
    groups.forEach(k => {
      const p = joined[joined.length - 1];
      if (p && Math.abs(p.v - k.v) < 3.5 && k.u0 > p.u1 - 2 && !inked(sheet, p.u1 + 0.5, k.v - k.h * 0.75, Math.max(p.u1 + 0.5, k.u0 - 0.5), k.v) &&
        /[個＠@〃]/.test(p.s + k.s) && /品|〃|[個＠@]/.test(p.s)) { p.s += " " + k.s; p.u1 = k.u1; }
      else joined.push(k);
    });
    joined.forEach(k => k.s = k.s.replace(/([＠@])\s+/g, "$1"));
    return joined.filter(k => !/でもよい/.test(k.s) && /[0-9A-Za-zＡ-Ｚａ-ｚ０-９ぁ-んァ-ヶ一-鿿〃々]/.test(k.s));
  }
  // 答えの文字のまわりの空いている範囲＝入力欄の大きさ
  function cellBox(sheet, k, groups) {
    const st = 0.5, mid = k.v - k.h * 0.36;
    let y0 = mid - 3, y1 = mid + 3, x0 = k.u0, x1 = Math.max(k.u1, k.u0 + 4);
    while (mid - y0 < 10 && !inked(sheet, x0 + 1, y0 - st, x1 - 1, y0)) y0 -= st;
    while (y1 - mid < 10 && !inked(sheet, x0 + 1, y1, x1 - 1, y1 + st)) y1 += st;
    const same = groups.filter(o => o !== k && Math.abs(o.v - k.v) < 6);
    const left = Math.max(0, ...same.filter(o => o.u1 <= k.u0 + 1).map(o => (o.u1 + k.u0) / 2 + 1)), right = Math.min(sheet.W, ...same.filter(o => o.u0 >= k.u1 - 1).map(o => (o.u0 + k.u1) / 2 - 1));
    const wide = 120;
    // すぐ下に罫線があるときは、罫線のある範囲（＝表の中）だけに広げる
    const ruled = inked(sheet, k.u0, y1, k.u1, y1 + 2.5), on = x => !ruled || inked(sheet, x - 2, y1, x + 2, y1 + 2.5);
    while (k.u0 - x0 < wide && x0 - st > left && on(x0 - st) && !inked(sheet, x0 - st, y0 + 1, x0, y1 - 1)) x0 -= st;
    while (x1 - k.u1 < wide && x1 + st < right && on(x1 + st) && !inked(sheet, x1, y0 + 1, x1 + st, y1 - 1)) x1 += st;
    return { x: x0 + 0.5, y: y0 + 0.3, w: x1 - x0 - 1, h: y1 - y0 - 0.6 };
  }

  // 一覧から選ぶ欄の選択肢を作る（正解＋同じ問題の中のほかの答え＋まぎらわしい科目）
  const PAIRS = [["前払", "前受", "未払", "未収"], ["当期純利益", "当期純損失"], ["有価証券評価益", "有価証券評価損", "有価証券売却益", "有価証券売却損"],
    ["前月繰越", "次月繰越"], ["前期繰越", "次期繰越"], ["借", "貸", "〃"], ["総仕入高", "純仕入高", "仕入返品高"], ["総売上高", "純売上高", "売上返品高"],
    ["未払消費税", "未収消費税", "仮払消費税", "仮受消費税"], ["未払法人税等", "仮払法人税等", "法人税等"], ["売上原価", "仕入", "売上総利益", "繰越商品"],
    ["減価償却費", "減価償却累計額", "貸倒引当金繰入", "貸倒引当金"], ["売上高", "売上原価", "営業利益", "経常利益"], ["仕入れ", "売り上げ", "返品", "支払い"]];
  function hash(s) { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }
  const shuffle = (list, seed) => list.slice().sort((a, b) => hash(seed + a) - hash(seed + b));
  const alike = (a, b) => Array.from(new Set(a)).filter(c => b.includes(c)).length / Math.max(a.length, b.length);
  function options(ans, others, known, want = 5) {
    const out = [ans], put = x => { if (x && !out.includes(x) && out.length < want) out.push(x); };
    if (["借", "貸"].includes(ans)) return ["借", "貸", "〃"];
    // 記号で答える欄（ア・イ・ウ…、ａ・ｂ…）は、記号を順に並べる
    const marks = ["アイウエオカキク", "ａｂｃｄｅｆ", "ＡＢＣＤＥＦ"].find(m => m.includes(ans));
    if (ans.length === 1 && marks) return Array.from(marks).slice(0, Math.max(4, marks.indexOf(ans) + 1));
    const detail = x => /[個＠@]|〃/.test(x);
    others = others.filter(x => detail(x) === detail(ans));
    PAIRS.forEach(p => {
      if (p.includes(ans)) p.forEach(put);
      else if (p[0] === "前払") { const h = p.find(x => ans.startsWith(x) && ans.length > x.length); if (h && !known.includes(ans)) p.forEach(x => put(x + ans.slice(h.length))); }
    });
    others.filter(o => o.length >= 2).sort((a, b) => alike(b, ans) - alike(a, ans)).forEach(put);
    if (known.includes(ans) || out.length < 3) known.slice().sort((a, b) => alike(b, ans) - alike(a, ans)).forEach(put);
    return shuffle(out, ans);
  }
  // 仕訳の勘定科目の選択肢（体験版と同じ6つ）。問題の語群から、正解と似た科目を優先して選ぶ
  function journalAccounts(answers, listed, known, seed) {
    const out = [...new Set(answers)];
    const near = l => l.filter(a => !out.includes(a)).sort((a, b) => Math.max(...answers.map(x => alike(b, x)), 0) - Math.max(...answers.map(x => alike(a, x)), 0));
    [...near(listed), ...near(known)].forEach(a => { if (out.length < 6 && !out.includes(a)) out.push(a); });
    return shuffle(out, seed);
  }

  // 仕訳の解答欄の正解を、解答PDFから取り出す。解答用紙の罫線を使って、ａ・ｂ…ごと、借方・貸方ごとに区切る
  function journalRows(p, labels, heads) {
    const at = h => { const row = p.items.filter(i => i.dir === 0 && Math.abs(i.v - h.v) < 3); return c => row.filter(i => squash(i.s).includes(c) && i.u >= h.u - 1).sort((a, b) => a.u - b.u)[0]; };
    const kari = heads[0], kashi = at(kari)("貸"), hous = p.items.filter(i => i.dir === 0 && Math.abs(i.v - kari.v) < 3 && squash(i.s).includes("方")).sort((a, b) => a.u - b.u);
    const end = i => i.u + i.w, mid = (kari.u + end(hous[0]) + kashi.u + end(hous[hous.length - 1])) / 4;
    const right = end(hous[hous.length - 1]) + (kari.u - labels[0].u);   // 表の右はし（解答PDFでは、となりに別のページが並んでいる）
    const its = p.al ? p.al.ap.items.filter(i => i.dir === p.al.dir).map(i => ({ s: squash(i.s), u: p.al.t.s * i.u + p.al.t.tu, v: p.al.t.s * i.v + p.al.t.tv })) : [];
    return labels.map(l => {
      const out = { debit: [], credit: [], alts: [] }, key = squash(l.s), cx = l.u + l.w / 2;
      // 記号（ａなど）のマスの上下の罫線
      let y0 = l.v - l.h, y1 = l.v + 2;
      while (y0 > 0 && !inked(p, l.u, y0, l.u + l.w, y0)) y0 -= 0.5;
      while (y1 < p.H && !inked(p, l.u, y1, l.u + l.w, y1)) y1 += 0.5;
      y0 = Math.max(y0, kari.v + 2);   // 見出し（借方・貸方）の行は入れない
      const mark = its.filter(i => i.s === key && Math.abs(i.u - l.u) < 8 && Math.abs(i.v - l.v) < 45).sort((a, b) => Math.abs(a.v - l.v) - Math.abs(b.v - l.v))[0];
      if (!mark) return out;
      const dv = l.v - mark.v, mine = its.filter(i => i !== mark && i.u > cx + 8 && i.u < right && i.v + dv > y0 && i.v + dv < y1 + 1);
      [["debit", i => i.u < mid], ["credit", i => i.u >= mid]].forEach(([side, on]) => {
        const rows = [];
        mine.filter(on).sort((a, b) => a.v - b.v).forEach(i => { const r = rows[rows.length - 1]; if (r && Math.abs(r.v - i.v) < 3) r.items.push(i); else rows.push({ v: i.v, items: [i] }); });
        const names = [], nums = [];
        rows.forEach(r => {
          const all = r.items.sort((a, b) => a.u - b.u).map(i => i.s), num = all.filter(isNum).join("").replace(/,/g, ""), name = all.filter(x => !isNum(x)).join("").replace(/[\\¥]/g, "");
          const alt = name.match(/^[（(](?:または)?(.+?)[）)]$/);          // 「（または未収入金）」は別の呼び方なので、正解の行には数えない
          if (alt) out.alts.push(alt[1]); else if (name) names.push(name);
          if (num) nums.push(Number(num));
        });
        if (names.length === nums.length) names.forEach((a, k) => out[side].push({ a, n: nums[k] }));
      });
      return out;
    });
  }

  // 範囲の中の文字を行ごとにまとめる（仕訳の問題文の読み取り用）
  function linesOf(seg) {
    const rows = [];
    seg.p.items.filter(i => i.dir === 0 && i.v > seg.y0 && i.v <= seg.y1).forEach(i => {
      const r = rows.find(r => Math.abs(r.v - i.v) < 3);
      if (r) r.items.push(i); else rows.push({ v: i.v, items: [i] });
    });
    return rows.sort((a, b) => a.v - b.v).map(r => r.items.sort((a, b) => a.u - b.u).map(i => i.s).join(" ").trim());
  }

  // 変換の本体。fn：{ journalItems(lines), known } を受け取る
  async function convert(qDoc, aDoc, fn) {
    const pages = [], ansPages = [];
    for (let n = 1; n <= qDoc.numPages; n++) pages.push(await readPage(await qDoc.getPage(n)));
    for (let n = 1; n <= aDoc.numPages; n++) ansPages.push(await readPage(await aDoc.getPage(n)));
    const isSheet = p => /解答用紙[〕\]］−‐―–ー-]/.test(p.text) && !/監督者/.test(p.text);
    const sheets = pages.filter(isSheet), first = pages.findIndex(isSheet);
    if (!sheets.length) throw new Error("問題PDFの中に「解答用紙」のページが見つかりませんでした。");
    const qPages = pages.slice(0, first).filter(p => p.items.length > 10 && !/監督者の指示/.test(p.text));
    for (const p of [...qPages, ...sheets]) await drawPage(p);

    const foot = (p, re) => { const f = p.items.filter(i => re.test(squash(i.s)) && i.v > p.H * 0.9); return f.length ? Math.min(...f.map(i => i.v - i.h)) - 4 : p.H - 20; };
    const qSegs = splitParts(qPages, p => foot(p, /級|問題/));
    // 解答用紙の下にある「得点」の欄は使わない
    const sSegs = splitParts(sheets, p => {
      const t = p.items.filter(i => /^得点$/.test(squash(i.s)) && i.v > p.H * 0.5).map(i => i.v);
      return t.length ? Math.min(...t) - 42 : foot(p, /解答用紙/);
    });
    const notes = [];
    sheets.forEach((p, i) => {
      p.al = align(p, ansPages);
      if (!p.al) { notes.push(`解答用紙の${i + 1}枚目にあたる解答が見つかりませんでした。`); p.ans = []; return; }
      p.ans = findAnswers(p, p.al);
    });

    const nos = [...new Set([...qSegs, ...sSegs].map(s => s.no))].sort((a, b) => a - b);
    const parts = nos.map(no => {
      const qs = qSegs.filter(s => s.no === no);
      const lines = qs.flatMap(s => [...linesOf(s), "（改ページ）"]);
      const journals = fn.journalItems(lines);
      let used = 0;
      const figs = qs.map(s => cut(s.p, trim(s.p, 20, s.y0, s.p.W - 20, s.y1), 2));
      const out = [];
      sSegs.filter(s => s.no === no).forEach(seg => {
        // ⑴⑵…ごとに切り分ける
        const ms = seg.p.items.filter(i => i.dir === 0 && /^[（(]\d[）)]$|^[⑴-⑽]$/.test(squash(i.s).normalize("NFC")) && i.h >= 10 && i.u < 90 && i.v > seg.y0 && i.v < seg.y1).sort((a, b) => a.v - b.v);
        const subs = ms.length ? ms.map((m, k) => ({ label: squash(m.s).normalize("NFKC"), y0: k ? m.v - m.h - 5 : seg.y0, y1: ms[k + 1] ? ms[k + 1].v - ms[k + 1].h - 5 : seg.y1 })) : [{ label: "", y0: seg.y0, y1: seg.y1 }];
        subs.forEach(sub => {
          const inside = seg.p.items.filter(i => i.dir === 0 && i.v > sub.y0 && i.v <= sub.y1);
          const kari = inside.find(i => /^借(方)?$/.test(squash(i.s)));
          // 仕訳の解答欄（借方・貸方の見出しと、左端の ａ・ｂ…）は、表の画像ではなく仕訳の入力欄にする
          const marks = kari ? inside.filter(i => /^[ａ-ｚa-z]$/.test(squash(i.s)) && i.u < kari.u && i.v > kari.v).sort((a, b) => a.v - b.v) : [];
          if (journals.length && marks.length) {
            const rows = journalRows(seg.p, marks, [kari]), items = journals.slice(used, used += marks.length);
            if (items.length !== marks.length) notes.push(`第${no}問${sub.label}の仕訳は${marks.length}問ありますが、問題文は${items.length}問分しか読み取れませんでした。`);
            out.push({ kind: "journals", label: sub.label, items: items.map((it, k) => ({ it, ans: rows[k], mark: squash(marks[k].s) })) });
            return;
          }
          const groups = seg.p.ans.filter(k => k.v > sub.y0 && k.v <= sub.y1);
          if (!groups.length) return;
          const r = trim(seg.p, 15, sub.y0, seg.p.W - 15, sub.y1);
          const texts = [...new Set(groups.filter(k => !/^[\d,./%]+$/.test(k.s)).map(k => k.s))];
          const cells = groups.map(k => {
            const b = cellBox(seg.p, k, groups);
            const c = { x: b.x - r.x, y: b.y - r.y, w: b.w, h: b.h };
            Object.keys(c).forEach(q => c[q] = Math.round(c[q] * 10) / 10);
            if (isNum(k.s)) c.n = Number(k.s.replace(/,/g, ""));
            else {
              c.t = k.s;
              if (!/^([\d,./%]+|〃)$/.test(k.s)) {
                // まず同じ列にある答え、次に同じ表のほかの答えを選択肢に使う
                const col = groups.filter(o => o !== k && texts.includes(o.s) && o.u0 < b.x + b.w && o.u1 > b.x).map(o => o.s);
                c.opts = options(k.s, [...new Set(col.length >= 2 ? col : [...col, ...texts.filter(t => t !== k.s && !["借", "貸", "〃"].includes(t))])], fn.known);
              }
            }
            return c;
          });
          // 「〃」の欄は、上の行と同じ言葉（借・貸、日付の数字など）を入れても正解にする
          cells.forEach(c => {
            if (c.t !== "〃") return;
            const hit = o => o.v < c.y + r.y + 2 && o.x < c.x + r.x + c.w && o.x + o.w > c.x + r.x;
            const up = [...cells.filter(o => o.t !== "〃").map(o => ({ s: o.t || String(o.n), x: o.x + r.x, w: o.w, v: o.y + r.y + o.h })),
              ...inside.map(i => ({ s: squash(i.s), x: i.u, w: i.w, v: i.v }))].filter(hit).filter(o => o.s !== "〃").sort((a, b) => b.v - a.v)[0];
            if (!up) return;
            c.alts = [up.s];
            if (["借", "貸"].includes(up.s)) c.opts = ["借", "貸", "〃"];
          });
          const prev = out[out.length - 1];
          out.push({ kind: "sheet", label: sub.label || (prev && prev.label) || "", sheet: { img: cut(seg.p, r, 2), w: Math.round(r.w * 10) / 10, h: Math.round(r.h * 10) / 10, cells } });
        });
      });
      return { no, figs, blocks: out };
    }).filter(p => p.blocks.length);
    return { parts, notes, align: sheets.map(p => p.al && { s: p.al.t.s, hit: p.al.hit, all: p.al.all, ans: p.ans.length }) };
  }

  return { convert, journalAccounts };
})();
