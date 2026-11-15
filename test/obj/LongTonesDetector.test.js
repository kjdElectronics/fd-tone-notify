require('dotenv').config();
const { expect } = require('chai');
const { TonesDetector } = require('../../obj/TonesDetector');
const { LongTonesDetector, MAX_GAP_SEC } = require('../../obj/LongTonesDetector');
const { TonesDetectorConfig } = require('../../obj/config/TonesDetectorConfig');
const { DetectionService } = require('../../service/DetectionService');

const FRAME_SEC = 0.005;

const config = (overrides = {}) => new TonesDetectorConfig({
    name: 'Single', tones: [1000], tolerancePercent: 0.02, matchThreshold: 2, ...overrides
});

/** Feed `seconds` of frames at `pitch` through processFrame, starting at `fromSec`. */
function run(detector, pitch, fromSec, seconds) {
    let detections = 0;
    let t = fromSec;
    const end = fromSec + seconds;
    while (t < end - 1e-9) {
        t += FRAME_SEC;
        if (detector.processFrame({ pitch, audioTimeSec: t }).detected) detections++;
    }
    return { endSec: t, detections };
}

describe('LongTonesDetector', function () {
    describe('matching (processFrame, 2 s threshold)', function () {
        it('uses a 0.25 s gap tolerance', function () {
            expect(MAX_GAP_SEC).to.equal(0.25);
            expect(new LongTonesDetector(config()).maxGapSec).to.equal(0.25);
        });

        it('fires once the tone has been held for matchThreshold seconds', function () {
            const d = new LongTonesDetector(config());
            expect(run(d, 1000, 0, 1.9).detections).to.equal(0);
            expect(run(d, 1000, 1.9, 0.2).detections).to.equal(1);
        });

        it('fires once per run, however long the tone is held', function () {
            const d = new LongTonesDetector(config());
            expect(run(d, 1000, 0, 10).detections).to.equal(1);
        });

        it('bridges a gap of up to 0.25 s', function () {
            const d = new LongTonesDetector(config());
            let { endSec } = run(d, 1000, 0, 1);
            ({ endSec } = run(d, 0, endSec, 0.2));
            expect(run(d, 1000, endSec, 1.1).detections).to.equal(1);
        });

        it('starts a new run after a gap longer than 0.25 s', function () {
            const d = new LongTonesDetector(config());
            let { endSec } = run(d, 1000, 0, 1.5);
            ({ endSec } = run(d, 0, endSec, 0.3));
            expect(run(d, 1000, endSec, 1.5).detections).to.equal(0);
            expect(d.runLengthSec).to.be.below(2);
        });

        it('treats a jump in audio time as a gap, even with no frames in between', function () {
            // Digital silence produces no frames at all; only the clock moves.
            const d = new LongTonesDetector(config());
            run(d, 1000, 0, 1.5);
            expect(run(d, 1000, 2.5, 1.5).detections).to.equal(0);
        });

        it('re-arms after the tone stops, so the next tone can fire', function () {
            const d = new LongTonesDetector(config());
            let { endSec, detections } = run(d, 1000, 0, 3);
            expect(detections).to.equal(1);
            ({ endSec } = run(d, 0, endSec, 1));
            expect(run(d, 1000, endSec, 2.5).detections).to.equal(1);
        });

        it('ignores pitches outside tolerance', function () {
            const d = new LongTonesDetector(config());
            expect(run(d, 1030, 0, 5).detections).to.equal(0); // +3% with a 2% tolerance
            expect(d.runLengthSec).to.equal(0);
        });

        it('reports the average matched pitch of the current run', function () {
            const d = new LongTonesDetector(config());
            d.processFrame({ pitch: 990, audioTimeSec: 0.01 });
            d.processFrame({ pitch: 1010, audioTimeSec: 0.02 });
            expect(d.matchAverages).to.deep.equal([1000]);
        });

        it('throws when a frame has no audio time', function () {
            const d = new LongTonesDetector(config());
            expect(() => d.processFrame({ pitch: 1000 })).to.throw(/needs an audio time/);
            expect(() => d.processFrame({ pitch: 1000, audioTimeSec: NaN })).to.throw(/needs an audio time/);
        });
    });

    describe('as a TonesDetector', function () {
        it('is a TonesDetector with no frame-count detectors', function () {
            const d = new LongTonesDetector(config());
            expect(d).instanceOf(TonesDetector);
            expect(d.isLongTone).to.be.true;
            expect(d._detectors).to.have.length(0);
        });

        it("emits toneDetected once with the run's average pitch", function () {
            const d = new LongTonesDetector(config({ lockoutTimeoutMs: 0 }));
            const events = [];
            d.on('toneDetected', e => events.push(e));
            for (let t = 0.005; t <= 3; t += 0.005)
                d.processValues({ pitchValues: [1000], raw: [0.5], audioTimeSec: t });
            expect(events).to.have.length(1);
            expect(events[0].matchAverages).to.deep.equal([1000]);
            d.dispose();
        });

        it('rejects a config with more than one tone', function () {
            expect(() => new LongTonesDetector(config({ tones: [1000, 1500] }))).to.throw(/exactly one tone/);
        });

        it('leaves the base TonesDetector unchanged: one tone there is still a frame count', function () {
            const d = new TonesDetector(config());
            expect(d.isLongTone).to.be.false;
            expect(d._detectors).to.have.length(1);
        });
    });
});

describe('DetectionService choosing a detector', function () {
    let service;
    const create = (options = {}) => new DetectionService({
        audioInterface: null, sampleRate: 44100, fileMode: true, recording: false,
        areNotificationsEnabled: false, ...options,
    });

    afterEach(() => service && service.dispose());

    it('uses LongTonesDetector for a single tone by default', function () {
        service = create();
        expect(service.addToneDetector(config())).instanceOf(LongTonesDetector);
    });

    it('uses TonesDetector for two or more tones', function () {
        service = create();
        const detector = service.addToneDetector(config({ tones: [1000, 1500] }));
        expect(detector).instanceOf(TonesDetector);
        expect(detector.isLongTone).to.be.false;
    });

    it("uses the frame-count TonesDetector for a single tone with singleToneMode 'frames'", function () {
        service = create({ singleToneMode: 'frames' });
        const detector = service.addToneDetector(config());
        expect(detector.isLongTone).to.be.false;
        expect(detector).not.instanceOf(LongTonesDetector);
    });

    it('rejects an unknown singleToneMode', function () {
        expect(() => create({ singleToneMode: 'seconds' })).to.throw(/singleToneMode/);
    });
});
