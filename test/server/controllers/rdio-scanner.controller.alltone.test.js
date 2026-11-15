/**
 * Rdio calls on a talkgroup with no matching detector still go through processing when the
 * All Tone Detector is configured, so tone discovery covers every talkgroup.
 *
 * The controller destructures its dependencies at load time, so they're stubbed and its
 * require cache entry cleared before it's loaded.
 */
const { expect } = require('chai');
const sinon = require('sinon');
const config = require('config');

const processing = require('../../../service/RdioCallProcessingService');
const conversion = require('../../../server/util/audio.conversion.util');
const { rdioRecordingService } = require('../../../service/RdioRecordingService');

const controllerPath = require.resolve('../../../server/controllers/rdio-scanner.controller');
let processStub, moduleStubs, handleCallUpload;

function call(talkgroupLabel) {
    const req = {
        method: 'POST', originalUrl: '/api/call-upload', ip: '127.0.0.1',
        body: { talkgroup: 1, talkgroupLabel, system: 12, systemLabel: 'Capital Area Mutual Aid', dateTime: 1794783913 },
        file: { path: 'upload-tmp', originalname: 'call.mp3', size: 13824 },
    };
    const res = { status: sinon.stub().returnsThis(), send: sinon.stub().returnsThis(), json: sinon.stub().returnsThis() };
    return handleCallUpload(req, res).then(() => res);
}

describe('Rdio call-upload and the All Tone Detector', function () {
    let detectionStub, allToneStub;

    // Stubbed only for this file: other tests use the real processing and conversion
    before(function () {
        processStub = sinon.stub(processing, 'processRdioCall').resolves([]);
        moduleStubs = [
            processStub,
            sinon.stub(conversion, 'convertAudioToWav').resolves(),
            sinon.stub(conversion, 'safeDeleteFile'),
        ];
        delete require.cache[controllerPath];
        ({ handleCallUpload } = require(controllerPath));
    });

    after(function () {
        moduleStubs.forEach(stub => stub.restore());
        delete require.cache[controllerPath];
    });

    beforeEach(function () {
        processStub.resetHistory();
        sinon.stub(rdioRecordingService, 'hasActiveWindow').returns(false);
        detectionStub = sinon.stub(config, 'detection').value({
            ...config.detection,
            detectors: [{ name: 'Northwood Fire', tones: [1532, 1179], talkgroupFilter: ['Concord Fire Alarm'] }],
        });
    });

    afterEach(function () {
        rdioRecordingService.hasActiveWindow.restore();
        detectionStub.restore();
        if (allToneStub) { allToneStub.restore(); allToneStub = null; }
    });

    it('processes a call with no matching detector, with no detectors, so All Tone still runs', async function () {
        allToneStub = sinon.stub(config, 'allToneDetector').value({ enabled: true, startFreq: 325, endFreq: 3000 });
        const res = await call('Some Other Talkgroup');
        expect(processStub.calledOnce).to.be.true;
        expect(processStub.firstCall.args[0].detectorConfigs).to.deep.equal([]);
        expect(processStub.firstCall.args[0].rdioMetadata.talkgroupLabel).to.equal('Some Other Talkgroup');
        expect(res.status.calledWith(200)).to.be.true;
    });

    it('still passes matching detectors for a talkgroup that has one', async function () {
        allToneStub = sinon.stub(config, 'allToneDetector').value({ enabled: true, startFreq: 325, endFreq: 3000 });
        await call('Concord Fire Alarm');
        expect(processStub.calledOnce).to.be.true;
        expect(processStub.firstCall.args[0].detectorConfigs.map(d => d.name)).to.deep.equal(['Northwood Fire']);
    });

    it('skips a call with no matching detector when the All Tone Detector is not configured', async function () {
        allToneStub = sinon.stub(config, 'allToneDetector').value(undefined);
        const res = await call('Some Other Talkgroup');
        expect(processStub.called).to.be.false;
        expect(res.status.calledWith(200)).to.be.true;
    });
});
