import { FilesetResolver, GestureRecognizer } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const gestures = {
  Rock: { icon: "✊", modelName: "Closed_Fist" },
  Paper: { icon: "✋", modelName: "Open_Palm" },
  Scissors: { icon: "✌️", modelName: "Victory" }
};

const winningMoves = {
  Rock: "Scissors",
  Paper: "Rock",
  Scissors: "Paper"
};

const video = document.querySelector("#webcam");
const cameraPlaceholder = document.querySelector("#camera-placeholder");
const cameraBadge = document.querySelector("#camera-badge");
const gestureChip = document.querySelector("#gesture-chip");
const gestureChipIcon = document.querySelector("#gesture-chip-icon");
const gestureChipLabel = document.querySelector("#gesture-chip-label");
const instruction = document.querySelector("#instruction");
const startButton = document.querySelector("#start-button");
const resetButton = document.querySelector("#reset-button");
const cameraOverlay = document.querySelector("#camera-overlay");
const countdownNumber = document.querySelector("#countdown-number");
const playerScoreDisplay = document.querySelector("#player-score");
const computerScoreDisplay = document.querySelector("#computer-score");
const roundNumberDisplay = document.querySelector("#round-number");
const computerEmoji = document.querySelector("#computer-emoji");
const computerCaption = document.querySelector("#computer-caption");
const opponentDisplay = document.querySelector("#opponent-display");
const resultBox = document.querySelector("#result-box");
const resultText = document.querySelector("#result-text");
const resultMark = document.querySelector("#result-mark");

let recognizer;
let cameraStream;
let animationFrame;
let lastVideoTime = -1;
let playerScore = 0;
let computerScore = 0;
let roundNumber = 0;
let heldGesture = "";
let gestureStartedAt = 0;
let isPlayingRound = false;
let resetStartedAt = 0;
let previousGesture = "";
let lastDetectionAt = 0;

const HOLD_DURATION_MS = 850;
const RESET_DURATION_MS = 600;
const DETECTION_TIMEOUT_MS = 700;
const CONFIDENCE_THRESHOLD = 0.55;

function setInstruction(message) {
  instruction.textContent = message;
}

function getGameGesture(categories) {
  const topCategory = categories[0];
  if (!topCategory || topCategory.score < CONFIDENCE_THRESHOLD) return "";
  return Object.entries(gestures).find(([, gesture]) => gesture.modelName === topCategory.categoryName)?.[0] ?? "";
}

function updateGesture(gesture, now) {
  if (gesture) {
    resetStartedAt = 0;
    if (gesture !== heldGesture) {
      heldGesture = gesture;
      gestureStartedAt = now;
      gestureChip.hidden = false;
      gestureChipIcon.textContent = gestures[gesture].icon;
      gestureChipLabel.textContent = gesture;
    }

    if (previousGesture) {
      setInstruction("Move your hand out of frame to reset.");
      return;
    }

    if (!isPlayingRound && now - gestureStartedAt >= HOLD_DURATION_MS) {
      playRound(gesture);
    } else if (!isPlayingRound) {
      const remaining = Math.ceil((HOLD_DURATION_MS - (now - gestureStartedAt)) / 100) / 10;
      setInstruction(`Hold ${gesture.toLowerCase()} steady — ${remaining.toFixed(1)}s`);
    }
    return;
  }

  heldGesture = "";
  gestureStartedAt = 0;
  gestureChip.hidden = true;

  if (isPlayingRound) return;
  if (!resetStartedAt) resetStartedAt = now;
  if (now - resetStartedAt >= RESET_DURATION_MS && previousGesture) {
    previousGesture = "";
    setInstruction("Ready! Hold a gesture in view to play.");
  } else if (previousGesture) {
    setInstruction("Move your hand out of frame to reset.");
  } else {
    setInstruction("Show ✊ rock, ✋ paper, or ✌️ scissors to the camera.");
  }
}

function detectFrame() {
  if (!recognizer || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    animationFrame = requestAnimationFrame(detectFrame);
    return;
  }

  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    if (now - lastDetectionAt >= 100) {
      const result = recognizer.recognizeForVideo(video, now);
      const gesture = getGameGesture(result.gestures?.[0] ?? []);
      lastDetectionAt = now;
      updateGesture(gesture, now);
    }
  } else if (performance.now() - lastDetectionAt > DETECTION_TIMEOUT_MS) {
    updateGesture("", performance.now());
  }

  animationFrame = requestAnimationFrame(detectFrame);
}

async function createRecognizer() {
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  return GestureRecognizer.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task"
    },
    runningMode: "VIDEO",
    numHands: 1
  });
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setInstruction("Camera access is unavailable. Open this page on localhost or a secure connection.");
    return;
  }

  startButton.disabled = true;
  startButton.textContent = "Starting camera…";
  setInstruction("Loading hand recognition and requesting camera access…");

  try {
    recognizer = await createRecognizer();
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
    });
    video.srcObject = cameraStream;
    await video.play();
    cameraPlaceholder.hidden = true;
    cameraBadge.classList.add("is-live");
    cameraBadge.innerHTML = "<span></span> CAMERA LIVE";
    startButton.hidden = true;
    setInstruction("Show ✊ rock, ✋ paper, or ✌️ scissors to the camera.");
    animationFrame = requestAnimationFrame(detectFrame);
  } catch (error) {
    console.error("Could not start the camera or hand recognizer:", error);
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      cameraStream = undefined;
    }
    if (recognizer) {
      recognizer.close();
      recognizer = undefined;
    }
    startButton.disabled = false;
    startButton.innerHTML = '<span aria-hidden="true">◎</span> Try again';
    const message = error.name === "NotAllowedError"
      ? "Camera permission was denied. Allow camera access, then try again."
      : error.name === "NotFoundError"
        ? "No camera was found. Connect a camera and try again."
        : "Could not start hand recognition. Check your connection and camera, then try again.";
    setInstruction(message);
  }
}

function playRound(playerMove) {
  if (isPlayingRound) return;
  isPlayingRound = true;
  resetButton.disabled = true;
  previousGesture = playerMove;
  const options = Object.keys(gestures);
  const computerMove = options[Math.floor(Math.random() * options.length)];
  roundNumber += 1;
  roundNumberDisplay.textContent = String(roundNumber).padStart(2, "0");

  cameraOverlay.hidden = false;
  countdownNumber.textContent = "3";
  computerEmoji.textContent = "…";
  computerCaption.textContent = "THINKING…";
  resultBox.className = "result-box";
  resultMark.textContent = "✦";
  resultText.textContent = "Here we go…";
  setInstruction(`You played ${playerMove}. Revealing the computer's move…`);

  let countdown = 3;
  const timer = window.setInterval(() => {
    countdown -= 1;
    if (countdown > 0) {
      countdownNumber.textContent = String(countdown);
      return;
    }

    window.clearInterval(timer);
    cameraOverlay.hidden = true;
    computerEmoji.textContent = gestures[computerMove].icon;
    computerEmoji.setAttribute("aria-label", `Computer played ${computerMove}`);
    computerCaption.textContent = `COMPUTER PLAYED ${computerMove.toUpperCase()}`;
    opponentDisplay.classList.remove("is-revealed");
    void opponentDisplay.offsetWidth;
    opponentDisplay.classList.add("is-revealed");

    if (playerMove === computerMove) {
      resultBox.className = "result-box draw";
      resultMark.textContent = "↔";
      resultText.textContent = "It's a draw!";
    } else if (winningMoves[playerMove] === computerMove) {
      playerScore += 1;
      playerScoreDisplay.textContent = String(playerScore);
      resultBox.className = "result-box win";
      resultMark.textContent = "✦";
      resultText.textContent = "You win this round!";
    } else {
      computerScore += 1;
      computerScoreDisplay.textContent = String(computerScore);
      resultBox.className = "result-box lose";
      resultMark.textContent = "↗";
      resultText.textContent = "Computer wins this round.";
    }

    isPlayingRound = false;
    resetButton.disabled = false;
    resetStartedAt = 0;
    heldGesture = "";
    setInstruction("Move your hand out of frame to reset and play again.");
  }, 650);
}

function resetScore() {
  playerScore = 0;
  computerScore = 0;
  roundNumber = 0;
  playerScoreDisplay.textContent = "0";
  computerScoreDisplay.textContent = "0";
  roundNumberDisplay.textContent = "00";
  computerEmoji.textContent = "?";
  computerEmoji.setAttribute("aria-label", "Waiting for next round");
  computerCaption.textContent = "READY WHEN YOU ARE";
  opponentDisplay.classList.remove("is-revealed");
  resultBox.className = "result-box";
  resultMark.textContent = "✦";
  resultText.textContent = "Make your move!";
  previousGesture = "";
  heldGesture = "";
  resetStartedAt = 0;
  if (cameraStream) setInstruction("Ready! Hold a gesture in view to play.");
}

startButton.addEventListener("click", startCamera);
resetButton.addEventListener("click", resetScore);

window.addEventListener("pagehide", () => {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
  if (recognizer) recognizer.close();
});
