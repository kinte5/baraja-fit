const suits = [
  { symbol: "♥", name: "Corazones", exercise: "Flexiones", color: "red" },
  { symbol: "♠", name: "Espadas", exercise: "Sentadillas", color: "black" },
  { symbol: "♣", name: "Tréboles", exercise: "Fondos", color: "black" },
  { symbol: "♦", name: "Diamantes", exercise: "Abdominales", color: "red" },
];
const ranks = [
  { label: "A", repetitions: 11 },
  { label: "2", repetitions: 2 },
  { label: "3", repetitions: 3 },
  { label: "4", repetitions: 4 },
  { label: "5", repetitions: 5 },
  { label: "6", repetitions: 6 },
  { label: "7", repetitions: 7 },
  { label: "8", repetitions: 8 },
  { label: "9", repetitions: 9 },
  { label: "10", repetitions: 10 },
  { label: "J", repetitions: 10 },
  { label: "Q", repetitions: 10 },
  { label: "K", repetitions: 10 },
];
const historyStorageKey = "baraja-fit-history";

const homeScreen = document.querySelector("#home-screen");
const workoutScreen = document.querySelector("#workout-screen");
const completeScreen = document.querySelector("#complete-screen");
const historyScreen = document.querySelector("#history-screen");
const playingCard = document.querySelector("#playing-card");
const actionButton = document.querySelector("#action-button");
const actionLabel = document.querySelector("#action-label");
const cardInstruction = document.querySelector("#card-instruction");
const exerciseName = document.querySelector("#exercise-name");
const repetitionCount = document.querySelector("#repetition-count");
const resultLabel = document.querySelector("#result-label");
const completedCount = document.querySelector("#completed-count");
const remainingCount = document.querySelector("#remaining-count");
const progressFill = document.querySelector("#progress-fill");
const progressBar = document.querySelector(".progress-track");
const awakeStatus = document.querySelector("#awake-status");
const awakeLabel = document.querySelector("#awake-label");
const historyList = document.querySelector("#history-list");
const historyMessage = document.querySelector("#history-message");
const historyTotal = document.querySelector("#history-total");
const musicToggle = document.querySelector("#music-toggle");
const musicState = document.querySelector("#music-state");
const musicMessage = document.querySelector("#music-message");

let deck = [];
let currentCard = null;
let completed = 0;
let revealed = false;
let wakeLock = null;
let sessionActive = false;
let activeSessionId = null;
let historyStorageError = "";
let historyRecords = loadHistory();
let audioContext = null;
let audioMaster = null;
let noiseBuffer = null;
let musicTimer = null;
let musicStep = 0;
let musicEnabled = false;

function loadHistory() {
  try {
    const stored = localStorage.getItem(historyStorageKey);
    if (!stored) return [];
    const records = JSON.parse(stored);
    if (!Array.isArray(records)) throw new Error("El historial guardado no es una lista válida.");
    return records;
  } catch (error) {
    historyStorageError = "No se pudo leer el historial guardado en este dispositivo.";
    console.error(historyStorageError, error);
    return [];
  }
}

function persistHistory() {
  try {
    localStorage.setItem(historyStorageKey, JSON.stringify(historyRecords));
    historyStorageError = "";
  } catch (error) {
    historyStorageError = "No se pudo guardar el historial en este dispositivo.";
    console.error(historyStorageError, error);
  }
  historyMessage.textContent = historyStorageError;
}

function closeInterruptedSessions() {
  let changed = false;
  historyRecords.forEach((record) => {
    if (record.status === "in-progress") {
      record.status = "partial";
      record.finishedAt = new Date().toISOString();
      changed = true;
    }
  });
  if (changed) persistHistory();
}

function createDeck() {
  const cards = suits.flatMap((suit) =>
    ranks.map((rank) => ({ ...suit, ...rank })),
  );

  for (let index = cards.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [cards[index], cards[swapIndex]] = [cards[swapIndex], cards[index]];
  }
  return cards;
}

function setScreen(screen) {
  homeScreen.hidden = screen !== "home";
  workoutScreen.hidden = screen !== "workout";
  completeScreen.hidden = screen !== "complete";
  historyScreen.hidden = screen !== "history";
}

function updateProgress() {
  completedCount.textContent = String(completed);
  const remaining = deck.length - completed;
  remainingCount.textContent = remaining === 1 ? "1 carta por descubrir" : `${remaining} cartas por descubrir`;
  progressFill.style.width = `${(completed / deck.length) * 100}%`;
  progressBar.setAttribute("aria-valuenow", String(completed));
}

function updateCardFace(card) {
  const rankTop = document.querySelector("#card-rank-top");
  const rankBottom = document.querySelector("#card-rank-bottom");
  const suitTop = document.querySelector("#card-suit-top");
  const suitBottom = document.querySelector("#card-suit-bottom");
  const suitCenter = document.querySelector("#card-suit-center");
  const front = document.querySelector(".card-front");

  rankTop.textContent = card.label;
  rankBottom.textContent = card.label;
  suitTop.textContent = card.symbol;
  suitBottom.textContent = card.symbol;
  suitCenter.textContent = card.symbol;
  front.classList.toggle("is-red", card.color === "red");
  front.setAttribute("aria-label", `${card.label} de ${card.name}`);
}

function displayCurrentCard() {
  currentCard = deck[completed];
  revealed = false;
  playingCard.classList.remove("is-revealed");
  playingCard.setAttribute("aria-label", "Carta boca abajo. Toca para revelar");
  cardInstruction.textContent = "Toca la carta para descubrir tu ejercicio";
  exerciseName.textContent = "¿Qué te tocará?";
  repetitionCount.textContent = "El número de la carta marca tus repeticiones.";
  resultLabel.textContent = "TU CARTA";
  actionLabel.textContent = "Revelar carta";
  updateCardFace(currentCard);
  updateProgress();
}

function revealCard() {
  if (!currentCard || revealed) return;
  revealed = true;
  playingCard.classList.add("is-revealed");
  playingCard.setAttribute(
    "aria-label",
    `${currentCard.label} de ${currentCard.name}: ${currentCard.exercise}, ${currentCard.repetitions} repeticiones`,
  );
  cardInstruction.textContent = "Completa el ejercicio y marca tu carta";
  exerciseName.textContent = currentCard.exercise;
  repetitionCount.textContent = `${currentCard.repetitions} ${currentCard.repetitions === 1 ? "repetición" : "repeticiones"}`;
  resultLabel.textContent = `${currentCard.label} DE ${currentCard.name.toUpperCase()}`;
  actionLabel.textContent = completed === deck.length - 1 ? "Terminar entrenamiento" : "Hecho, siguiente carta";
}

function saveActiveProgress(status) {
  if (!activeSessionId) return;
  const record = historyRecords.find((session) => session.id === activeSessionId);
  if (!record) return;
  record.completedCards = completed;
  if (status) {
    record.status = status;
    record.finishedAt = new Date().toISOString();
    activeSessionId = null;
  }
  persistHistory();
}

function startSession() {
  if (activeSessionId) saveActiveProgress("partial");
  deck = createDeck();
  completed = 0;
  sessionActive = true;
  activeSessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  historyRecords.unshift({
    id: activeSessionId,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    completedCards: 0,
    status: "in-progress",
  });
  persistHistory();
  renderHistory();
  setScreen("workout");
  displayCurrentCard();
  requestScreenWakeLock();
}

function finishCurrentCard() {
  if (!revealed) {
    revealCard();
    return;
  }
  completed += 1;
  saveActiveProgress();
  if (completed === deck.length) {
    saveActiveProgress("complete");
    sessionActive = false;
    setScreen("complete");
    releaseScreenWakeLock();
    stopMusic();
    return;
  }
  displayCurrentCard();
  requestAnimationFrame(revealCard);
}

function setWakeStatus(message, isUnsupported = false) {
  awakeLabel.textContent = message;
  awakeStatus.classList.toggle("unsupported", isUnsupported);
}

async function requestScreenWakeLock() {
  if (!("wakeLock" in navigator)) {
    setWakeStatus("Mantén la app abierta", true);
    return;
  }
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    setWakeStatus("Pantalla activa");
    wakeLock.addEventListener("release", () => {
      wakeLock = null;
      if (sessionActive) setWakeStatus("Pantalla en reposo", true);
    });
  } catch (error) {
    setWakeStatus("No se pudo activar la pantalla", true);
    console.error("No se pudo mantener la pantalla activa:", error);
  }
}

async function releaseScreenWakeLock() {
  if (!wakeLock) return;
  const lock = wakeLock;
  wakeLock = null;
  await lock.release();
  setWakeStatus("Sesión pausada");
}

function createAudioContext() {
  const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) return false;
  audioContext = new AudioContextConstructor();
  audioMaster = audioContext.createGain();
  audioMaster.gain.value = 0.24;
  audioMaster.connect(audioContext.destination);
  noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
  const noise = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noise.length; index += 1) {
    noise[index] = (Math.random() * 2 - 1) * (1 - index / noise.length);
  }
  return true;
}

function playKick(time) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(130, time);
  oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.18);
  gain.gain.setValueAtTime(0.65, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
  oscillator.connect(gain);
  gain.connect(audioMaster);
  oscillator.start(time);
  oscillator.stop(time + 0.21);
}

function playNoise(time, volume, duration, filterType, frequency) {
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = noiseBuffer;
  filter.type = filterType;
  filter.frequency.setValueAtTime(frequency, time);
  gain.gain.setValueAtTime(volume, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audioMaster);
  source.start(time);
  source.stop(time + duration);
}

function playBass(time, frequency) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.setValueAtTime(frequency, time);
  gain.gain.setValueAtTime(0.13, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
  oscillator.connect(gain);
  gain.connect(audioMaster);
  oscillator.start(time);
  oscillator.stop(time + 0.26);
}

function scheduleMusicStep() {
  const time = audioContext.currentTime + 0.015;
  if (musicStep % 4 === 0) playKick(time);
  if (musicStep === 4 || musicStep === 12) playNoise(time, 0.17, 0.16, "bandpass", 1500);
  if (musicStep % 2 === 0) playNoise(time, 0.045, 0.045, "highpass", 7500);
  if (musicStep % 4 === 0) {
    const bassNotes = [55, 55, 49, 65.4];
    playBass(time, bassNotes[Math.floor(musicStep / 4)]);
  }
  musicStep = (musicStep + 1) % 16;
}

function updateMusicButton() {
  musicToggle.setAttribute("aria-pressed", String(musicEnabled));
  musicToggle.classList.toggle("is-playing", musicEnabled);
  musicState.textContent = musicEnabled ? "SONANDO" : "APAGADO";
}

async function toggleMusic() {
  if (musicEnabled) {
    stopMusic();
    return;
  }
  try {
    if (!audioContext && !createAudioContext()) {
      musicMessage.textContent = "Este navegador no permite reproducir el ritmo.";
      return;
    }
    await audioContext.resume();
    musicStep = 0;
    musicEnabled = true;
    musicMessage.textContent = "";
    updateMusicButton();
    scheduleMusicStep();
    musicTimer = window.setInterval(scheduleMusicStep, (60 / 108 / 2) * 1000);
  } catch (error) {
    musicMessage.textContent = "No se pudo iniciar el ritmo. Revisa el audio del dispositivo.";
    console.error("No se pudo iniciar el ritmo de entrenamiento:", error);
  }
}

function stopMusic() {
  if (musicTimer !== null) {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
  musicEnabled = false;
  updateMusicButton();
  if (audioContext && audioContext.state === "running") {
    audioContext.suspend().catch((error) => {
      console.error("No se pudo pausar el audio:", error);
    });
  }
}

function renderHistory() {
  historyList.textContent = "";
  historyMessage.textContent = historyStorageError;
  historyTotal.textContent = `${historyRecords.length} ${historyRecords.length === 1 ? "sesión" : "sesiones"}`;
  const sortedRecords = [...historyRecords].sort(
    (first, second) => Date.parse(second.startedAt) - Date.parse(first.startedAt),
  );
  if (sortedRecords.length === 0) {
    const emptyState = document.createElement("li");
    emptyState.className = "history-empty";
    emptyState.textContent = "Todavía no hay entrenamientos guardados. Empieza una ronda para crear tu primer registro.";
    historyList.append(emptyState);
    return;
  }

  sortedRecords.forEach((record) => {
    const item = document.createElement("li");
    item.className = "history-entry";
    const topLine = document.createElement("div");
    topLine.className = "history-entry-top";
    const date = document.createElement("time");
    const startedAt = new Date(record.startedAt);
    date.dateTime = record.startedAt;
    date.textContent = Number.isNaN(startedAt.getTime())
      ? "Fecha no disponible"
      : new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(startedAt);
    const status = document.createElement("span");
    status.className = `history-status ${record.status === "complete" ? "is-complete" : ""}`;
    status.textContent = record.status === "complete" ? "COMPLETO" : "PARCIAL";
    const detail = document.createElement("p");
    detail.textContent = `${record.completedCards} de 52 cartas`;
    topLine.append(date, status);
    item.append(topLine, detail);
    historyList.append(item);
  });
}

function openHistory() {
  renderHistory();
  setScreen("history");
}

closeInterruptedSessions();
renderHistory();

document.querySelector("#start-button").addEventListener("click", startSession);
document.querySelector("#again-button").addEventListener("click", startSession);
document.querySelector("#restart-button").addEventListener("click", startSession);
document.querySelector("#back-button").addEventListener("click", () => {
  saveActiveProgress("partial");
  sessionActive = false;
  setScreen("home");
  releaseScreenWakeLock();
  stopMusic();
  renderHistory();
});
document.querySelector("#home-button").addEventListener("click", () => setScreen("home"));
document.querySelector("#open-history-button").addEventListener("click", openHistory);
document.querySelector("#complete-history-button").addEventListener("click", openHistory);
document.querySelector("#history-back-button").addEventListener("click", () => setScreen("home"));
playingCard.addEventListener("click", revealCard);
actionButton.addEventListener("click", finishCurrentCard);
musicToggle.addEventListener("click", toggleMusic);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && sessionActive && !wakeLock) {
    requestScreenWakeLock();
  }
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("No se pudo preparar el modo sin conexión:", error);
    });
  });
}
