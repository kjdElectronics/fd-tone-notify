const {TonesDetector} = require("./TonesDetector");
const log = require('../util/logger');

/**
 * Longest stretch of non-matching audio allowed inside one tone. Covers the pitch frames a
 * clean tone still drops (low-bitrate Rdio audio especially), while 0.5 s of another tone or
 * of silence breaks the run.
 */
const MAX_GAP_SEC = 0.25;

/**
 * Detects one tone held for a minimum number of seconds, for departments that page out a
 * single long tone (e.g. 2-4 s) instead of a two-tone sequence. matchThreshold is the number
 * of seconds the tone must be held.
 *
 * DetectionService.addToneDetector uses this instead of TonesDetector whenever a detector has
 * exactly one tone. Lockout, events, toObj and dispose are inherited from TonesDetector; this
 * class replaces only the matching.
 *
 * Time is audio time supplied by DetectionService's audio clock, never wall clock and never a
 * count of frames, so it is correct for live mic, file uploads and Rdio calls at any sample rate.
 *
 * Rules:
 * - The tone must be present for matchThreshold seconds without any gap longer than
 *   MAX_GAP_SEC. Matches separated by a longer gap start a new run; they never add up.
 * - Fires once per run, as soon as the run reaches matchThreshold (not when the tone ends).
 * - A run that already fired cannot fire again. A held 10 s tone is one page.
 * - The run ends, and the detector re-arms, once the tone has been absent for MAX_GAP_SEC.
 */
class LongTonesDetector extends TonesDetector {
    constructor(config) {
        super(config);
        if (this.tones.length !== 1)
            throw new Error(`LongTonesDetector needs exactly one tone, got ${this.tones.length}`);

        this.tone = Number(this.tones[0]);
        this.maxGapSec = MAX_GAP_SEC;
        this._resetRun();
    }

    get isLongTone() {
        return true;
    }

    // TonesDetector's frame-count detectors aren't used. The run state below is deliberately
    // not reset when TonesDetector rebuilds its detectors after a detection, or a held tone
    // would fire again.
    __buildToneDetectors() {
        this._detectors = [];
    }

    processValue(value, audioTimeSec) {
        if (this.processFrame({pitch: value, audioTimeSec}).detected)
            this.toneDetected();
    }

    /**
     * Apply one pitch frame to the current run. Separate from processValue so the matching can
     * be tested without lockout.
     * @param {number} pitch - Detected pitch in Hz (0 for silence or no clear pitch)
     * @param {number} audioTimeSec - Audio time at the end of this frame, in seconds
     * @returns {{detected: boolean}}
     */
    processFrame({pitch, audioTimeSec}) {
        if (!Number.isFinite(audioTimeSec)) {
            // Logged here as well as thrown: on the live-mic path the throw becomes an unhandled
            // rejection whose handler doesn't print the reason, so this line is the only record.
            const message = `LongTonesDetector ${this.tone}Hz needs an audio time for every frame, got ${audioTimeSec}`;
            log.error(message);
            throw new Error(message);
        }

        const gapSec = this._lastMatchSec === null ? Infinity : audioTimeSec - this._lastMatchSec;

        if (!this._isMatch(pitch)) {
            if (this._runStartSec !== null && gapSec > this.maxGapSec) {
                log.debug(`LongTonesDetector ${this.tone}Hz run ended after ${this.runLengthSec.toFixed(2)}s`);
                this._resetRun();
            }
            return {detected: false};
        }

        if (gapSec > this.maxGapSec) {
            // First match, or the previous run broke off: this frame starts a new run
            this._resetRun();
            this._runStartSec = audioTimeSec;
        }
        this._lastMatchSec = audioTimeSec;
        this._pitchSum += pitch;
        this._pitchCount++;

        if (!this._fired && this.runLengthSec >= this.matchThreshold) {
            this._fired = true;
            return {detected: true};
        }
        return {detected: false};
    }

    /** Seconds the current run has lasted so far (0 when there is no run). */
    get runLengthSec() {
        return this._runStartSec === null ? 0 : this._lastMatchSec - this._runStartSec;
    }

    /** Average matched pitch in the current run, reported with the detection. */
    get matchAverages() {
        return [this._pitchCount === 0 ? null : this._pitchSum / this._pitchCount];
    }

    _resetRun() {
        this._runStartSec = null;
        this._lastMatchSec = null;
        this._fired = false;
        this._pitchSum = 0;
        this._pitchCount = 0;
    }

    _isMatch(pitch) {
        const delta = this.tone * this.tolerancePercent;
        return pitch >= this.tone - delta && pitch <= this.tone + delta;
    }
}

module.exports = {LongTonesDetector, MAX_GAP_SEC};
