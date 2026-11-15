require('dotenv').config();
const { expect } = require('chai');
const { tone, createHarness } = require('../helpers/synthAudio');

// Rdio calls arrive at whatever rate the scanner recorded (often 8 or 16 kHz) while the
// live mic runs at 44.1 kHz. A 4 s threshold must mean 4 s of audio at every rate.
const A = 1000;
const B = 1500;
const RATES = [8000, 16000, 22050, 44100];

describe('Single long-tone detection across sample rates', function () {
    this.timeout(20000);
    let harness;

    afterEach(() => harness && harness.dispose());

    RATES.forEach(sampleRate => {
        describe(`${sampleRate} Hz audio`, function () {
            it('fires on a 4.5 s tone', async function () {
                harness = createHarness({ matchThreshold: 4, sampleRate });
                await harness.feed([tone(A, 4.5)]);
                expect(harness.detections).to.have.length(1);
            });

            it('does not fire on a 3.5 s tone', async function () {
                harness = createHarness({ matchThreshold: 4, sampleRate });
                await harness.feed([tone(A, 3.5)]);
                expect(harness.detections).to.have.length(0);
            });

            it('does not fire on 2 s A, 1 s B, 2 s A', async function () {
                harness = createHarness({ matchThreshold: 4, sampleRate });
                await harness.feed([tone(A, 2), tone(B, 1), tone(A, 2)]);
                expect(harness.detections).to.have.length(0);
            });

            it('does not fire on 3 s A, 1 s B, 3 s A', async function () {
                harness = createHarness({ matchThreshold: 4, sampleRate });
                await harness.feed([tone(A, 3), tone(B, 1), tone(A, 3)]);
                expect(harness.detections).to.have.length(0);
            });
        });
    });
});
