export function speech({ say, token, enabled, notice, busy }) {
  const mic = document.getElementById("mic"),
    sound = document.getElementById("voice"),
    lang = document.getElementById("language");
  let active = false,
    audible = false,
    audio,
    stream,
    ctx,
    frame,
    recognizer,
    version = 0,
    processing = false;
  let selected = () => (lang.value === "auto" ? "en" : lang.value);
  const auth = (type) => ({
    "Content-Type": type,
    Authorization: "Bearer " + token(),
  });
  function silence() {
    version++;
    if (audio) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
      audio = null;
    }
    window.speechSynthesis?.cancel();
  }
  function stop() {
    active = false;
    audible = false;
    document.getElementById("soundLabel").textContent = "Sound off";
    sound.setAttribute("aria-pressed", "false");
    silence();
    cancelAnimationFrame(frame);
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
    speechSynthesis.speak(utterance);
  }
  async function speak(text, language) {
    if (!audible) return;
    silence();
    const v = version;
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
  function accept(text) {
    if (!active || busy() || !text.trim()) return;
    silence();
    say(text.trim().replace(/[।.?!]+$/, ""));
  }
  async function listen() {
    active = true;
    mic.setAttribute("aria-pressed", "true");
    mic.classList.add("listening");
    mic.title = "Stop listening";
    if (!audible) sound.click();
    if (!enabled()) {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) throw Error();
      const r = (recognizer = new R());
      r.lang = selected() + "-IN";
      r.continuous = true;
      r.onspeechstart = silence;
      r.onresult = (e) => accept(e.results[e.resultIndex][0].transcript);
      r.onend = () => {
        if (active) stop();
      };
      r.start();
      return;
    }
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (!active) return stop();
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const signal = new Float32Array(1024);
    let chunks = [],
      last = 0,
      start = 0,
      recording = false;
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      if (!active || !ctx) return;
      processing = true;
      try {
        const decoded = await ctx.decodeAudioData(
          await new Blob(chunks).arrayBuffer(),
        );
        const res = await fetch("/api/stt?lang=" + selected(), {
          method: "POST",
          headers: auth("audio/wav"),
          body: wav(decoded.getChannelData(0), decoded.sampleRate),
        });
        if (!res.ok) throw Error();
        const { text } = await res.json();
        accept(text);
      } catch {
        if (active)
          notice("Speech unclear or recognition failed. Please repeat.");
      } finally {
        processing = false;
      }
    };
    function tick(now) {
      if (!active) return;
      frame = requestAnimationFrame(tick);
      if (processing || busy()) return;
      analyser.getFloatTimeDomainData(signal);
      const rms = Math.sqrt(
        signal.reduce((s, n) => s + n * n, 0) / signal.length,
      );
      if (rms > 0.035) {
        last = now;
        if (!recording) {
          silence();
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
    frame = requestAnimationFrame(tick);
  }
  mic.onclick = () =>
    active
      ? stop()
      : listen().catch(() => {
          stop();
          notice(
            "Microphone unavailable. Check permissions or type a request.",
          );
        });
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && active) stop();
  });
  return { speak, silence, stop };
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
