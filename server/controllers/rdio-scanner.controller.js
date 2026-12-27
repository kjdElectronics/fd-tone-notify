const { v4: uuidv4 } = require('uuid');
const config = require('config');
const log = require('../../util/logger');
const { getWebSocketServer, configureWebSocketEvents } = require('../index');
const {
    extractRdioMetadata,
    findMatchingDetectors,
    createMatchingDetectorConfigs,
} = require('../domain/rdio.helpers');
const { convertAudioToWav, safeDeleteFile } = require('../util/audio.conversion.util');
const { processRdioCall } = require('../../service/RdioCallProcessingService');
const { rdioRecordingService } = require('../../service/RdioRecordingService');

// Exactly what Rdio Scanner replies. SDRTrunk looks for the period, and without
// it counts an accepted call as failed and holds the stream's next calls.
const IMPORTED_RESPONSE = 'Call imported successfully.';

/**
 * Handle Rdio Scanner call-upload API requests.
 *
 * Thin HTTP wrapper: validates the request, extracts metadata, delegates the
 * detection pipeline to RdioCallProcessingService, and passes calls through to
 * RdioRecordingService so that post-recording notifications fire for
 * qualifying talkgroups.
 */
async function handleCallUpload(req, res) {
    const requestId = uuidv4();
    const startTime = new Date();

    log.info(`Rdio Scanner ${req.method} ${req.originalUrl} received from ${req.ip} (${requestId})`);

    const connectivityCheckResponse = handleConnectivityCheckIfApplicable(req, res, requestId);
    if (connectivityCheckResponse) return connectivityCheckResponse;

    const rdioMetadata = extractRdioMetadata(req, requestId);
    const matchingDetectors = findMatchingDetectors(rdioMetadata.talkgroupLabel, rdioMetadata.sourceId);

    // With no matching detector, a call is still processed whenever the All Tone Detector is
    // configured, so tone discovery covers every talkgroup, not just ones with a detector.
    if (matchingDetectors.length === 0 && !config.allToneDetector) {
        return handleNonMatchingCall(req, res, rdioMetadata, requestId);
    }

    if (matchingDetectors.length > 0)
        log.info(`Rdio Scanner: ${matchingDetectors.length} detector(s) match talkgroupLabel="${rdioMetadata.talkgroupLabel}" (${requestId})`);
    else
        log.debug(`Rdio Scanner: no matching detectors for talkgroupLabel="${rdioMetadata.talkgroupLabel}", running All Tone Detector only (${requestId})`);

    const wavFilePath = req.file.path + '.wav';
    try {
        await convertAudioToWav(req.file.path, wavFilePath, req.file.originalname, requestId);
    } catch (conversionError) {
        log.error(`Rdio Scanner: audio conversion failed: ${conversionError.message} (${requestId})`);
        safeDeleteFile(req.file.path);
        safeDeleteFile(wavFilePath);
        return res.status(500).json({ success: false, error: 'Audio conversion failed' });
    }
    safeDeleteFile(req.file.path);

    const detectorConfigs = createMatchingDetectorConfigs(matchingDetectors);

    try {
        const detections = await processRdioCall({
            wavFilePath,
            detectorConfigs,
            rdioMetadata,
            requestId,
            startTime,
            onServicesReady: wireWebSocketBroadcasting,
        });

        // No tone detected but a recording window is still open for this
        // talkgroup — add this call's audio so it's included in the stitched
        // recording (same-talkgroup chatter during the incident).
        if ((!detections || detections.length === 0)
            && rdioRecordingService.hasActiveWindow(rdioMetadata.talkgroupLabel)) {
            await rdioRecordingService.captureCall({
                wavFilePath,
                dateTime: rdioMetadata.dateTime,
                talkgroupLabel: rdioMetadata.talkgroupLabel,
            });
        }
        return res.status(200).send(IMPORTED_RESPONSE);
    } catch (processingError) {
        log.error(`Rdio Scanner: error processing audio: ${processingError.message} (${requestId})`);
        return res.status(500).json({ success: false, error: 'Audio processing failed' });
    } finally {
        safeDeleteFile(wavFilePath);
    }
}

/**
 * SDRTrunk sends a startup probe with `test=1` and a system key but no audio
 * file. It expects HTTP 417 when no talkgroup is present to confirm
 * connectivity; a 200 is expected when the probe carries a talkgroup. If the
 * request is a probe, respond immediately; otherwise return null so the main
 * handler continues.
 */
function handleConnectivityCheckIfApplicable(req, res, requestId) {
    if (req.file) return null;
    const talkgroup = req.body?.talkgroup;
    if (!talkgroup) {
        log.info(`Rdio Scanner connectivity check from ${req.ip}: no talkgroup provided, returning expected 417 (${requestId})`);
        return res.status(417).send('Incomplete call data: no talkgroup');
    }
    log.info(`Rdio Scanner call-upload: no audio file provided (${requestId})`);
    return res.status(200).send(IMPORTED_RESPONSE);
}

/**
 * Handle a call where no detector `talkgroupFilter` matches. If a recording
 * window is already open for this talkgroup (a prior call detected tones), the
 * audio is captured anyway so it can be stitched into the in-progress
 * recording. Otherwise the call is dropped.
 */
async function handleNonMatchingCall(req, res, rdioMetadata, requestId) {
    if (!rdioRecordingService.hasActiveWindow(rdioMetadata.talkgroupLabel)) {
        log.debug(`Rdio Scanner: no matching detectors for talkgroupLabel="${rdioMetadata.talkgroupLabel}", skipping (${requestId})`);
        safeDeleteFile(req.file.path);
        return res.status(200).send(IMPORTED_RESPONSE);
    }

    log.debug(`Rdio Scanner: no matching detectors but active recording window for talkgroupLabel="${rdioMetadata.talkgroupLabel}", capturing for stitching (${requestId})`);
    const wavFilePath = req.file.path + '.wav';
    try {
        await convertAudioToWav(req.file.path, wavFilePath, req.file.originalname, requestId);
        safeDeleteFile(req.file.path);
        await rdioRecordingService.captureCall({
            wavFilePath,
            dateTime: rdioMetadata.dateTime,
            talkgroupLabel: rdioMetadata.talkgroupLabel,
        });
    } catch (err) {
        log.error(`Rdio Scanner: failed to capture non-matching call into active window: ${err.message} (${requestId})`);
    } finally {
        safeDeleteFile(wavFilePath);
    }
    return res.status(200).send(IMPORTED_RESPONSE);
}

/**
 * Attach the shared WebSocket server to the per-request DetectionService so
 * that tone detections from Rdio calls fan out to connected UI clients the
 * same way live-audio detections do.
 */
function wireWebSocketBroadcasting({ detectionService, allToneDetectionService }) {
    const wss = getWebSocketServer();
    if (!wss) return;
    configureWebSocketEvents({
        detectionService,
        allToneDetectionService,
        wss,
    });
}

module.exports = { handleCallUpload };
