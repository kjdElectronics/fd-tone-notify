const { expect } = require('chai');
const { AudioProcessor } = require('../../obj/AudioProcessor');

describe('AudioProcessor', function() {
    describe('chunkAudioData', function() {
        it('does not silently drop samples when a single call exceeds the internal buffer cap', function() {
            const processor = new AudioProcessor({ sampleRate: 44100, silenceAmplitude: 0.05, frequencyScaleFactor: 1 });

            // SAMPLE_SIZE is 200, the internal overflow cap is 2000 - feed more
            // than the cap in a single call, as happens when a whole decoded
            // audio file (or a large mic read) is processed in one shot.
            const sampleCount = 4400; // cleanly divisible by 200, well over the 2000 cap
            const decodedData = new Array(sampleCount);
            for (let i = 0; i < sampleCount; i++) {
                // Avoid exact zero, which chunkAudioData filters out
                decodedData[i] = 0.1 + (i % 50) * 0.001;
            }

            const chunks = processor.chunkAudioData(decodedData);
            const totalSamplesReturned = chunks.reduce((sum, chunk) => sum + chunk.length, 0);

            expect(totalSamplesReturned).to.equal(sampleCount);
        });

        describe('frame timing', function() {
            const newProcessor = () => new AudioProcessor({ sampleRate: 1000, silenceAmplitude: 0.05, frequencyScaleFactor: 1 });
            const filled = (n, value = 0.3) => new Array(n).fill(value);

            it('stamps each frame with the audio time of its last sample', function() {
                const processor = newProcessor();
                // 400 samples over 0.4 s -> two 200-sample frames ending at 0.2 s and 0.4 s
                const chunks = processor.chunkAudioData(filled(400), { startSec: 0, durationSec: 0.4 });
                expect(chunks.map(c => c.endSec)).to.deep.equal([0.2, 0.4]);
            });

            it('keeps time moving across dropped zeros', function() {
                const processor = newProcessor();
                // 100 samples, 1 s of digital silence, 100 samples: one frame, ending after the silence
                const data = [...filled(100), ...filled(1000, 0), ...filled(100)];
                const chunks = processor.chunkAudioData(data, { startSec: 0, durationSec: 1.2 });
                expect(chunks).to.have.length(1);
                expect(chunks[0].endSec).to.be.closeTo(1.2, 1e-9);
            });

            it('carries leftover samples into the next call with their original times', function() {
                const processor = newProcessor();
                expect(processor.chunkAudioData(filled(150), { startSec: 0, durationSec: 0.15 })).to.have.length(0);
                const chunks = processor.chunkAudioData(filled(150), { startSec: 0.15, durationSec: 0.15 });
                expect(chunks).to.have.length(1);
                expect(chunks[0].endSec).to.be.closeTo(0.2, 1e-9);
            });

            it('removes the mic\'s empty words without doubling time', function() {
                const processor = newProcessor();
                // 400 words over 0.2 s, every other word empty -> 200 real samples, one frame at 0.2 s
                const words = [];
                for (let i = 0; i < 200; i++) words.push(0, 0.3);
                const chunks = processor.chunkAudioData(words, { startSec: 0, durationSec: 0.2 });
                expect(chunks).to.have.length(1);
                expect(chunks[0].endSec).to.be.closeTo(0.2, 1e-9);
            });

            it('leaves endSec as NaN when no timing is given', function() {
                const processor = newProcessor();
                const chunks = processor.chunkAudioData(filled(200));
                expect(chunks[0].endSec).to.be.NaN;
            });
        });
    });
});
