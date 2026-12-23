import { voiceMode, voiceEnergy } from "../ui/experience.jsx";
export function speech({ say, token, enabled, notice, busy }) {
  const mic = document.getElementById("mic"),
    sound = document.getElementById("voice"),
    lang = document.getElementById("language");
  let active = false,
    audible = false,
    audio,
    stream,
    ctx,
    meter,
    recognizer,
    version = 0,
    processing = false;
  const stage = document.getElementById("voiceStage"),
    state = document.getElementById("voiceState");
  let output,
    outputSamples,
    responding = false,
    session = 0;
  function phase(label) {
    if (active && state.textContent !== label) state.textContent = label;
  }
  let sampleAt = 0;
  function level(volume, reset = false) {
    const now = performance.now();
    const dt = Math.min(100, now - sampleAt);
    sampleAt = now;
    // Map a speech range of -48 to -12 dBFS to a 0–1 envelope.
    const target = Math.max(
      0,
      Math.min(1, (20 * Math.log10(Math.max(volume, 0.00001)) + 48) / 36),
    );
    const previous = voiceEnergy.current;
    const tau = target > previous ? 42 : 180;
    voiceEnergy.current = reset
      ? 0
      : previous + (target - previous) * (1 - Math.exp(-dt / tau));
    stage.style.setProperty("--level", voiceEnergy.current.toFixed(3));
  }
  function finished() {
    responding = false;
    output?.disconnect();
    output = null;
    phase("Listening");
    level(0);
  }
  let selected = () => (lang.value === "auto" ? "en" : lang.value);
  const auth = (type) => ({
    "Content-Type": type,
    Authorization: "Bearer " + token(),
  });
  function silence() {
    version++;
    finished();
    if (audio) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
      audio = null;
    }
    window.speechSynthesis?.cancel();
  }
  function stop() {
    session++;
    active = false;
    level(0, true);
    voiceMode(false);
    document.getElementById("voiceHint").textContent =
      "Speak naturally. You can interrupt at any time.";
    audible = false;
    document.getElementById("soundLabel").textContent = "Sound off";
    sound.setAttribute("aria-pressed", "false");
    silence();
    clearInterval(meter);
    processing = false;
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close();
    ctx = null;
    recognizer?.abort();
    mic.classList.remove("listening");
    mic.setAttribute("aria-pressed", "false");
    mic.title = "Start voice conversation";
  }
  function fallback(text, language) {
    if (!window.speechSynthesis) return notice("Speech unavailable.");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language + "-IN";
    utterance.onstart = () => phase("Speaking");
    utterance.onend = finished;
    speechSynthesis.speak(utterance);
  }
  async function speak(text, language) {
    if (!audible) return;
    silence();
    const v = version;
    responding = true;
    phase("Preparing reply…");
    if (!enabled()) return fallback(text, language);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: auth("application/json"),
        body: JSON.stringify({ text: text.slice(0, 1400), lang: language }),
      });
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (v !== version) return;
      audio = new Audio(URL.createObjectURL(blob));
      if (active && ctx && ctx.state === "running") {
        const source = ctx.createMediaElementSource(audio);
        output = ctx.createAnalyser();
        output.fftSize = 512;
        outputSamples = new Float32Array(output.fftSize);
        source.connect(output).connect(ctx.destination);
      }
      audio.onended = () => {
        if (v === version) finished();
      };
      audio.onplaying = () => {
        if (v === version) phase("Speaking");
      };
      await audio.play();
    } catch {
      if (v === version) fallback(text, language);
    }
  }
  sound.onclick = () => {
    audible = !audible;
    document.getElementById("soundLabel").textContent = audible
      ? "Sound on"
      : "Sound off";
    sound.setAttribute("aria-pressed", String(audible));
    if (!audible) silence();
  };
  async function accept(text) {
    if (!active || busy() || !text.trim()) return;
    silence();
    phase("Thinking…");
    await say(text.trim().replace(/[।.?!]+$/, ""));
    if (!responding) phase("Listening");
  }
  async function listen() {
    const id = ++session;
    active = true;
    voiceMode(true);
    phase("Starting voice…");
    mic.setAttribute("aria-pressed", "true");
    mic.classList.add("listening");
    mic.title = "Stop listening";
    if (!audible) sound.click();
    const nativeRecognition = !enabled();
    if (
      nativeRecognition &&
      !(window.SpeechRecognition || window.webkitSpeechRecognition)
    )
      throw Error();
    const granted = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (!active || id !== session)
      return granted.getTracks().forEach((track) => track.stop());
    stream = granted;
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.resume();
    if (id !== session) return;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const signal = new Float32Array(analyser.fftSize);
    if (nativeRecognition) {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) throw Error();
      const r = (recognizer = new R());
      r.lang = selected() + "-IN";
      r.continuous = true;
      r.onspeechstart = silence;
      r.onstart = () => phase("Listening");
      r.onresult = (e) =>
        id === session && accept(e.results[e.resultIndex][0].transcript);
      r.onend = () => {
        if (active && id === session) stop();
      };
      r.start();
      meter = setInterval(tick, 32);
      return;
    }
    phase("Listening");
    let chunks = [],
      last = 0,
      start = 0,
      recording = false;
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      if (!active || !ctx || id !== session) return;
      phase("Transcribing…");
      processing = true;
      try {
        const decoded = await ctx.decodeAudioData(
          await new Blob(chunks).arrayBuffer(),
        );
        if (!active || id !== session) return;
        const res = await fetch("/api/stt?lang=" + selected(), {
          method: "POST",
          headers: auth("audio/wav"),
          body: wav(decoded.getChannelData(0), decoded.sampleRate),
        });
        if (!res.ok) throw Error();
        const { text } = await res.json();
        if (id === session) {
          if (text.trim()) await accept(text);
          else phase("Listening");
        }
      } catch {
        if (active && id === session) {
          phase("Listening");
          notice("Speech unclear or recognition failed. Please repeat.");
        }
      } finally {
        if (id === session) processing = false;
      }
    };
    // Sample audio independently of expensive WebGL frames.
    function tick() {
      const now = performance.now();
      if (!active || id !== session) return;
      if ((processing || busy()) && !output) {
        level(0);
        return;
      }
      analyser.getFloatTimeDomainData(signal);
      const rms = Math.sqrt(
        signal.reduce((s, n) => s + n * n, 0) / signal.length,
      );
      if (output) {
        output.getFloatTimeDomainData(outputSamples);
        level(
          Math.sqrt(
            outputSamples.reduce((s, n) => s + n * n, 0) / outputSamples.length,
          ),
        );
      } else level(rms);
      if (nativeRecognition || processing || busy()) return;
      if (rms > 0.035) {
        last = now;
        if (!recording) {
          silence();
          phase("Listening…");
          recording = true;
          chunks = [];
          start = now;
          recorder.start();
        }
      }
      if (recording && (now - last > 850 || now - start > 14500)) {
        recording = false;
        recorder.stop();
      }
    }
    meter = setInterval(tick, 32);
  }
  mic.onclick = async () => {
    if (active) return stop();
    const attempt = session + 1;
    try {
      await listen();
    } catch {
      if (session !== attempt) return;
      stop();
      voiceMode(true);
      state.textContent = "Microphone unavailable";
      document.getElementById("voiceHint").textContent =
        "Allow microphone access, then tap the mic to retry.";
    }
  };
  window.addEventListener("pagehide", stop);
  document.getElementById("endVoice").onclick = stop;
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !stage.hidden) stop();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && active) stop();
  });
  return {
    speak,
    silence,
    stop,
    dismissFailure: () => {
      if (!active && !stage.hidden) stop();
    },
  };
}
function wav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2),
    view = new DataView(buffer);
  const write = (i, s) =>
    [...s].forEach((c, j) => view.setUint8(i + j, c.charCodeAt(0)));
  write(0, "RIFF");
  write(8, "WAVEfmt ");
  write(36, "data");
  for (const [i, n] of [
    [4, buffer.byteLength - 8],
    [16, 16],
    [24, rate],
    [28, rate * 2],
    [40, samples.length * 2],
  ])
    view.setUint32(i, n, true);
  for (const [i, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    view.setUint16(i, n, true);
  samples.forEach((n, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, n)) * 32767, true),
  );
  return buffer;
}
