// 検定・級（部門）の一覧（公開用）
// 問題そのものは data/questions.js に入れる（市販問題集から作ったデータのため非公開）。
// questions.js に問題がない級・部門は「問題準備中」と表示される。
//
// questions.js の1問の形式：
//   q:       問題文
//   box:     枠囲みの文章・会話文（任意）
//   items:   選択肢とは別に並ぶ記述（a〜c や「すべて答えなさい」の記述）（任意）
//   img:     図の画像（images/ 以下）（任意）
//   choices: 4つの選択肢（ア・イ・ウ・エの順）
//   answer:  正解の番号（0=ア, 1=イ, 2=ウ, 3=エ）
//   exp:     解説

window.EXAMS = [
  {
    id: "joho",
    name: "情報基礎",
    desc: "総合模擬問題（第1回・第2回）",
    levels: [
      { id: "r1", name: "総合模擬問題 第1回", questionCount: 50, timeLimit: 50, passScore: 70, questions: "R1" },
      { id: "r2", name: "総合模擬問題 第2回", questionCount: 50, timeLimit: 50, passScore: 70, questions: "R2" }
    ]
  },
  { id: "boki",   name: "簿記実務検定",           desc: "1級（会計・原価計算）／2級／3級", levels: [] },
  { id: "bunsho", name: "ビジネス文書実務検定",   desc: "1級／2級／3級", levels: [] },
  { id: "keisan", name: "ビジネス計算実務検定",   desc: "1級／2級／3級", levels: [] },
  { id: "keizai", name: "ビジネスコミュニケーション検定・商業経済検定", desc: "1級／2級／3級", levels: [] },
  { id: "eigo",   name: "英語検定",               desc: "1級／2級／3級", levels: [] }
];
