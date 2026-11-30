// 検定と級・部門の一覧
// 問題は、管理者画面の「問題を読み込む」で級・部門ごとに Supabase に保存する。
// 級・部門のない検定は、検定そのものに問題を保存する。
// 問題が読み込まれていない級・部門は「問題準備中」と表示される。
//
// id は Supabase に保存する問題・成績の「検定」欄に使うので、一度使ったら変えないこと。
// （情報基礎の "joho" は以前からの id をそのまま使っている）
//
// 読み込める問題ファイル：
//   ・CSV（Excel で作成可）：管理者画面の「ひな形をダウンロード」で列の並びを確認できる
//   ・JSON：{ "questions": [ 1問, 1問, … ] }。1問の形式は次のとおり
//       q:       問題文
//       box:     枠囲みの文章・会話文（任意）
//       items:   選択肢とは別に並ぶ記述（a〜c や「すべて答えなさい」の記述）（任意）
//       img:     図の画像（data URL）（任意）
//       choices: 4つの選択肢（ア・イ・ウ・エの順）
//       answer:  正解の番号（0=ア, 1=イ, 2=ウ, 3=エ）
//       exp:     解説
//     簿記の問題（type で種類を指定。points は配点、省略すると1点）
//       仕訳   { "type": "journal", "q": "…", "debit": [{ "a": "仕入", "n": 50000 }], "credit": [{ "a": "買掛金", "n": 50000 }], "exp": "…" }
//       計算   { "type": "calc", "q": "…", "answer": 1400000, "unit": "円", "exp": "…" }
//       精算表 { "type": "worksheet", "q": "決算整理事項…", "rows": [{ "a": "現金", "v": [試算表借, 試算表貸, 整理借, 整理貸, 損益借, 損益貸, 貸借借, 貸借貸] }] }
//              （金額のない欄は null。精算表は、正しく記入した欄の割合で部分点）

// cbt: true … 全商のCBT方式の試験に移行する区分（全商「CBT体験版の公開について」の一覧による）
//   ・簿記実務検定 2級・3級
//   ・ビジネス文書実務検定 1級〜3級（速度部門。このアプリは4択のため、速度の練習には対応しない）
//   ・情報処理検定 情報基礎・情報処理（筆記）
//   ・商業経済検定 3級「ビジネス基礎」
//   ・ビジネスコミュニケーション検定
window.EXAMS = [
  // 簿記：制限時間は3級50分・2級60分（CBT）、1級は各部門90分。1級は会計・原価計算の2部門（検定規則・施行細則）
  // accounts：仕訳・精算表の解答欄に出す勘定科目（data/accounts.js）
  { id: "boki", name: "簿記実務検定", levels: [
    { id: "boki1", name: "1級 会計", time: 90, accounts: ["g3", "g2", "g1"] },
    { id: "boki1g", name: "1級 原価計算", time: 90, accounts: ["g3", "g2", "cost"] },
    { id: "boki2", name: "2級", cbt: true, time: 60, accounts: ["g3", "g2"] },
    { id: "boki3", name: "3級", cbt: true, time: 50, accounts: ["g3"] }
  ] },
  { id: "bunsho", name: "ビジネス文書実務検定", levels: [
    { id: "bunsho1", name: "1級", cbt: true },
    { id: "bunsho2", name: "2級", cbt: true },
    { id: "bunsho3", name: "3級", cbt: true }
  ] },
  { id: "eigo", name: "英語検定", levels: [
    { id: "eigo1", name: "1級" },
    { id: "eigo2", name: "2級" },
    { id: "eigo3", name: "3級" }
  ] },
  { id: "bizcom", name: "ビジネスコミュニケーション検定", levels: [], cbt: true },
  { id: "johoshori", name: "情報処理検定", levels: [
    { id: "joho",      name: "情報基礎", cbt: true },
    { id: "joho_shori", name: "情報処理（筆記）", cbt: true },
    { id: "joho_prog", name: "プログラミング" },
    { id: "joho_soft", name: "ソフトウェア活用" },
    { id: "joho_net",  name: "ネットワーク" }
  ] },
  // 商業経済：制限時間はビジネス基礎（3級・CBT）40分、そのほかの科目50分（施行細則 第3条）
  { id: "shokei", name: "商業経済検定", levels: [
    { id: "shokei_kiso",   name: "ビジネス基礎（3級）", cbt: true, time: 40 },
    { id: "shokei_mkt",    name: "マーケティング", time: 50 },
    { id: "shokei_kaihatsu", name: "商品開発と流通", time: 50 },
    { id: "shokei_hoki",   name: "ビジネス法規", time: 50 },
    { id: "shokei_mgmt",   name: "ビジネスマネジメント", time: 50 }
  ] },
  { id: "zaimu_bunseki", name: "財務諸表分析", levels: [] },
  { id: "zaimu_kaikei",  name: "財務会計",     levels: [] },
  { id: "kanri_kaikei",  name: "管理会計",     levels: [] }
];

// 問題を保存する単位（級・部門。級・部門のない検定は検定そのもの）の一覧
window.UNITS = [];
window.EXAMS.forEach(exam => {
  if (exam.levels.length === 0) {
    window.UNITS.push({ id: exam.id, name: exam.name, exam, level: null, cbt: !!exam.cbt });
  } else {
    exam.levels.forEach(level => window.UNITS.push({ id: level.id, name: exam.name + "　" + level.name, exam, level, cbt: !!level.cbt,
      time: level.time, accounts: level.accounts }));
  }
});
