
const state = {
  mode: "sequential",
  sourceData: QUIZ_DATA.slice(),
  activeList: [],
  currentIndex: 0,
  answeredMap: {},
  score: 0,
  speaking: false,
  utterance: null,
};

const setupPanel = document.getElementById("setupPanel");
const quizPanel = document.getElementById("quizPanel");
const resultPanel = document.getElementById("resultPanel");

const startInput = document.getElementById("startInput");
const endInput = document.getElementById("endInput");
const rangeHint = document.getElementById("rangeHint");
const setupError = document.getElementById("setupError");

const progressNow = document.getElementById("progressNow");
const progressTotal = document.getElementById("progressTotal");
const progressBar = document.getElementById("progressBar");
const seqBadge = document.getElementById("seqBadge");
const wordDisplay = document.getElementById("wordDisplay");
const choicesContainer = document.getElementById("choicesContainer");

const feedbackBox = document.getElementById("feedbackBox");
const feedbackTitle = document.getElementById("feedbackTitle");
const feedbackAnswer = document.getElementById("feedbackAnswer");
const exampleText = document.getElementById("exampleText");
const translationText = document.getElementById("translationText");
const resultSummary = document.getElementById("resultSummary");
const audioBtn = document.getElementById("audioBtn");

document.getElementById("quizTitle").textContent = QUIZ_TITLE;
rangeHint.textContent = `${QUIZ_DATA[0].seq}〜${QUIZ_DATA[QUIZ_DATA.length - 1].seq}`;

document.querySelectorAll(".segmented__btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".segmented__btn").forEach(b => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    state.mode = btn.dataset.mode;
  });
});

document.getElementById("startBtn").addEventListener("click", startQuiz);
document.getElementById("prevBtn").addEventListener("click", goPrev);
document.getElementById("nextBtn").addEventListener("click", goNext);
document.getElementById("restartBtn").addEventListener("click", restartSameRange);
document.getElementById("backToSetupBtn").addEventListener("click", backToSetup);
document.getElementById("resultRestartBtn").addEventListener("click", restartSameRange);
document.getElementById("resultBackBtn").addEventListener("click", backToSetup);
audioBtn.addEventListener("click", speakCurrentWord);

function shuffle(array) {
  const arr = array.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function uniqueByMeaning(items) {
  const used = new Set();
  return items.filter(item => {
    if (used.has(item.meaning)) return false;
    used.add(item.meaning);
    return true;
  });
}

function buildQuestionSet(filtered) {
  const ordered = state.mode === "random" ? shuffle(filtered) : filtered.slice();
  return ordered.map(item => {
    const sameGroup = uniqueByMeaning(
      state.sourceData.filter(row => row.group === item.group && row.word !== item.word && row.meaning !== item.meaning)
    );
    const fallback = uniqueByMeaning(
      state.sourceData.filter(row => row.word !== item.word && row.meaning !== item.meaning)
    );

    let distractors = shuffle(sameGroup).slice(0, 3);
    if (distractors.length < 3) {
      const extra = shuffle(fallback.filter(row => !distractors.some(d => d.meaning === row.meaning))).slice(0, 3 - distractors.length);
      distractors = distractors.concat(extra);
    }

    const options = shuffle(
      [
        { text: item.meaning, correct: true },
        ...distractors.map(d => ({ text: d.meaning, correct: false }))
      ].filter((opt, idx, arr) => arr.findIndex(x => x.text === opt.text) === idx)
    );

    // As an extra guard, if unique options are still below 4, top up from fallback.
    while (options.length < 4) {
      const candidate = shuffle(fallback).find(row => !options.some(opt => opt.text === row.meaning));
      if (!candidate) break;
      options.push({ text: candidate.meaning, correct: false });
    }

    return { ...item, options: shuffle(options).slice(0, 4) };
  });
}

function startQuiz() {
  stopSpeech();
  const start = Number(startInput.value);
  const end = Number(endInput.value);

  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    setupError.textContent = "開始番号と終了番号を正しく入力してください。";
    return;
  }
  if (start > end) {
    setupError.textContent = "開始番号は終了番号以下にしてください。";
    return;
  }

  const minSeq = QUIZ_DATA[0].seq;
  const maxSeq = QUIZ_DATA[QUIZ_DATA.length - 1].seq;

  if (start < minSeq || end > maxSeq) {
    setupError.textContent = `このサイトで指定できる範囲は ${minSeq}〜${maxSeq} です。`;
    return;
  }

  const filtered = QUIZ_DATA.filter(item => item.seq >= start && item.seq <= end).sort((a, b) => a.seq - b.seq);

  if (!filtered.length) {
    setupError.textContent = "指定した範囲にデータがありません。";
    return;
  }

  setupError.textContent = "";
  state.activeList = buildQuestionSet(filtered);
  state.currentIndex = 0;
  state.answeredMap = {};
  state.score = 0;

  setupPanel.classList.add("hidden");
  resultPanel.classList.add("hidden");
  quizPanel.classList.remove("hidden");

  renderQuestion();
}

function renderQuestion() {
  stopSpeech();
  const item = state.activeList[state.currentIndex];
  if (!item) return;

  const answered = state.answeredMap[state.currentIndex];

  progressNow.textContent = state.currentIndex + 1;
  progressTotal.textContent = state.activeList.length;
  progressBar.style.width = `${((state.currentIndex + 1) / state.activeList.length) * 100}%`;

  seqBadge.textContent = `No. ${item.seq}`;
  wordDisplay.textContent = item.word;

  choicesContainer.innerHTML = "";
  const letters = ["A", "B", "C", "D"];

  item.options.forEach((option, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "choice";
    if (answered) btn.classList.add("is-disabled");
    if (answered && option.correct) btn.classList.add("is-correct");
    if (answered && answered.selected === idx && !option.correct) btn.classList.add("is-incorrect");

    btn.innerHTML = `
      <div class="choice__top">
        <span class="choice__label">${letters[idx]}</span>
        <span class="choice__text">${escapeHtml(option.text)}</span>
      </div>
    `;

    btn.addEventListener("click", () => handleChoice(idx));
    choicesContainer.appendChild(btn);
  });

  if (answered) {
    showFeedback(answered.correct, item);
  } else {
    feedbackBox.className = "feedback hidden";
    feedbackTitle.textContent = "";
    feedbackAnswer.textContent = "";
    exampleText.textContent = "";
    translationText.textContent = "";
  }

  document.getElementById("prevBtn").disabled = state.currentIndex === 0;
  document.getElementById("nextBtn").textContent = state.currentIndex === state.activeList.length - 1 ? "結果へ" : "次へ";
}

function handleChoice(index) {
  if (state.answeredMap[state.currentIndex]) return;

  const item = state.activeList[state.currentIndex];
  const selected = item.options[index];
  const correct = !!selected.correct;

  state.answeredMap[state.currentIndex] = { selected: index, correct };
  if (correct) state.score += 1;

  renderQuestion();
}

function showFeedback(isCorrect, item) {
  feedbackBox.classList.remove("hidden");
  feedbackBox.classList.toggle("is-correct", isCorrect);
  feedbackBox.classList.toggle("is-incorrect", !isCorrect);

  feedbackTitle.textContent = isCorrect ? "正解です！" : "不正解です";
  feedbackAnswer.textContent = `正しい意味：${item.meaning}`;
  exampleText.textContent = item.example;
  translationText.textContent = item.translation;
}

function goPrev() {
  if (state.currentIndex === 0) return;
  state.currentIndex -= 1;
  renderQuestion();
}

function goNext() {
  stopSpeech();
  if (state.currentIndex >= state.activeList.length - 1) {
    showResult();
    return;
  }
  state.currentIndex += 1;
  renderQuestion();
}

function showResult() {
  quizPanel.classList.add("hidden");
  resultPanel.classList.remove("hidden");

  const total = state.activeList.length;
  const percent = total ? Math.round((state.score / total) * 100) : 0;
  const orderLabel = state.mode === "random" ? "ランダム" : "順番通り";
  const first = state.activeList.map(x => x.seq);
  const minNo = Math.min(...first);
  const maxNo = Math.max(...first);

  resultSummary.textContent =
    `範囲 ${minNo}〜${maxNo} を ${orderLabel} で学習しました。正解数は ${state.score} / ${total}、正答率は ${percent}% です。`;
}

function restartSameRange() {
  if (!state.activeList.length) return;
  const seqs = state.activeList.map(item => item.seq);
  startInput.value = Math.min(...seqs);
  endInput.value = Math.max(...seqs);
  setupPanel.classList.remove("hidden");
  quizPanel.classList.add("hidden");
  resultPanel.classList.add("hidden");
  startQuiz();
}

function backToSetup() {
  stopSpeech();
  setupPanel.classList.remove("hidden");
  quizPanel.classList.add("hidden");
  resultPanel.classList.add("hidden");
}

function speakCurrentWord() {
  const current = state.activeList[state.currentIndex];
  if (!current) return;

  const synth = window.speechSynthesis;
  if (!synth) {
    alert("このブラウザでは音声読み上げに対応していません。");
    return;
  }

  stopSpeech();

  const utterance = new SpeechSynthesisUtterance(current.word);
  utterance.lang = "en-US";
  utterance.rate = 0.92;
  utterance.pitch = 1.0;

  const voices = synth.getVoices();
  const englishVoice = voices.find(v => /^en(-|_)/i.test(v.lang)) || voices.find(v => v.lang && v.lang.toLowerCase().includes("en"));
  if (englishVoice) utterance.voice = englishVoice;

  utterance.onstart = () => {
    state.speaking = true;
    state.utterance = utterance;
    audioBtn.classList.add("is-speaking");
  };
  utterance.onend = stopSpeech;
  utterance.onerror = stopSpeech;

  synth.speak(utterance);
}

function stopSpeech() {
  const synth = window.speechSynthesis;
  if (synth && synth.speaking) synth.cancel();
  state.speaking = false;
  state.utterance = null;
  audioBtn.classList.remove("is-speaking");
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

window.addEventListener("beforeunload", stopSpeech);
window.speechSynthesis?.addEventListener?.("voiceschanged", () => {});
