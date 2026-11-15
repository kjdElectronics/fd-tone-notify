const {calcRms, arrayAverage} = require("../util/util");
const log = require('../util/logger');
const {PitchDetector} = require('pitchy');
const EventEmitter = require('events');
const moment = require("moment");
const {SilenceDetector} = require("./SilenceDetector");
const config = require("config");
const garbageCollect = require("../util/gc");
const CLARITY_THRESHOLD = config.detection.clarityThreshold ? config.detection.clarityThreshold : 0.9;

const SAMPLE_SIZE = 200;
const MAX_BUFFER_SIZE = 2000; // Prevent unbounded buffer growth

class AudioProcessor extends EventEmitter{
    constructor({sampleRate, silenceAmplitude, frequencyScaleFactor}) {
        super();

        log.debug(`Clarity Threshold set to ${CLARITY_THRESHOLD}`);
        this._pitchyDetector = PitchDetector.forFloat32Array(this.sampleSize);
        this.sampleRate = sampleRate;
        this.silenceAmplitude = silenceAmplitude;
        this.frequencyScaleFactor = frequencyScaleFactor;

        this._silenceDetector = new SilenceDetector({silenceAmplitude: silenceAmplitude / 2, matchThreshold: 300});
        this._silence = false;
        this._silenceDetector.on('silenceDetected', () => {
            this._silence = true;
        });

        this._processingBuffer = [];
        // Audio time (seconds) at the end of each sample in _processingBuffer, kept in step with it
        this._processingTimes = [];
    }

    /**
     * Split audio into SAMPLE_SIZE frames for pitch detection.
     *
     * Exact-zero samples are dropped. The live mic delivers an empty 16-bit word between every
     * real sample, and dropping zeros is what removes them. Because dropped samples would
     * otherwise vanish from the timeline (including whole stretches of digital silence in Rdio
     * audio), each kept sample carries its audio time, spread evenly across `timing`, and every
     * returned frame gets an `endSec` property: the audio time of its last sample.
     *
     * @param {ArrayLike<number>} decodedData
     * @param {{startSec: number, durationSec: number}} [timing] - The audio span this call covers.
     *   Without it, frames get endSec NaN.
     * @returns {number[][]} Frames, each with an `endSec` property
     */
    chunkAudioData(decodedData, timing = null){
        const n = decodedData.length;
        const secPerSample = timing && n > 0 ? timing.durationSec / n : 0;
        // Filter non-zero values directly into processing buffer without intermediate arrays
        for (let i = 0; i < n; i++) {
            if (decodedData[i] !== 0) {
                this._processingBuffer.push(decodedData[i]);
                this._processingTimes.push(timing ? timing.startSec + (i + 1) * secPerSample : NaN);
            }
        }
        
        if(this._processingBuffer.length < this.sampleSize){
            return []; //No complete data chunks
        }
        
        // Create chunks without copying remainder
        const SLICE_SIZE = this.sampleSize;
        const dataSlices = [];
        const completeChunks = Math.floor(this._processingBuffer.length / SLICE_SIZE);
        
        // Extract complete chunks with pre-allocated arrays for better memory efficiency
        for (let i = 0; i < completeChunks; i++) {
            const chunk = new Array(SLICE_SIZE);
            const startIndex = i * SLICE_SIZE;
            for (let j = 0; j < SLICE_SIZE; j++) {
                chunk[j] = this._processingBuffer[startIndex + j];
            }
            chunk.endSec = this._processingTimes[startIndex + SLICE_SIZE - 1];
            dataSlices.push(chunk);
        }

        // Keep remainder by moving it to start of buffer (in-place)
        const remainder = this._processingBuffer.length % SLICE_SIZE;
        const consumedSamples = completeChunks * SLICE_SIZE;

        if (remainder > 0) {
            // Move remaining data to start of buffer
            for (let i = 0; i < remainder; i++) {
                this._processingBuffer[i] = this._processingBuffer[consumedSamples + i];
                this._processingTimes[i] = this._processingTimes[consumedSamples + i];
            }
        }

        this._processingBuffer.length = remainder;
        this._processingTimes.length = remainder;

        // Force array compaction by reassigning if significant data was processed
        if (consumedSamples > SLICE_SIZE * 2) {
            this._processingBuffer = this._processingBuffer.slice(0, remainder);
            this._processingTimes = this._processingTimes.slice(0, remainder);
        }

        // Defensive cap on the leftover remainder only - it should always be
        // < SLICE_SIZE here, so this is a no-op in practice. It exists so a
        // future change to the chunking logic above can't reintroduce
        // unbounded growth. This must run after chunks are extracted, not
        // before: capping the buffer before chunking would silently discard
        // data that a single large call (e.g. a whole decoded file, or a big
        // mic read) was about to process.
        if (this._processingBuffer.length > MAX_BUFFER_SIZE) {
            const excessData = this._processingBuffer.length - MAX_BUFFER_SIZE;
            this._processingBuffer.splice(0, excessData);
            this._processingTimes.splice(0, excessData);

            // Hint garbage collection when buffer overflow occurs to prevent accumulation
            if (Math.random() < 0.005) { // 0.5% chance to avoid excessive GC calls
                garbageCollect("Audio Processor 0.5%");
            }
        }

        return dataSlices;
    }

    getPitchWithClarity(decoded, sampleRate=null){
        const rmsAmplitude = calcRms(decoded);
        this._silenceDetector.processRms(rmsAmplitude);
        if(!this._silence || rmsAmplitude > this.silenceAmplitude)
            this.emit('audio', decoded);

        let pitchResult = 0; //So silence resets match
        if(rmsAmplitude > this.silenceAmplitude) {
            this._silence = false;
            pitchResult = this._getPitch(decoded, sampleRate ? sampleRate : this.sampleRate);
            if (pitchResult) {
                const message = `Detected Avg Pitch: ${pitchResult.pitch}Hz. Clarity: ${pitchResult.clarity}`;
                log.silly(message);
                this.emit('pitchData', {pitch: pitchResult.pitch, clarity: pitchResult.clarity, rmsAmplitude, message,
                    dateString: moment().format('MMMM Do YYYY, H:mm:ss')});
                return {pitch: pitchResult.pitch, clarity: pitchResult.clarity, decoded};
            }
        }
        return {pitch: 0, clarity: 0, weight: 1, decoded}; //Silence or no pitch data
    }

    _getPitch(decoded, sampleRate){
        const [pitchyResult, clarity] = this._pitchyDetector.findPitch(decoded, sampleRate);
        if(clarity > CLARITY_THRESHOLD && pitchyResult !== 0) {
            return {pitch: pitchyResult * this.frequencyScaleFactor, clarity};
        }
        return null;
    }

    get sampleSize(){
        return SAMPLE_SIZE;
    }
}

module.exports = {AudioProcessor};
