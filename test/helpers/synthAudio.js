// Synthesized audio for single-tone detection tests. Builds sample arrays from
// labelled segments and feeds them through DetectionService in fixed slices, the
// same way AudioFileService feeds Rdio calls and file uploads.
const { DetectionService } = require('../../service/DetectionService');
const { TonesDetectorConfig } = require('../../obj/config/TonesDetectorConfig');

const DEFAULT_SAMPLE_RATE = 44100;

/** Sine wave at freqHz. Amplitude 0.5 is well above the 0.05 silence threshold. */
function tone(freqHz, seconds, { amplitude = 0.5 } = {}) {
    return { kind: 'tone', freqHz, seconds, amplitude };
}

/** Low-level noise below the silence threshold: a squelch tail or quiet room, not digital zero. */
function noise(seconds, { amplitude = 0.01 } = {}) {
    return { kind: 'noise', seconds, amplitude };
}

/** Exact zeros, as decoders produce for true digital silence. */
function digitalSilence(seconds) {
    return { kind: 'silence', seconds };
}

function render(segments, sampleRate = DEFAULT_SAMPLE_RATE) {
    const total = segments.reduce((n, s) => n + Math.round(s.seconds * sampleRate), 0);
    const out = new Float32Array(total);
    let i = 0;
    let phase = 0;
    // Deterministic noise so failures reproduce
    let seed = 12345;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

    for (const s of segments) {
        const n = Math.round(s.seconds * sampleRate);
        for (let k = 0; k < n; k++, i++) {
            if (s.kind === 'tone') {
                phase += (2 * Math.PI * s.freqHz) / sampleRate;
                out[i] = s.amplitude * Math.sin(phase);
            } else if (s.kind === 'noise') {
                out[i] = s.amplitude * (rand() * 2 - 1);
            } else {
                out[i] = 0;
            }
        }
    }
    return out;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Build a file-mode DetectionService with one detector and collect its detections.
 * `positionSec` on the result is the audio time at the end of the slice being processed,
 * so a detection records how far into the audio it fired.
 */
function createHarness({
    tones = [1000],
    matchThreshold = 4,
    tolerancePercent = 0.02,
    lockoutTimeoutMs = 7000,
    resetTimeoutMs = 5000,
    sampleRate = DEFAULT_SAMPLE_RATE,
} = {}) {
    const detectionService = new DetectionService({
        audioInterface: null,
        sampleRate,
        fileMode: true,
        recording: false,
        areNotificationsEnabled: false,
        frequencyScaleFactor: 1,
        silenceAmplitude: 0.05,
    });
    detectionService.addToneDetector(new TonesDetectorConfig({
        name: 'Test Long Tone',
        tones,
        matchThreshold,
        tolerancePercent,
        lockoutTimeoutMs,
        resetTimeoutMs,
        isRecordingEnabled: false,
    }));

    const harness = {
        detectionService,
        sampleRate,
        positionSec: 0,
        detections: [],
        /**
         * Feed segments in sliceSec pieces. delayMs > 0 yields to the event loop between
         * slices so wall-clock timers (lockout, reset) can expire mid-audio, as they do
         * when the live mic delivers audio in real time.
         */
        async feed(segments, { sliceSec = 0.1, delayMs = 0 } = {}) {
            const samples = render(segments, sampleRate);
            const sliceLen = Math.round(sliceSec * sampleRate);
            for (let start = 0; start < samples.length; start += sliceLen) {
                const slice = samples.subarray(start, Math.min(start + sliceLen, samples.length));
                harness.positionSec += slice.length / sampleRate;
                detectionService.__processData(slice, sampleRate);
                if (delayMs > 0) await sleep(delayMs);
            }
            // Let the async toneDetected handler finish emitting
            await sleep(0);
            await detectionService.waitForProcessingToComplete();
        },
        dispose() {
            detectionService.dispose();
        },
    };

    detectionService.on('toneDetected', () => {
        harness.detections.push({ atSec: harness.positionSec });
    });

    return harness;
}

module.exports = { tone, noise, digitalSilence, render, createHarness, sleep, DEFAULT_SAMPLE_RATE };
