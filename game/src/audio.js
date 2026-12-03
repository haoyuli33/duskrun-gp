// All sound is synthesised with WebAudio: no audio files, no network. The engine is two
// detuned oscillators through a low-pass filter, its pitch following the player's speed;
// the skid is looped filtered noise, and the lights, the lap and the finish are beeps.
// Everything is guarded: with no user gesture yet the context stays suspended, and a
// failure to start audio never stops the game.

export function createAudio() {
  const audio = {
    context: null,
    master: null,
    engineOscA: null,
    engineOscB: null,
    engineFilter: null,
    engineGain: null,
    skidSource: null,
    skidGain: null,
    skidFilter: null,
    muted: false,
    ready: false,
  };

  /** Call from a user gesture (key or click): builds the graph once, then resumes it. */
  function ensure() {
    if (audio.ready) {
      if (audio.context.state === 'suspended') audio.context.resume().catch(() => {});
      return audio.ready;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      const ctx = new Ctx();
      audio.context = ctx;
      audio.master = ctx.createGain();
      audio.master.gain.value = audio.muted ? 0 : 0.5;
      audio.master.connect(ctx.destination);

      audio.engineOscA = ctx.createOscillator();
      audio.engineOscA.type = 'sawtooth';
      audio.engineOscB = ctx.createOscillator();
      audio.engineOscB.type = 'square';
      audio.engineFilter = ctx.createBiquadFilter();
      audio.engineFilter.type = 'lowpass';
      audio.engineFilter.frequency.value = 900;
      audio.engineGain = ctx.createGain();
      audio.engineGain.gain.value = 0;
      audio.engineOscA.connect(audio.engineFilter);
      audio.engineOscB.connect(audio.engineFilter);
      audio.engineFilter.connect(audio.engineGain);
      audio.engineGain.connect(audio.master);
      audio.engineOscA.start();
      audio.engineOscB.start();

      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      audio.skidSource = ctx.createBufferSource();
      audio.skidSource.buffer = noise;
      audio.skidSource.loop = true;
      audio.skidFilter = ctx.createBiquadFilter();
      audio.skidFilter.type = 'bandpass';
      audio.skidFilter.frequency.value = 900;
      audio.skidGain = ctx.createGain();
      audio.skidGain.gain.value = 0;
      audio.skidSource.connect(audio.skidFilter);
      audio.skidFilter.connect(audio.skidGain);
      audio.skidGain.connect(audio.master);
      audio.skidSource.start();

      audio.ready = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch {
      return false;
    }
    return audio.ready;
  }

  function beep(freq, seconds, when = 0, type = 'sine', volume = 0.35) {
    if (!audio.ready || audio.muted) return;
    try {
      const ctx = audio.context;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      const t = ctx.currentTime + when;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      osc.connect(gain);
      gain.connect(audio.master);
      osc.start(t);
      osc.stop(t + seconds + 0.05);
    } catch {
      // A beep is never worth crashing the race over.
    }
  }

  return {
    ensure,
    get muted() {
      return audio.muted;
    },
    toggleMute() {
      audio.muted = !audio.muted;
      if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
      return audio.muted;
    },
    /** Engine hum follows the player's speed; call every frame while racing. */
    engine(speed, throttle, racing) {
      if (!audio.ready || audio.muted) return;
      try {
        const rpm = 55 + Math.abs(speed) * 0.62 + (throttle > 0 ? 14 : 0);
        audio.engineOscA.frequency.setTargetAtTime(rpm, audio.context.currentTime, 0.05);
        audio.engineOscB.frequency.setTargetAtTime(rpm * 1.494, audio.context.currentTime, 0.05);
        audio.engineFilter.frequency.setTargetAtTime(500 + Math.abs(speed) * 2.4, audio.context.currentTime, 0.08);
        audio.engineGain.gain.setTargetAtTime(racing ? 0.055 + Math.abs(speed) * 0.00012 : 0, audio.context.currentTime, 0.1);
      } catch {
        // Ignore audio glitches.
      }
    },
    skid(on) {
      if (!audio.ready) return;
      try {
        audio.skidGain.gain.setTargetAtTime(on && !audio.muted ? 0.09 : 0, audio.context.currentTime, 0.05);
      } catch {
        // Ignore audio glitches.
      }
    },
    light() {
      beep(660, 0.16, 0, 'square', 0.22);
    },
    go() {
      beep(990, 0.4, 0, 'square', 0.3);
    },
    lap() {
      beep(880, 0.12, 0, 'sine', 0.3);
      beep(1174, 0.18, 0.12, 'sine', 0.3);
    },
    bump() {
      beep(140, 0.14, 0, 'triangle', 0.4);
    },
    finish() {
      [523, 659, 784, 1046].forEach((freq, i) => beep(freq, 0.28, i * 0.14, 'triangle', 0.32));
    },
  };
}
