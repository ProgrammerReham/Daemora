const startCameraBtn = document.getElementById('startCameraBtn');
const simulateBtn = document.getElementById('simulateBtn');
const startSessionBtn = document.getElementById('startSessionBtn');
const pauseSessionBtn = document.getElementById('pauseSessionBtn');
const endSessionBtn = document.getElementById('endSessionBtn');
const saveReflectionBtn = document.getElementById('saveReflectionBtn');
const clearReflectionBtn = document.getElementById('clearReflectionBtn');
const subjectSelect = document.getElementById('subjectSelect');

const cameraVideo = document.getElementById('cameraVideo');
const videoPlaceholder = document.getElementById('videoPlaceholder');
const overlayCanvas = document.getElementById('overlayCanvas');
const cameraStatusText = document.getElementById('cameraStatusText');
const presenceLabel = document.getElementById('presenceLabel');
const directionLabel =
  document.getElementById(
    'directionLabel'
  );
const focusState =
  document.getElementById(
    'focusState'
  );
const companionText = document.getElementById('companionText');
const timerText = document.getElementById('timerText');
const timerProgress = document.getElementById('timerProgress');
const focusText = document.getElementById('focusText');
const focusProgress = document.getElementById('focusProgress');
const timelineList = document.getElementById('timelineList');
const reflectionText = document.getElementById('reflectionText');

let focusSeconds = 0;
let awaySeconds = 0;
let distractedSeconds = 0;
let distractionCount = 0;
let stream = null;
let detector = null;
let detectorReady = false;
let detectionLoopId = 0;
let lastDetectionTick = 0;
let lastFaceSeenAt = 0;
let presenceState = 'camera-off';
let currentFocusState = 'focused';
let sessionActive = false;
let sessionPaused = false;
let totalSeconds = 25 * 60;
let remainingSeconds = totalSeconds;
let intervalId = null;
let demoTick = null;
let demoMode = false;
let timeline = [];

const GRACE_PRESENT_MS = 2000;
const GRACE_AWAY_MS = 5000;


function fmt(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function pushTimeline(label, detail, tone = 'neutral') {
  timeline.unshift({
    label,
    detail,
    tone,
    at: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  });
  timeline = timeline.slice(0, 8);
  renderTimeline();
}

function renderTimeline() {
  if (!timeline.length) {
    timelineList.innerHTML = `
      <div class="timeline-item">
        <div class="timeline-dot"></div>
        <div>
          <span>Ready state</span>
          <p>Start a session to see your study timeline appear here.</p>
        </div>
      </div>`;
    return;
  }

  timelineList.innerHTML = timeline.map(item => `
    <div class="timeline-item">
      <div class="timeline-dot" style="background:${item.tone === 'away' ? '#b8892d' : item.tone === 'good' ? '#5f7468' : '#12243a'}"></div>
      <div>
        <span>${item.at} • ${item.label}</span>
        <p>${item.detail}</p>
      </div>
    </div>
  `).join('');
}

function setCompanion(text) {
  companionText.textContent = text;
}

function setCameraStatus(text) {
  cameraStatusText.textContent = text;
}


function updateMetrics() {
  const elapsed = totalSeconds - remainingSeconds;
  const activePercent = totalSeconds ? Math.max(0, Math.min(100, Math.round((elapsed / totalSeconds) * 100))) : 0;
  const focusPercent = elapsed > 0 ? Math.round((focusSeconds / elapsed) * 100) : 0;

  timerText.textContent = fmt(remainingSeconds);
  timerProgress.style.width = `${activePercent}%`;
  focusText.textContent = sessionActive ? `${focusPercent}%` : '--';
  focusProgress.style.width = `${Math.max(0, focusPercent)}%`;
}

function generateReport() {

  const reportContent =
    document.getElementById(
      'reportContent'
    );

  const total =
    focusSeconds +
    awaySeconds;

  const score =
    total === 0
      ? 0
      : Math.round(
          (focusSeconds / total) * 100
        );

  let note =
    'Good effort today.';

  if (score >= 85) {

    note =
      'Excellent focus session.';

  }

  else if (score >= 70) {

    note =
      'Nice work. You stayed focused most of the time.';
  }

  else {

    note =
      'Several distractions appeared. Tomorrow can be stronger.';
  }

  reportContent.innerHTML = `

    <div class="focus-hero">

  <div class="focus-number">
    ${score}%
  </div>

  <div class="focus-title">
    Focus Score
  </div>

</div>

<div class="report-grid">

      <div class="report-stat">
        <div class="report-label">
          Focus Score
        </div>
        <div class="report-value">
          ${score}%
        </div>
      </div>

      <div class="report-stat">
        <div class="report-label">
          Focused Time
        </div>
        <div class="report-value">
          ${fmt(focusSeconds)}
        </div>
      </div>

      <div class="report-stat">
        <div class="report-label">
          Away Time
        </div>
        <div class="report-value">
          ${fmt(awaySeconds)}
        </div>
      </div>

      <div class="report-stat">
        <div class="report-label">
          Distractions
        </div>
        <div class="report-value">
          ${distractionCount}
        </div>
      </div>

    </div>
    <div class="report-stat">

  <div class="report-label">
    Distracted Time
  </div>

  <div class="report-value">
    ${fmt(distractedSeconds)}
  </div>

</div>

    <p class="report-note">
      ${note}
    </p>

  `;
}


function generateReplay() {

  const replay =
    document.getElementById(
      'replayContent'
    );

  replay.innerHTML =
    timeline
      .slice()
      .reverse()
      .map(item => `

        <div class="replay-event">

          <div class="replay-time">

            ${item.at}

          </div>

          <div>

            <strong class="replay-label">
              ${item.label}
            </strong>

            <p>
              ${item.detail}
            </p>

          </div>

        </div>

      `)
      .join('');
}


function stopLoops() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (demoTick) {
    clearInterval(demoTick);
    demoTick = null;
  }
  if (detectionLoopId) {
    cancelAnimationFrame(detectionLoopId);
    detectionLoopId = 0;
  }
}

function stopCamera() {

  if (!stream) return;

  stream.getTracks().forEach(track => {
    track.stop();
  });

  stream = null;

  cameraVideo.srcObject = null;

  cameraVideo.style.display = 'none';

  videoPlaceholder.style.display = 'flex';

  overlayCanvas.style.display = 'none';

  setCameraStatus(
    'Waiting for camera'
  );

  setPresenceState(
    'camera-off'
  );
}

function tick() {
  if (!sessionActive || sessionPaused) return;
  if (remainingSeconds > 0) remainingSeconds -= 1;
  if (
  currentFocusState === 'focused'
) {

  focusSeconds++;

}

else if (
  currentFocusState === 'distracted'
) {

  distractedSeconds++;

}

else {

  awaySeconds++;

}
  updateMetrics();

  if (remainingSeconds <= 0) {
    finishSession(true);
  }
}

function startTimer() {
  if (intervalId) clearInterval(intervalId);
  intervalId = setInterval(tick, 1000);
}

function beginSession() {
  if (!stream && !demoMode) {
    setCompanion('Open the camera first, then start your study session.');
    return;
  }

  sessionActive = true;
  sessionPaused = false;
  remainingSeconds = 25 * 60;
  totalSeconds = 25 * 60;
  focusSeconds = 0;
  awaySeconds = 0;
  timeline = [];
  renderTimeline();
  reflectionText.value = '';
  reflectionText.disabled = true;
  saveReflectionBtn.disabled = true;
  clearReflectionBtn.disabled = true;
  updateMetrics();
  startTimer();
  pushTimeline('Session started', `${subjectSelect.value} focus session opened.`, 'good');
  setCompanion(`Session started for ${subjectSelect.value}. Stay with it.`);
  if (presenceState === 'camera-off') {
    setPresenceState('present');
  }
}

function pauseSession() {
  if (!sessionActive) return;
  sessionPaused = !sessionPaused;
  setCompanion(sessionPaused ? 'Paused. Take a breath, then continue when ready.' : 'Back on track. Continue your session.');
  pushTimeline(
    sessionPaused ? 'Session paused' : 'Session resumed',
    sessionPaused ? 'Timer paused locally.' : 'Timer resumed.',
    sessionPaused ? 'away' : 'good'
  );
}

function finishSession(auto = false) {
  stopLoops();
  stopCamera();
  sessionActive = false;
  sessionPaused = false;
  demoMode = false;
  updateMetrics();
  reflectionText.disabled = false;
  saveReflectionBtn.disabled = false;
  clearReflectionBtn.disabled = false;
  setCompanion(auto ? 'Session complete. Take a moment to reflect on what changed.' : 'Session ended. Write a quick reflection before you move on.');
  pushTimeline('Session ended', 'Your study block has finished.', 'good');
  generateReport();
  generateReplay();
  presenceLabel.textContent = 'Session finished';
}

function saveReflection() {
  const value = reflectionText.value.trim();
  if (!value) return;
  pushTimeline('Reflection saved', value.slice(0, 120), 'good');
  setCompanion('Reflection saved locally. Good work.');
  reflectionText.value = '';
}

function clearReflection() {
  reflectionText.value = '';
  setCompanion('Reflection cleared.');
}

function drawDetections(detections) {
  const ctx = overlayCanvas.getContext('2d');
  const vw = cameraVideo.videoWidth || 0;
  const vh = cameraVideo.videoHeight || 0;
  if (!vw || !vh) return;

  if (overlayCanvas.width !== vw) overlayCanvas.width = vw;
  if (overlayCanvas.height !== vh) overlayCanvas.height = vh;

  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(184, 137, 45, 0.95)';
  ctx.fillStyle = 'rgba(184, 137, 45, 0.15)';

  for (const detection of detections) {
    const box = detection.boundingBox;
    if (!box) continue;
    ctx.beginPath();
    ctx.roundRect(box.originX, box.originY, box.width, box.height, 18);
    ctx.fill();
    ctx.stroke();
  }
}

function updatePresenceFromDetector(now, hasFace) {
  if (hasFace) {
    lastFaceSeenAt = now;
    setPresenceState('present');
    return;
  }

  const elapsed = now - lastFaceSeenAt;
  if (elapsed <= GRACE_PRESENT_MS) {
    setPresenceState('present');
  } else if (elapsed <= GRACE_AWAY_MS) {
    setPresenceState('possibly-away');
  } else {
    setPresenceState('away');
  }
}

function setPresenceState(nextState) {

  const previous = presenceState;

  if (previous === nextState) return;

  presenceState = nextState;

  if (nextState === 'present') {

    presenceLabel.textContent = 'Present';

    setCompanion(
      "You're focused. Keep going."
    );

    if (previous === 'away' || previous === 'possibly-away') {

      pushTimeline(
        'Face Returned',
        'Student returned to the study area.',
        'good'
      );

    }

  }

  else if (nextState === 'possibly-away') {

    presenceLabel.textContent =
      'Possibly Away';

    setCompanion(
      'Looks like you moved away briefly.'
    );

  }

  else if (nextState === 'away') {

    presenceLabel.textContent =
      'Away';

    setCompanion(
      'Your session is still running.'
    );

    if (previous !== 'away') {

      distractionCount++;

      pushTimeline(
        'Face Lost',
        'No face visible for a while.',
        'away'
      );

    }

  }

  else if (nextState === 'camera-off') {

    presenceLabel.textContent =
      'Camera Off';

  }

  else if (nextState === 'error') {

    presenceLabel.textContent =
      'Error';

  }

}

function getHeadDirection(face) {

  if (!face?.landmarks) {
    return "Center";
  }

  const landmarks =
    face.landmarks;

  const leftEye =
    landmarks[0];

  const rightEye =
    landmarks[1];

  const nose =
    landmarks[2];

  if (
    !leftEye ||
    !rightEye ||
    !nose
  ) {
    return "Center";
  }

  const eyeCenterX =
    (leftEye[0] + rightEye[0]) / 2;

  const diff =
    nose[0] - eyeCenterX;

  if (diff < -8) {
  return "Left";
}

if (diff > 8) {
  return "Right";
}

  return "Center";
}

function updateFocusState(direction){

  if(direction === "Center"){

    focusState.textContent =
  "🟢 Focused";

currentFocusState =
  "focused";

    return;
  }

  if(
    direction === "Left" ||
    direction === "Right"
  ){

    focusState.textContent =
  "🟡 Distracted";

currentFocusState =
  "distracted";

    return;
  }

  focusState.textContent =
  "🔴 Away";

currentFocusState =
  "away";
}

console.log("Detection loop running");
async function startDetectionLoop() {

  if (!detector || !cameraVideo.videoWidth) {
    detectionLoopId = requestAnimationFrame(startDetectionLoop);
    return;
  }

  const now = performance.now();

  if (now - lastDetectionTick < 500) {
    detectionLoopId = requestAnimationFrame(startDetectionLoop);
    return;
  }

  lastDetectionTick = now;

  try {

    const predictions =
      await detector.estimateFaces(
        cameraVideo,
        false
      );



    const hasFace =
      predictions.length > 0;

    if (hasFace) {

  const direction =
    getHeadDirection(
      predictions[0]
    );

  console.log(
  "Direction:",
  direction
);

  directionLabel.textContent =
    `Direction: ${direction}`;
  updateFocusState(direction);
}


if (!hasFace) {

  directionLabel.textContent =
    "Direction: Away";
  updateFocusState("Away");
}

    updatePresenceFromDetector(
      now,
      hasFace
    );

  } catch(error) {

    console.error(error);

  }

  detectionLoopId =
    requestAnimationFrame(startDetectionLoop);
}

async function initFaceDetector() {

  if (detectorReady) return true;

  try {

    setCameraStatus("Loading face detector...");

    detector = await blazeface.load();

    detectorReady = true;

    setCameraStatus("Face detector ready");

    console.log("BlazeFace loaded");

    return true;

  } catch (error) {

    console.error(error);

    setCameraStatus("Detector failed");

    return false;
  }
}

async function startCamera() {
console.log("Camera started");
  try {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' },
      audio: false
    });

    cameraVideo.srcObject = stream;
    cameraVideo.style.display = 'block';
    videoPlaceholder.style.display = 'none';
    overlayCanvas.style.display = 'block';

    await cameraVideo.play();

    setCameraStatus('Camera active');
    presenceLabel.textContent = 'Present • ready to study';
    lastFaceSeenAt = performance.now();
    setPresenceState('present');
    pushTimeline('Camera opened', 'Webcam permission granted locally.', 'good');


    console.log("Initializing detector...");

const ready = await initFaceDetector();

console.log(
  "Detector ready:",
  ready
);
    if (!ready && !demoMode) {
      setPresenceState('camera-off');
    }

    if (!sessionActive) beginSession();
    if (!detectionLoopId) {
      detectionLoopId = requestAnimationFrame(startDetectionLoop);
    }
  } catch (err) {
    console.error(err);
    setCameraStatus('Camera blocked');
    presenceLabel.textContent = 'Camera permission denied';
    setPresenceState('error');
    pushTimeline('Camera denied', 'Permission was blocked or unavailable.', 'away');
  }
}

function startDemoLoop() {
  demoMode = true;
  if (!sessionActive) beginSession();

  if (demoTick) clearInterval(demoTick);

  setCompanion('Demo mode active. The app is simulating presence changes so you can feel the flow.');
  let phase = 0;
  const states = [true, true, false, true, true, false, true];

  demoTick = setInterval(() => {
    if (!sessionActive) return;

    const next = states[phase % states.length];
    phase += 1;

    if (next) {
      lastFaceSeenAt = performance.now();
      setPresenceState('present');
      pushTimeline('Present', 'User returned to the desk.', 'good');
    } else {
      const now = performance.now();
      const since = now - lastFaceSeenAt;
      if (since <= GRACE_PRESENT_MS) setPresenceState('present');
      else if (since <= GRACE_AWAY_MS) setPresenceState('possibly-away');
      else setPresenceState('away');
      pushTimeline('Away detected', 'User left the study frame briefly.', 'away');
    }
  }, 4500);
}

function simulate() {
  startCamera().then(() => startDemoLoop());
}

startCameraBtn.addEventListener('click', startCamera);
simulateBtn.addEventListener('click', simulate);
startSessionBtn.addEventListener('click', beginSession);
pauseSessionBtn.addEventListener('click', pauseSession);
endSessionBtn.addEventListener('click', () => finishSession(false));
saveReflectionBtn.addEventListener('click', saveReflection);
clearReflectionBtn.addEventListener('click', clearReflection);

subjectSelect.addEventListener('change', () => {
  if (sessionActive) {
    setCompanion(`Switched to ${subjectSelect.value}. Continue the session.`);
    pushTimeline('Subject updated', `Session subject changed to ${subjectSelect.value}.`, 'good');
  }
});

updateMetrics();
renderTimeline();
setPresenceState('camera-off');
