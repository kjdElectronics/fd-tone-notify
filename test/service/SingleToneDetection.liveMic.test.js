require('dotenv').config();
const { expect } = require('chai');
const { DetectionService } = require('../../service/DetectionService');
const { TonesDetectorConfig } = require('../../obj/config/TonesDetectorConfig');
const { tone, noise, render } = require('../helpers/synthAudio');

// The live mic delivers an empty 16-bit word between every real sample (measured on the
// box's mic recordings: every even word is exactly 0). AudioProcessor drops those zeros, and
// long-tone timing comes from buffer arrival time, so a 4 s tone must still measure 4 s.
const SAMPLE_RATE = 44100;
const BUFFER_SEC = 0.1;
const A = 1000;
const B = 1500;

function micLayout(samples) {
    const words = new Float32Array(samples.length * 2);
    for (let i = 0; i < samples.length; i++) words[i * 2 + 1] = samples[i];
    return words;
}

function createLiveHarness() {
    let clockSec = 1000; // arbitrary wall-clock origin
    const detectionService = new DetectionService({
        audioInterface: null,
        sampleRate: SAMPLE_RATE,
        fileMode: false,
        recording: false,
        areNotificationsEnabled: false,
        frequencyScaleFactor: 1,
        silenceAmplitude: 0.05,
    });
    // Drive the live-mic clock from the test instead of waiting in real time
    detectionService._nowSec = () => clockSec;
    detectionService.addToneDetector(new TonesDetectorConfig({
        name: 'Live Long Tone',
        tones: [A],
        matchThreshold: 4,
        tolerancePercent: 0.02,
        isRecordingEnabled: false,
    }));
    const harness = {
        detections: [],
        detectionService,
        async feed(segments) {
            const samples = render(segments, SAMPLE_RATE);
            const per = Math.round(BUFFER_SEC * SAMPLE_RATE);
            for (let start = 0; start < samples.length; start += per) {
                const buffer = micLayout(samples.subarray(start, Math.min(start + per, samples.length)));
                clockSec += BUFFER_SEC; // buffer arrives one buffer-length after the previous one
                detectionService.__processData(buffer);
            }
            await new Promise(resolve => setTimeout(resolve, 0));
        },
    };
    detectionService.on('toneDetected', () => harness.detections.push(clockSec));
    return harness;
}

describe('Single long-tone detection on the live mic layout', function () {
    this.timeout(20000);
    let harness;

    afterEach(() => harness && harness.detectionService.dispose());

    it('fires on a 4.5 s tone', async function () {
        harness = createLiveHarness();
        await harness.feed([tone(A, 4.5)]);
        expect(harness.detections).to.have.length(1);
    });

    it('does not fire on a 3.5 s tone (the empty words must not double the time)', async function () {
        harness = createLiveHarness();
        await harness.feed([tone(A, 3.5), noise(1)]);
        expect(harness.detections).to.have.length(0);
    });

    it('does not fire on 3 s A, 1 s B, 3 s A', async function () {
        harness = createLiveHarness();
        await harness.feed([tone(A, 3), tone(B, 1), tone(A, 3)]);
        expect(harness.detections).to.have.length(0);
    });

    it('does not fire on 3 s A, 1 s quiet room, 3 s A', async function () {
        harness = createLiveHarness();
        await harness.feed([tone(A, 3), noise(1), tone(A, 3)]);
        expect(harness.detections).to.have.length(0);
    });
});
