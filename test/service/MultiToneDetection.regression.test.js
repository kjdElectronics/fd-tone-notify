require('dotenv').config();
const { expect } = require('chai');
const { tone, noise, createHarness } = require('../helpers/synthAudio');

// Guards against the single-tone work leaking into two-tone detectors, where
// matchThreshold must stay a count of matching pitch frames.
describe('Two-tone detection is unchanged by single-tone support', function () {
    this.timeout(20000);
    let harness;

    afterEach(() => harness && harness.dispose());

    it('fires on a standard 1 s + 1 s two-tone page', async function () {
        harness = createHarness({ tones: [1000, 1500], matchThreshold: 6 });
        await harness.feed([tone(1000, 1), tone(1500, 1), noise(1)]);
        expect(harness.detections).to.have.length(1);
    });

    it('fires on short tones well under a second each', async function () {
        // With matchThreshold 6 meaning frames, 0.3 s per tone is plenty. If 6 were read
        // as seconds this would never fire.
        harness = createHarness({ tones: [1000, 1500], matchThreshold: 6 });
        await harness.feed([tone(1000, 0.3), tone(1500, 0.3), noise(1)]);
        expect(harness.detections).to.have.length(1);
    });

    it('does not fire when the tones arrive in the wrong order', async function () {
        harness = createHarness({ tones: [1000, 1500], matchThreshold: 6 });
        await harness.feed([tone(1500, 1), tone(1000, 1), noise(1)]);
        expect(harness.detections).to.have.length(0);
    });
});
