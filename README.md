# FD Tone Notify

> **2.0 Breaking Changes**
> - WebSocket detection events and webhook payloads now use `detectedAt` (ISO 8601) instead of `timestamp` (epoch ms)
> - All detection events include a `sourceContext` object with source metadata
> - File upload API response no longer includes `timestamp` field (use `timestampSeconds` for file position, `detectedAt` for wall-clock time)

## FD Tone Notify 2.0: running as a service / control plane target

2.0 adds several things aimed at running FD Tone Notify unattended, as a
headless service that a separate program controls over HTTP:

- **API keys with scopes**: `POST /api/keys` creates a key
  (`fdtn_<keyId>.<secret>`) scoped to `admin`, `read`, or `ingest` -
  the full key is returned once, only its hash is ever stored. Send it as
  `Authorization: Bearer fdtn_...`, alongside (not instead of) the existing
  UI login flow, which now returns a real random session token instead of
  echoing the password back. `POST /api/auth/password` lets a logged-in UI
  session change the UI password - the Vue UI forces this on first login
  while the password is still the shipped default. Full contract, including
  which scope each route needs: [docs/api.md](./docs/api.md#authentication).
- **Docker image**: a `Dockerfile` and `docker-compose.yml` in the repo root
  build and run the backend (API + built web UI) as a container, with
  `/app/config` and `/app/recordings` as persistent volumes. See
  [docs/docker.md](./docs/docker.md) for build/run instructions, first
  login, where config lives, and how to point Rdio Scanner, SDRTrunk's Rdio
  Scanner broadcaster, or Thin Line Radio at this instance's
  `POST /api/call-upload`.
- **System-wide detection webhook**: set `FD_DETECTION_WEBHOOK_URL` (and
  `FD_DETECTION_WEBHOOK_SECRET`) and FDTN will POST an HMAC-signed JSON
  payload to that URL on *every* tone detection - live mic, file upload, or
  Rdio ingest alike - independent of any per-detector notification config.
  This is the single integration point for a control plane to learn about
  detections without polling. Full payload/header/signature contract:
  [docs/api.md](./docs/api.md#system-wide-detection-webhook).
- **Stable detector ids**: every detector in `detection.detectors[]` now
  has a stable UUID `id` (assigned automatically the first time an existing
  installation's config is read through the API if it doesn't have one
  yet). `/api/detectors/:id` accepts that id, and still accepts a numeric
  array index for backwards compatibility. `detectorId` appears in the
  detection webhook payload and in `toneDetected` event data. Full route
  reference: [docs/api.md](./docs/api.md).

For every other route the API exposes (config, notifications, system
status/restart, the file-upload detection endpoint), see
[docs/api.md](./docs/api.md) - it's the same reference document a hosted
control plane talking to FDTN only over HTTP would use.

FD Tone Notify is Dispatch Tone Notification Software for Fire Departments and Enthusiasts
  - Simultaneously detect tones for multiple departments or stations.
  - Send Pushbullet, SMS, or email notifications. Integrate with Custom Webhooks
  - Detect any number of tones from 1 to 5+ (no hard limit) with custom set tolerances and match thresholds. High accuracy and granularity to suit various applications
  - Cross Platform and tested on the Raspberry Pi 3. The simplicity and low cost of the Raspberry Pi 3 allows new installations to be deployed quickly and cheaply.
  - Web based remote monitoring interface with the ability to live stream audio.
  - Works with Pulseaudio to facilitate running multiple audio inputs running on the same machine (Ex: Running 4 instances of OP25 to monitor 4 departments simultaneously). See [Configuring Pulse Audio](#configuring-pulse-audio)
  - Automatic recording management with configurable storage directory and auto-cleanup of old recordings 
  
:triangular_flag_on_post::triangular_flag_on_post:

**Getting Started**
 1. [Setup: Installing Necessary Software](#setup-installing-necessary-software) 
 2. [Getting Started, Usage, and Examples](#getting-started-usage-and-examples) to determine the tones for your
  department and setup Pushbullet notifications


:triangular_flag_on_post::triangular_flag_on_post:

## Setup: Installing Necessary Software
Before using FD Tone Notify certain software needs to be installed so FD Tone Notify can access your audio input device(s).
### Windows
 1. Install SoX - Sound eXchange. Follow these [setup instructions](https://github.com/JoFrhwld/FAVE/wiki/Sox-on-Windows).
 2. Once you have installed SoX following the steps above confirm, verify that sox has been added to your path. Open a new command
 prompt (cmd.exe) and type sox. If everything is working information on using sox will be printed to the console. If the
 path is not setup correctly an error "sox is not recognized" will display. If this error persists try restarting the
 computer and checking that the PATH was setup correctly.
3. [Install OpenSSL](https://slproweb.com/products/Win32OpenSSL.html): Once openssl is installed you must 
add it to your path. In the Start Menu search for "Edit the system environment variables". 
4. In the bottom right, click "Environment Variables" button 
5. On the bottom section "System Variables" section find the "Path" entry and click the Edit button.
6. Find the install directory of openssl.exe. Typically, "C:\Program Files\OpenSSL-Win64\bin". 
7. Click New and paste in the install directory.
8. Open a NEW terminal/cmd.exe window (Will not work if it was previously open). Then type openssl version.
   You should see something like `OpenSSL 3.5.2 5 Aug 2025 (Library: OpenSSL 3.5.2 5 Aug 2025)`. If you receive
an error there is likely a problem with the path setup
### Linux and Raspberry Pi
 **:warning: The Raspberry Pi does not support audio input by default. A USB sound card is required. This [USB Sound Card](https://amzn.to/30gsWJH) has been
 tested and works well.**

 1. Install ALSA and openssl
     ```
     sudo apt-get update
     sudo apt-get upgrade
     sudo apt-get install alsa-base alsa-utils openssl
     ```
 2.Copy `config/asound.conf` to `/etc/asound.conf`. 
 This configures a `dsnoop` audio input that is a copy of hardware device `hw:1,0`. 
     > **:warning: When setting the `inputDevice` in the config file it is critical to change the value to `dsnoop`
     on Linux/Raspberry Pi. If the default value of `hw:1,0` is not changed recording will fail and post recording 
     notifications will not be sent**
     
 ### Configuring Pulse Audio
KN4GRO over on Radio Reference did all the hard work to figure this out and wrote a great tutorial in the Radio Reference thread. Find the guide [here](http://forums.radioreference.com/threads/fd-tone-notify-new-tone-detection-software-released.423600/post-3579310).
     
### Running From Source
Running from source is optimal for the best performance and has also been more thoroughly tested than the packaged binaries.
To run from source install node v12 (should also work with greater than v12). [Node Download](https://nodejs.org/en/download/)

To run `cd` to the source directory and type `node index.js` followed by your command line options as documented below.

## Getting Started, Usage, and Examples
FD Tone Notify is a command line application.

:penguin: **If you have never worked with a command line application before don't be scared.** FD Tone Notify is easy to setup
and use and there a plenty of examples below.

### Quick Start
To get started right away download FD Tone Notify and simply run `./fd-tone-notify` or doubleclick on `fd-tone-notify.exe`
if you are using Windows.

This will create a `config/` directory that will store the configuration files and a `recordings/` directory where audio recordings will be saved. When run for the first time FD Tone Notify will automatically create a sample configuration file and blank `secrets.template.json`. For more information see the [Configuration](#Configuration) and [Environment Variables and Secrets](#Environment-Variables-and-Secrets) sections below. 

#### How do I know what to enter for the tones?
If you don't know the tones for the department/station you want to monitor run FD Tone Notify with the `--all-tone-detector` option.

     fd-tone-notify.exe --all-tone-detector --web-server
     
In this mode FD Tone Notify **WILL NOT** send notifications. Instead it will detect any multi-tones and print the results to console. 
For example:

    crit : ALL TONE DETECTOR MUTLI-TONE DETECTED: 919Hz, 2940Hz

This indicates that a two-tone dispatch was detected with tones 919Hz, 2940Hz. Enter `tones: [919, 2940]` to detect this department.

:information_source: The `--all-tone-detector` option cannot detect single tones. It will only print results for multi-tone matches.

:bulb: You can run FD Tone Notify in `--all-tone-detector` mode and normal "notification" mode at the same time. This is recommended
when you are building out and fine tuning your configuration.
    
#### Running FD Tone Notify and Using the Web Monitor for Live Streaming Audio
Running FD Tone Notiy is simple. Just run

    fd-tone-notify.exe --web-server --port 3000
This will start FD Tone Notify with the webserver option. The monitoring & Audio Streaming interface will be available 
on [http://localhost:3000](http://localhost:3000). FD Tone Notify will print a list of all of the 
configured detectors during the startup process. This is a perfect opportunity to verify your configuration.

#### Running FD Tone Notify
The easiest way to get started with notifications is by setting up [Pushbullet](https://pushbullet.com).
Create a new account (or signin). Once logged in [Create A New Channel](https://www.pushbullet.com/my-channel). 
The channel tag (unique) is what is needed in the notifications config as `channelTag`. The channel name can be anything.

Once the channel is created see [Environment Variables and Secrets](#Environment-Variables-and-Secrets) for instructions
on creating and saving your Pushbullet API Key.

Download the Pushbullet iOs/Android application and Login. You will now receive push notifications from FD Tone Notify.
Other users can subscribe to channel tag and also receive notifications.

#### Testing Your Setup
If testing on Windows you can install software called [VB-Cable](https://vb-audio.com/Cable/) which is a virtual audio loopback.
This allows you to play a recording of the tone(s) you are monitoring and pipe that audio into FD Tone Notify. This will
allow you to test detection and recording. This method can also be used with the `all-tone-detector` option.

On the Raspberry Pi a physical loopback cable can be used or the input can be conected to another computer's headphone 
jack.

:bulb: Use the `--silly` option to print a "Silly" amount of debug logs to the console. This will print data whenever 
audio above the `silenceAmplitude` is detected allowing you to verify your setup is working. Most radios/scanners
"beep" when you press a button. If everything is working correctly this "beep" should be printed to the console while
running with '--silly'.

## Detecting Tones from Audio Files
FD Tone Notify can analyze pre-recorded audio files to detect tones and output JSON results.
:warning: When in this mode all standard console output (stdout) logging is suppressed to the console by forcing 
the `--suppress-logging` option. Logs will still be output to the log file but will not appear in the console. 
### Usage
```bash
# Analyze a single WAV file
fd-tone-notify --detect-from-files dispatch-recording.wav

# Analyze multiple files
fd-tone-notify --detect-from-files file1.wav,file2.wav,file3.wav

# Analyze all WAV files in a directory
fd-tone-notify --detect-from-files /path/to/recordings/

# Mix files and directories
fd-tone-notify --detect-from-files file1.wav,/recordings/,file2.wav
```

### Output Format
The command outputs JSON results to stdout, making it easy to pipe to other applications or save to a file:

```bash
# Save results to JSON file
fd-tone-notify --detect-from-files recordings/ > results.json

# Process with another application
fd-tone-notify --detect-from-files recordings/ | your-analysis-tool
```

### JSON Output Structure
```json
{
  "processed": "2024-01-15T10:30:45.123Z",
  "totalFiles": 2,
  "files": [
    {
      "filename": "dispatch1.wav",
      "filepath": "/full/path/to/dispatch1.wav",
      "duration": "00:04.474",
      "durationSeconds": 4.474,
      "detections": [
        {
          "detector": "Fire Station 1",
          "tones": [567, 378],
          "timestamp": "00:01.250",
          "timestampSeconds": 1.25,
          "matchAverages": [567.2, 378.1],
          "message": "Fire Station 1 tone detected"
        }
      ]
    }
  ]
}
```

### Important Notes
- **File Format**: Currently supports WAV files only (MP3 support planned for future releases)
- **Processing**: Files are processed in 1-second chunks using the same detection algorithms as live audio
- **Configuration**: Uses the same detector configurations from your `config/default.json` file
- **Directories**: Only scans the specified directory (non-recursive) for WAV files

## API for Tone Detection

FD Tone Notify includes a REST API for uploading and analyzing audio files, making it easy to integrate with existing systems and automation workflows.

### Starting the API Server

The API is available when running with the `--web-server` option:

```bash
# Start with API enabled
fd-tone-notify --web-server --port 3000

# API will be available at http://localhost:3000/api/
```

### API Endpoints

#### POST /api/detect-tones

Upload a WAV file and detect tones using the configured or custom detector settings.

**Request:**
- Method: `POST`
- Content-Type: `multipart/form-data`
- Body parameters:
  - `file`: WAV audio file (required)
  - `enableNotifications`: Boolean - enable notifications for this upload (default: false)
  - `detectors`: JSON array of custom detector configurations (optional)
  - `matchThreshold`: Number - global match threshold override (optional)
  - `tolerancePercent`: Number - global tolerance percentage override (optional)

**Response:**
```json
{
  "success": true,
  "requestId": "uuid-string",
  "processed": "2025-01-15T10:30:45.123Z",
  "filename": "dispatch-recording.wav",
  "duration": "00:04.474",
  "durationSeconds": 4.474,
  "detections": [
    {
      "detector": "Fire Station 1",
      "tones": [567, 378],
      "timestamp": "00:01.250",
      "timestampSeconds": 1.25,
      "matchAverages": [567.2, 378.1],
      "message": "Fire Station 1 tone detected"
    }
  ],
  "processingTimeMs": 145,
  "detectorsUsed": 2,
  "customConfiguration": {
    "enableNotifications": false,
    "customDetectors": false,
    "globalOverrides": {
      "matchThreshold": null,
      "tolerancePercent": null
    }
  }
}
```

**Example Usage:**

```bash
# Basic file upload
curl -X POST \
  -F "file=@recording.wav" \
  -F "enableNotifications=false" \
  http://localhost:3000/api/detect-tones

# Custom detector configuration
curl -X POST \
  -F "file=@recording.wav" \
  -F 'detectors=[{"name":"Custom FD","tones":[850,860],"matchThreshold":4}]' \
  -F "enableNotifications=true" \
  http://localhost:3000/api/detect-tones

# Global parameter overrides
curl -X POST \
  -F "file=@recording.wav" \
  -F "matchThreshold=4" \
  -F "tolerancePercent=0.08" \
  http://localhost:3000/api/detect-tones
```

#### GET /api/health

Health check endpoint to verify API availability.

**Response:**
```json
{
  "success": true,
  "service": "fd-tone-notify-api",
  "timestamp": "2025-01-15T10:30:45.123Z",
  "version": "0.1.0"
}
```

#### GET /api/config

Get current detector configuration and system settings.

**Response:**
```json
{
  "success": true,
  "detectors": [
    {
      "name": "Fire Station 1",
      "tones": [567, 378],
      "matchThreshold": 6,
      "tolerancePercent": 0.02,
      "resetTimeoutMs": 5000,
      "lockoutTimeoutMs": 7000
    }
  ],
  "defaults": {
    "matchThreshold": 6,
    "tolerancePercent": 0.05,
    "resetTimeoutMs": 5000,
    "lockoutTimeoutMs": 7000
  },
  "audio": {
    "sampleRate": 44100,
    "channels": 1,
    "frequencyScaleFactor": 1
  }
}
```

### Custom Detector Configuration

You can override the default detector configuration by providing a custom `detectors` array:

```json
[
  {
    "name": "Custom Department",
    "tones": [850, 860, 350, 700],
    "matchThreshold": 4,
    "tolerancePercent": 0.05,
    "resetTimeoutMs": 5000,
    "lockoutTimeoutMs": 7000,
    "minRecordingLengthSec": 30,
    "maxRecordingLengthSec": 45,
    "notifications": {
      "preRecording": {
        "pushbullet": [{"title": "Custom Alert", "body": "Tone detected"}]
      }
    }
  }
]
```

### API Features

- **File Upload**: Supports WAV files up to 50MB
- **Custom Configuration**: Override detector settings per request
- **Notification Control**: Enable/disable notifications for API uploads
- **Request Tracking**: Each request gets a unique ID for logging
- **Fast Processing**: Optimized for quick analysis and response
- **Error Handling**: Comprehensive error messages and status codes
- **Auto Cleanup**: Uploaded files are automatically deleted after processing

### Integration Examples

**JavaScript/Node.js:**
```javascript
const FormData = require('form-data');
const fs = require('fs');

const form = new FormData();
form.append('file', fs.createReadStream('recording.wav'));
form.append('enableNotifications', 'false');

fetch('http://localhost:3000/api/detect-tones', {
  method: 'POST',
  body: form
})
.then(response => response.json())
.then(data => console.log('Detections:', data.detections));
```

**Python:**
```python
import requests

with open('recording.wav', 'rb') as f:
    files = {'file': f}
    data = {'enableNotifications': 'false'}
    response = requests.post(
        'http://localhost:3000/api/detect-tones',
        files=files,
        data=data
    )
    
print(response.json())
```

## Configuration
FD Tone Notify is configured via configuration files in the `config/` directory and environment variables. 

:warning: *Advanced Feature*
It is possible to run multiple instances of FD Tone Notify simultaneously using different config files by specifying an instance name. The *only* use case for this is to
monitor multiple audio inputs. Otherwise list multiple `detectors` in the config file and run a single instance.
See the `--instance-name ` argument.

### Config Files
When run for the first time FD Tone Notify will automatically create a `config/default.json` configuration file that can be modified.

:bulb: If you ever want to start with a new `default.json` config file rename your `config/` directory to `config_backup/`
and a fresh default `config/` directory will be generated when you restart FD Tone Notify.

#### Config File Sections
##### Audio - Required
  - `disabled`: Set to `true` to disable audio input processing entirely. **Use this when there will not be a live audio input stream** (e.g., when only processing files via API or running in test-only mode). When disabled, all audio processing is skipped and no audio hardware is accessed. Default: `false`
  - `inputDevice`: The hardware device FD Tone Notify should use to listen for tones and recording. On Windows `hw:1,0` will
  always be the "default" input device selected in Windows. On Linux and Raspberry Pi this should be set to `dsnoop` as configured
  above in the [Setup Linux and Raspberry Pi](#Linux-and-Raspberry-Pi) Section. Alternativity, if using pulse audio set the name to `pulse:sinkname` and reference [Configuring Pulse Audio](#configuring-pulse-audio) 
  - `sampleRate`: The sample rate in Hz for the selected input device. 44100 is a common default but your system may be different. 
  - `frequencyScaleFactor`: :construction: Should stay 1. If you need to adjust this then change your sampleRate instead
  - `recordingScaleFactor`: The default value is 2. If your recording is not working or sounds distorted try changing
  this value to `1`. **Most users will NOT need to change the default value of 2**
  - `silenceAmplitude`: This is the RMS (Root Mean Squad) amplitude threshold for detecting silence. Any RMS value under the threshold is
    considered silence.  Default/Recommended: `0.05`
  - `channels`: Unless a stereo audio input is being used keep the default value of `1`.

:memo: Most users will not need to modify the `audio` defaults

##### Detection - Required
  - `minRecordingLengthSec`: Recordings will be a minimum of this many seconds. Use a value that works for you. Keep in
  mind the larger this value, the longer it will take for Post Recording notifications to be sent.
  - `maxRecordingLengthSec`: Recordings will be a maximum of this many seconds. Use a value that works for you. Keep in
    mind the larger this value, the longer it will take for Post Recording notifications to be sent. If no value is specified
    the default is 1.5x the minRecordingLengthSec.
  - `defaultMatchThreshold`: This is the default number of samples needed for a frequency match to be completed. For example,
  a tone of 1000Hz with a `matchThreshold` of 6 requires that 6 samples match 1000Hz within the `tolerancePercent` to be
  considered a match. Adjust this lower to increase sensitivity (tones matched faster). Adjust this value higher to decrease
  sensitivity (tones matched slower). 
    :warning: A value too low may result in false positives while a value too high may
    result in legitimate tones being missed. **Recommended Value: Lowest possible value where no false
    positives are identified.**
    :information_source: For a detector with exactly one tone, `matchThreshold` is **seconds**, not samples. See
    [Single long tone](#single-long-tone) below.
  - `defaultTolerancePercent`: The default plus/minus tolerance applied to a frequency to determine a match. 
  Default is `0.05` or 5%. For example, if a tone of 1000Hz is specified with a `tolerancePercent` of `0.05` any detected
  sample with a frequency between 950Hz and 1050Hz is considered a match counting towards the `matchThreshold` for that 
  tone.
   - `defaultResetTimeoutMs`: This is how many milliseconds after detecting a tone (or series of tones) the detector will wait
   before resetting. Make sure to account for the length of tones when setting this value. For example, if each tone lasts 
   2 seconds a `defaultResetTimeoutMs` value of `3000` would only allow 1 second to match the next tone in the sequence. 
   - `defaultLockoutTimeoutMs`: Acts as an absolute refractory period for the detector after the series of tones is detected.
   This prevents a single tone from triggering multiple detection events. 
   - `isRecordingEnabled`: Global setting for enabling recording. This option can be overridden in each detector config. 
   This option is only used as a fallback value if a detector config does not specify the `isRecordingEnabled`. The default
   behavior is `true`.
  
  :memo: `defaultMatchThreshold` can be overridden at the `detector` level using `matchThreshold`. `defaultTolerancePercent`
  can be overridden at the `detector` level using `tolerancePercent`    
   
###### Detectors - Array of values in Detection Section
The `detectors` property is the most important part of the configuration as it defines 
what tones to listen for and what notifications to send. 
Each entry in the array (or list) must match the format below. Use the bare minimum "Second Test Fire Department" in the `config/default.json`  
as a starting point. There can be as many detectors in a single configuration file as needed. 
 
:information_source: Use different detectors to detect different departments or stations that have unique tone outs.
 - `name`: User defined name of station, department, etc for the corresponding tones
 - `tones`: An array of 1 to many tones in Hertz separated by commas. For example, if a department uses a two-tone system
 using tones 850Hz and 525Hz enter `[850, 525]`. If the system only uses a single 1000Hz tone enter `[1000]`. 
 If the system is a 5 tone system utilizing tones 1000Hz, 750Hz, 1200Hz, 1500Hz, and 500Hz specify
  `[1000, 750, 1200, 1500, 500]`. A single tone is treated as a long tone, see [Single long tone](#single-long-tone).
 - `matchThreshold` (Optional): If specified overrides the `defaultMatchThreshold`. If excluded the `defaultMatchThreshold`
 is used. For a single-tone detector this is the number of seconds the tone must be held.

###### Single long tone
Some departments page with one tone held for a few seconds instead of a two-tone sequence. A detector with exactly
one entry in `tones` is matched this way automatically, with no extra setting: its `matchThreshold` is the number of
**seconds** the tone must be held. For example `"tones": [1010], "matchThreshold": 2` alerts on 1010 Hz held for 2 seconds.

 - The tone must be held without a break. Gaps of up to 0.25 s are bridged, since a clean tone still drops the odd pitch
   reading. A longer gap of silence or another tone starts the count again, so 2 s of tone, a 1 s break and 2 s of tone
   does not satisfy a 4 s detector.
 - The alert fires as soon as the tone has been held for `matchThreshold` seconds, not when it ends.
 - A tone held past the threshold fires once, however long it lasts. The next alert needs the tone to stop and start again.
 - Time is measured from the audio itself, so it is the same for the live mic, file uploads and Rdio calls at any sample rate.
 - Two or more tones keep the sample-count `matchThreshold` described above. The `--all-tone-detector` discovery mode is
   unaffected.

:warning: A detector that had one tone before this change keeps its `matchThreshold` number, which now means seconds.
An old value such as `35` (previously recommended for single tones) now means 35 seconds. Set it to the length of
the department's tone.

The detector editor in the UI labels the setting "Tone Duration" when a detector has one tone.
 - `tolerancePercent` (Optional): If specified overrides the `defaultTolerancePercent`. If excluded the `defaultTolerancePercent`
  is used.
  - `resetTimeoutMs` (Optional): Sets reset timeout on a per detector basis. See `defaultResetTimeoutMs` above.
  - `isRecordingEnabled` (Optional): Overrides the global `isRecordingEnabled` option. If specified the value ALWAYS overrides the
  global value.
  - `lockoutTimeoutMs` (Optional): Sets lockout timeout on a per detector basis. See `defaultLockoutTimeoutMs` above.
  - `talkgroupFilter` (Optional): Array of Rdio Scanner talkgroup labels (case-insensitive) this detector processes, e.g. `["Fire Dispatch", "Derry Primary"]`. Empty array skips Rdio Scanner processing. A single string from older configs is still accepted and is saved as an array on the next UI save.
  - `talkgroupExclusive` (Optional): When `true`, the detector only runs on Rdio Scanner calls and is skipped for live audio.
  - `minRecordingLengthSec` (Optional): Sets min recording length on a per detector basis. See `minRecordingLengthSec` above.
  - `maxRecordingLengthSec` (Optional): Sets max recording length on a per detector basis. See `maxRecordingLengthSec` above.
###### Notifications
Notification settings are specified for each detector individually.
The `notifications` property is made up of two sections that use the same format: `preRecording` and `postRecording`.
`preRecording` notifications are sent as soon as the detector identifies a full match of all tones. `postRecording`
notifications are sent after recording is completed and have access to the recorded file.

###### Pushbullet
[Pushbullet.com](https://www.pushbullet.com/) allows users to install the Pushbullet Android/iOs app and receive
push notifications from FD Tone Notify. This is a *very fast* notification method. Pushbullet notifications are typically
delivered within seconds making Pushbullet ideal for `preRecording` notifications.  
  - `title`: Any string that serves as the title for the push notification. Typically a department/station name
  - `channelTag`: The channel tag to send the push notification to. **IMPORTANT Must provide a Pushbullet API key
  that owns the specified channel.** 
  - `body`: Body to include in the push notification. Can use `%d` to dynamically insert the date & time and `%tg` to insert the Rdio Scanner talkgroup the call arrived on (empty for live audio). `%tg` also works in `title`.
  
  When Pushbullet notifications are specified in `postRecording` the push notification will include the recorded
  dispatch audio. 
###### Pushover
[Pushover.net](https://pushover.net/) sends push notifications to the Pushover Android/iOS/desktop apps. Create an
Application at [pushover.net/apps/build](https://pushover.net/apps/build) to get an App Token (see
[Environment Variables and Secrets](#Environment-Variables-and-Secrets)), then find your User Key (or a Group Key to
notify multiple people) on your [Pushover dashboard](https://pushover.net/).
  - `title`: Any string that serves as the title for the notification. Typically a department/station name
  - `body`: Message text for the notification. Can use `%d` to dynamically insert the date & time and `%tg` for the Rdio Scanner talkgroup (also in `title`).
  - `user`: The Pushover User Key (or Group Key) to deliver to. **IMPORTANT Must be paired with the
  `FD_PUSHOVER_APP_TOKEN` secret for the Application that will send the notification.**
  - `priority` (Optional): Integer from `-2` (lowest) to `1` (high). Pushover's emergency priority (`2`, which requires
  acknowledgement) is not supported.
  - `sound` (Optional): A [Pushover notification sound](https://pushover.net/api#sounds) name, e.g. `siren`.

  When Pushover notifications are specified in `postRecording` the notification will include the recorded dispatch
  audio as an attachment.
###### Telegram
Sends notifications to a Telegram chat via a [Telegram bot](https://core.telegram.org/bots). Message
[@BotFather](https://t.me/BotFather) on Telegram to create a bot and get its Bot Token (see
[Environment Variables and Secrets](#Environment-Variables-and-Secrets)), then find the chat id to notify - for a
direct message to yourself or a private group, add the bot to the chat and use a tool like
[@userinfobot](https://t.me/userinfobot) or the Bot API's `getUpdates` to find the numeric chat id; for a public
channel, the `@channelusername` itself can be used.
  - `title`: Any string that serves as the title for the message. Typically a department/station name
  - `body`: Message text. Can use `%d` to dynamically insert the date & time and `%tg` for the Rdio Scanner talkgroup (also in `title`).
  - `chatId`: The Telegram chat id (numeric, or an `@channelusername` string) to deliver to.

  When Telegram notifications are specified in `postRecording` the message will include the recorded dispatch audio
  as an audio attachment.
###### Webhooks
Webhooks can be used to integrate FD Tone Notify into other software applications. Webhooks specified in the `preRecording`
section will POST JSON to the `address` specified with the following format.
```
{
    timestamp: 1614996124315,
    tones: [1000, 2000],
    matchAverages: [1001, 2001],
    filename: "1614996124315.wav",
    recordingRelPath: "./1614996124315.wav",
    detectorName: "Webhook Test Detector",
    custom: {}
}
```
Webhooks specified in `postRecording` section will POST to the address with multi-part-form-data including the recorded file.
The form data will also include all of the information above.

:information_source: For webhooks that require authentication FD Tone Notify supports populating headers with environment variables
using the following format `CUSTOM_ENV_VAR_` followed by the name of the variable. For example, `CUSTOM_ENV_VAR_AUTH_HEADER` 
to subsitute the value for the variable `AUTH_HEADER`. If the specified variable is not set `null` is used.

###### External Commands
External commands can be used to run any executable on the local machine. In the case of the Raspberry Pi an external
command could be configured to utilize the hardware GPIO pins to interact with the environment such as activating 
station alerting systems.

  - `command`: The full command to run. The following values can be used to add arguments. `[timestamp]`, `[detectorName]`,
  `[description]`, `[tones]`, `[matchAverages]`, `[filename]` `[recordingRelPath]` amd `[custom]`. Example:
  
            node ./rel/path/main.js [timestamp] \"[detectorName]\" \"[description]\" [tones] [matchAverages] [recordingRelPath] [custom]
  - `description`: A description that will be used while logging
  - `custom` (Optional): This value will be stringified to JSON and passed as the `[custom]` argument
   
###### Emails
Emails can be sent both for `preRecording` and `postRecording` notifications. Emails sent `postRecording` include the 
dispatch recording as an attachment. Email notifications can also be used to send text message notifications via 
carrier SMS gateways. For more information on SMS Gateways see [Wikipedia](https://en.wikipedia.org/wiki/SMS_gateway)

:information_source: Due to the nature of email, notifications may take several seconds to be delivered depending on 
the email provider/SMS Gateway.

:information_source: In order to be able to send email notifications it is necessary to configure several email secrets. The `email` section
in the config file must also be complete. See [Email](#Email - Required for Email Notifications)

  - 'to': A comma separated list of emails. Example: `5555555555@mms.att.net,test@example.com,person@example.com`
  - `bcc`:  A comma separated list of emails to bcc. See example above
  - `subject`: The subject line of the email notification
  - `text`: The text body of the email. HTML not supported. Can use `%d` to insert date and `%tg` to insert the Rdio Scanner talkgroup (also in `subject`)
  
:information_source: Multiple emails notification objects can be listed. Use this to send notifications with different 
subjects. Otherwise list recipients in the `to` or `bcc` fields.

:information_source: To get started quickly sending emails check out [Brevo](https://www.brevo.com/). 
Setup is free and easy. The free plan should be sufficient for most. The default config has the SMTP host
sent to use Brevo by default. Make sure to change this or orverride with an ENV var to suit your needs.

###### Example Full Notifications Configuration
```
 {
              "pushover": [
                {
                  "title": "Test Fire Department",
                  "body": "Tone Received %d",
                  "user": "u1a2b3c4d5e6f7g8h9",
                  "priority": 1,
                  "sound": "siren"
                }
              ],
              "telegram": [
                {
                  "title": "Test Fire Department",
                  "body": "Tone Received %d",
                  "chatId": "-1001234567890"
                }
              ],
              "webhooks": [
                {
                  "address": "http://localhost:8500/endpoint",
                  "headers": {"custom-header": "value", "from-env-var": "CUSTOM_ENV_VAR_AUTH_HEADER", "note":  "from-env-var set to value of 'AUTH_HEADER' environment var or null if the variable is not set"},
                  "custom": {
                    "anyObject": true
                  }
                },
                {
                  "address": "http://localhost:8500/other",
                }   
              ],
              "externalCommands": [
                {
                  "command": "node ./rel/path/main.js [timestamp] \"[detectorName]\" \"[description]\" [tones] [matchAverages] [recordingRelPath] [custom]",
                  "description": "fancy description for the logs",
                  "custom": {
                    "anyObject": true,
                    "notes": "This object will be stringified to JSON and passed as a command line argument"
                  }
                }
              ],
              "emails": [
                {
                  "to": "test@example.com,user@domain.com",
                  "bcc": "person@example.com,name@domain.com",
                  "subject": "Test Fire Department Tone Received",
                  "text": "Tone Received %d"
                },
                {
                  "to": "other@example.com,people@domain.com",
                  "bcc": "john.doe@example.com,jane.doe@domain.com",
                  "subject": "Test Fire Department Tone Received",
                  "text": "Tone Received %d"
                }
              ]
            }
```

##### Recording - Optional
This section configures where audio recordings are saved and automatic cleanup settings.
  - `directory`: The directory where recordings will be saved. Defaults to `./recordings`. The directory will be created automatically if it doesn't exist.
  - `autoDeleteOlderThanDays`: Number of days to keep recordings before automatically deleting them.  Defaults to `7` days. Set to `0` to disable auto-deletion and keep recordings forever.
  - Runs automatically at midnight

These settings can be overridden using environment variables `FD_RECORDING_DIRECTORY` and `FD_AUTO_DELETE_RECORDINGS_OLDER_THAN_DAYS`.

##### Coralogix - Optional
Configure this section to use [Coralogix](https://coralogix.com/) for remote logging. 
##### Email - Required for Email Notifications
This section is required to enable the sending of Email notifications. 
  - `from`: The email address to send email from. For Sendgrid this email *must* be configured & validated in the account.
  - `host`: SMTP host for sending email. For Sendgrid use `smtp.sendgrid.net`.
  - `port`: The SMTP port for sending email notifications. `465` for Sendgrid secure
  - `secure`: Please don't set this to false. Make sure to use the port corresponding to your secure setting.
  
:information_source: It is also necessary to configure Email secrets. 
See [Environment Variables and Secrets](#Environment-Variables-and-Secrets)

### Command Line Options
```
Usage: fd-tone-notify [options]

Options:
  --all-tone-detector    Secondary functionality: Instead of reading the config file and sending notifications when specific tones are detected this option activates multi
                         tone detector mode. In this mode the frequency spectrum from 300Hz to 4000Hz is monitored. When a multi tone is detected the result is logged to the
                         console. Use this mode to determine the frequencies to monitor and enter the results in the "tones" parameter for the corresponding department.
  --test-notifications   Send test notifications. This is only designed to test the configuration. If using emails only an email will be sent (no attachement) this  is normal.
  --debug                Overrides FD_LOG_LEVEL environment var forcing the log level to debug
  --silly                Overrides FD_LOG_LEVEL environment var forcing the log level to silly
  --instance-name        Overrides NODE_APP_INSTANCE environment allowing different config files for different instances running on the same machine. Example:
                         "--instance-name my-fd" will load config files default-my-fd.json and local-my-fd.json
  --web-server           Starts the webserver. The webserver provides remote monitoring capability and ability to listen to live audio
  --port <port>          Overrides FD_PORT environment var setting the port for the web server. Has no effect without --web-server option. Default port 3000
  --secrets-file <path>  Path to secrets file. By default secrets will be loaded from config/secrets.json. Use this option to specify a different path
  --force-secrets-file   Using this option forces all secrets to be read from the secrets file (Either the default or the path specified by --secrets-path). Values from
                         environment variables will be disregarded. If the file cannot be loaded or parsed the application will exit with code 99 indicating an invalid
                         secrets configuration.
  --recording-directory <path>  Overrides FD_RECORDING_DIRECTORY environment var setting the directory where recordings are saved
  --auto-delete-recording-age-days <days>  Overrides FD_AUTO_DELETE_RECORDINGS_OLDER_THAN_DAYS environment var setting how many days to keep recordings (0 = forever)
  --detect-from-files <paths>  Detect tones from audio files. Provide comma-separated list of file paths or directories containing WAV files. Outputs JSON results to stdout for piping
  --suppress-logging     Disables logging to console. Logging will still be written to file. Automatically enabled when --detect-from-files option is set
  -h, --help             display help for command
```  

### Environment Variables and Secrets
Secrets can either be loaded from environment variables or a static secrets file. By default the secrets file is located
at `./config/secrets.json`. For most users adding values to the `secrets.json` is the easiest method. The same secret names
are used as environment and in the `secrets.json`. :information_source: Remember to rename `secrets.template.json` to 
`secrets.json`

 - `FD_PUSHBULLET_API_KEY`: The API key for Pushbullet. This API key must be the owner/creator of the channel tags 
 used to send notifications. After setting up a Pushbullet account use the Create Access Token button on the
  [Account Page](https://www.pushbullet.com/#settings/account) to get an API Key
 - `FD_PUSHOVER_APP_TOKEN`: The Application Token for Pushover. Create an Application at
  [pushover.net/apps/build](https://pushover.net/apps/build) to get one. Each notification's recipient (`user` -
  a User or Group Key) is set per-notification in the config file, not here - see [Pushover](#Pushover) above.
 - `FD_TELEGRAM_BOT_TOKEN`: The Bot Token for Telegram. Message [@BotFather](https://t.me/BotFather) on Telegram to
  create a bot and get one. Each notification's recipient (`chatId`) is set per-notification in the config file, not
  here - see [Telegram](#Telegram) above.
 - `FD_CORALOGIX_PRIVATE_KEY`: If using Coralogix enter the Private Key here
 - `FD_SMTP_USERNAME`: The SMTP username. For Sendgrid this will always be `apikey`
 - `FD_SMTP_PASSWORD`: The SMTP password. For Sendgrid this an API Key. Sendgrid API keys can be created
  [here](https://app.sendgrid.com/settings/api_keys).
 - `FD_RECORDING_DIRECTORY`: The directory where audio recordings are saved. Defaults to `./recordings`
 - `FD_AUTO_DELETE_RECORDINGS_OLDER_THAN_DAYS`: Number of days to keep recordings before auto-deletion. Defaults to `7`. Set to `0` to disable. 
 - `FD_DETECTION_WEBHOOK_URL`: If set, every tone detection (mic, file upload, or Rdio ingest) POSTs an HMAC-signed JSON payload to this URL - see [docs/api.md](./docs/api.md#system-wide-detection-webhook)
 - `FD_DETECTION_WEBHOOK_SECRET`: HMAC-SHA256 signing secret used to sign the `FD_DETECTION_WEBHOOK_URL` payloads
  
:information_source: Environment variables override values set by secrets file. To change this behavior use the 
`--force-secrets-file` option.

:information_source: An alternative secrets file can be specified at runtime using the `--secrets-file <path>` option.

:bulb: To help debug the secrets that are loaded use the `--silly` option. When starting FD Tone Notify the source of each
secret will be logged to the console.

### Recording Management and Auto-Cleanup

FD Tone Notify includes automatic recording management features to help organize and maintain your audio recordings:

#### Recording Directory
- All recordings are saved to a configurable directory (default: `./recordings`)
- Recordings are named with format: `{timestamp}-{detector-name}.wav` (e.g., `1625097600000-Fire-Station-1.wav`)
- Recordings are converted to MP3 format automatically if ffmpeg is available

#### Automatic Cleanup
- Recordings older than the specified number of days are automatically deleted
- Cleanup runs on application startup and then daily at midnight
- Default retention period is 7 days
- Set to `0` days to disable auto-deletion and keep recordings forever
- Only audio files (.wav, .mp3, .m4a, .ogg, .flac) are deleted during cleanup
- Non-audio files in the recording directory are preserved

#### Configuration Examples

**Environment Variables:**
```bash
# Set custom recording directory
FD_RECORDING_DIRECTORY=/var/recordings/fire-dept

# Keep recordings for 30 days
FD_AUTO_DELETE_RECORDINGS_OLDER_THAN_DAYS=30

# Disable auto-deletion (keep forever)
FD_AUTO_DELETE_RECORDINGS_OLDER_THAN_DAYS=0
```

**Command Line:**
```bash
# Start with custom recording settings
fd-tone-notify --recording-directory /var/recordings --auto-delete-recording-age-days 14

# Disable auto-deletion via command line
fd-tone-notify --auto-delete-recording-age-days 0
```

:information_source: Command line arguments override environment variables, which override configuration file settings.

#### Complete List of Environment Variables
  - FD_AUDIO_DISABLED: Overrides `config.audio.disabled` (set to "true" to disable audio input)
  - FD_INPUT_DEVICE: Overrides `config.audio.inputDevice`
  - FD_SAMPLE_RATE: Overrides `config.audio.sampleRate`
  - FD_FREQ_SCALE_FACTOR: Overrides `config.audio.frequencyScaleFactor`
  - FD_CHANNELS: Overrides `config.audio.channels`
  - FD_SILENCE_AMPLITUDE: Overrides `config.audio.silenceAmplitude`
  - FD_MIN_RECORDING_LENGTH_SEC: Overrides `config.detection.minRecordingLengthSec`
  - FD_CORALOGIX_APPLICATION_NAME: Set the input device. Overrides `config.coralogix.applicationName`
  - FD_CORALOGIX_SUBSYSTEM_NAME: Set the input device. Overrides `config.coralogix.subsystemName`
  - FD_CORALOGIX_PRIVATE_KEY: Set the private key for coralogix. Overrides `secrets.FD_CORALOGIX_PRIVATE_KEY`
  - FD_PUSHBULLET_API_KEY: Api key for Pushbullet. Overrides `secrets.FD_PUSHBULLET_API_KEY`
  - FD_PUSHOVER_APP_TOKEN: Application token for Pushover. Overrides `secrets.FD_PUSHOVER_APP_TOKEN`
  - FD_TELEGRAM_BOT_TOKEN: Bot token for Telegram. Overrides `secrets.FD_TELEGRAM_BOT_TOKEN`
  - FD_SMTP_USERNAME: Overrides `secrets.FD_PUSHBULLET_API_KEY`
  - FD_SMTP_PASSWORD: Overrides `secrets.FD_PUSHBULLET_API_KEY`
  - FD_RECORDING_DIRECTORY: Overrides `config.recording.directory`
  - FD_AUTO_DELETE_RECORDINGS_OLDER_THAN_DAYS: Overrides `config.recording.autoDeleteOlderThanDays`
  - FD_DETECTION_WEBHOOK_URL: URL for the system-wide, HMAC-signed detection webhook (fires on every tone detection). Unset = disabled. See [docs/api.md](./docs/api.md#system-wide-detection-webhook)
  - FD_DETECTION_WEBHOOK_SECRET: HMAC-SHA256 signing secret for `FD_DETECTION_WEBHOOK_URL`. Overrides `secrets.FD_DETECTION_WEBHOOK_SECRET`
  
