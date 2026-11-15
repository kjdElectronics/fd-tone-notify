require('dotenv').config();
const { expect } = require('chai');
const { tone, noise, digitalSilence, createHarness } = require('../helpers/synthAudio');

// A department that pages with one 1000 Hz tone held for 4 seconds.
// matchThreshold is 4 because a single-tone detector reads it as seconds.
const A = 1000;
const B = 1500; // a different tone well outside A's ±2% band
const THRESHOLD_SEC = 4;

describe('Single long-tone detection (4 s at 1000 Hz)', function () {
    this.timeout(20000);
    let harness;

    afterEach(() => harness && harness.dispose());

    describe('fires', function () {
        it('on a clean tone held past the threshold', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 4.5)]);
            expect(harness.detections).to.have.length(1);
        });

        it('at about 4 s into the tone, not when the tone ends', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([noise(1), tone(A, 8)]);
            expect(harness.detections).to.have.length(1);
            // 1 s lead-in + 4 s of tone; allow one slice and pitch-detector warm-up
            expect(harness.detections[0].atSec).to.be.within(5.0, 5.3);
        });

        it('through a brief pitch dropout inside the tone', async function () {
            // Low-bitrate Rdio audio drops individual pitch frames even on a clean page.
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 2), noise(0.05), tone(A, 2.5)]);
            expect(harness.detections).to.have.length(1);
        });

        it('when the tone is slightly off-frequency but inside tolerance', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC, tolerancePercent: 0.02 });
            await harness.feed([tone(1015, 4.5)]); // +1.5%
            expect(harness.detections).to.have.length(1);
        });

        it('after other traffic, once a full 4 s tone arrives', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 2), tone(B, 1), tone(A, 4.5)]);
            expect(harness.detections).to.have.length(1);
        });
    });

    describe('does not fire', function () {
        it('on 2 s A, 1 s B, 2 s A (4 s of A in total, never 4 s in a row)', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 2), tone(B, 1), tone(A, 2)]);
            expect(harness.detections).to.have.length(0);
        });

        // 2 + 2 lands exactly on the threshold, so the cases below use 3 + 3: well over 4 s
        // of A in total, but never more than 3 s in a row.
        it('on 3 s A, 1 s B, 3 s A', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 3), tone(B, 1), tone(A, 3)]);
            expect(harness.detections).to.have.length(0);
        });

        it('on 3 s A, 1 s quiet noise, 3 s A', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 3), noise(1), tone(A, 3)]);
            expect(harness.detections).to.have.length(0);
        });

        it('on 3 s A, 1 s digital silence, 3 s A', async function () {
            // Exact zeros. AudioProcessor.chunkAudioData currently discards zero samples,
            // so an audio clock built on its chunks never sees this gap at all.
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 3), digitalSilence(1), tone(A, 3)]);
            expect(harness.detections).to.have.length(0);
        });

        it('on 3.5 s A, 0.5 s B, 3.5 s A (gap just long enough to break the run)', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 3.5), tone(B, 0.5), tone(A, 3.5)]);
            expect(harness.detections).to.have.length(0);
        });

        it('on scattered 1 s bursts of A spread through other traffic', async function () {
            // 6 s of A in total over 11 s, the pattern voice traffic near 1000 Hz can produce
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([
                tone(A, 1), tone(B, 1), tone(A, 1), tone(B, 1), tone(A, 1), tone(B, 1),
                tone(A, 1), tone(B, 1), tone(A, 1), tone(B, 1), tone(A, 1),
            ]);
            expect(harness.detections).to.have.length(0);
        });

        it('on a tone that stops just short of the threshold', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 3.5), noise(1)]);
            expect(harness.detections).to.have.length(0);
        });

        it('on a tone outside tolerance', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC, tolerancePercent: 0.02 });
            await harness.feed([tone(1050, 5)]); // +5%
            expect(harness.detections).to.have.length(0);
        });

        it('on a short two-tone page that happens to start with A', async function () {
            // A conventional 1 s + 1 s two-tone page must not satisfy a 4 s single-tone detector
            harness = createHarness({ matchThreshold: THRESHOLD_SEC });
            await harness.feed([tone(A, 1), tone(B, 1), noise(1)]);
            expect(harness.detections).to.have.length(0);
        });
    });

    describe('fires once per tone', function () {
        it('on a 10 s held tone, even after the lockout has expired', async function () {
            // Lockout 0 and real-time pacing, so only the detector itself can prevent a second
            // alert. One held tone is one page.
            harness = createHarness({ matchThreshold: THRESHOLD_SEC, lockoutTimeoutMs: 0 });
            await harness.feed([tone(A, 10)], { delayMs: 2 });
            expect(harness.detections).to.have.length(1);
        });

        it('twice for two separate tones with a gap between them', async function () {
            harness = createHarness({ matchThreshold: THRESHOLD_SEC, lockoutTimeoutMs: 0 });
            await harness.feed([tone(A, 4.5), noise(2), tone(A, 4.5)], { delayMs: 2 });
            expect(harness.detections).to.have.length(2);
        });

        it('not again from the tail of a tone that already fired', async function () {
            // 4.5 s tone fires at 4 s. The 0.5 s tail plus a later 3.5 s tone must not add up
            // to a second detection.
            harness = createHarness({ matchThreshold: THRESHOLD_SEC, lockoutTimeoutMs: 0 });
            await harness.feed([tone(A, 4.5), noise(2), tone(A, 3.5), noise(1)], { delayMs: 2 });
            expect(harness.detections).to.have.length(1);
        });
    });
});
