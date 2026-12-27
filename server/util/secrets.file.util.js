const crypto = require('crypto');
const fs = require('fs').promises;
const log = require('../../util/logger');
// Referenced via the module object (not destructured) so tests can stub getSecretsFilePath().
const configFileUtil = require('./config.file.util');

/**
 * The only place the running server reads or writes config/secrets.json.
 *
 * fs.writeFile() empties the file before it fills it, so a read during a write
 * sees an empty or partial file. That used to reject valid API keys (401) when
 * uploads overlapped, and could overwrite the stored secrets with nothing.
 * Every access here takes a turn in one queue, and writes replace the file
 * whole, so readers in other processes never see a partial file either.
 */

const RENAME_ATTEMPTS = 5;
const RENAME_RETRY_MS = 20;

let queue = Promise.resolve();

function _inTurn(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
}

async function _read() {
    let data;
    try {
        data = await fs.readFile(configFileUtil.getSecretsFilePath(), 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return {}; // No secrets saved yet
        throw error;
    }
    return JSON.parse(data);
}

async function _write(secrets) {
    const secretsPath = configFileUtil.getSecretsFilePath();
    const tempPath = `${secretsPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const existing = await fs.stat(secretsPath).catch(() => null);
    const mode = existing ? existing.mode & 0o777 : 0o600;

    try {
        await fs.writeFile(tempPath, JSON.stringify(secrets, null, 2), { mode });
        await _replace(tempPath, secretsPath);
    } catch (error) {
        await fs.unlink(tempPath).catch(() => {});
        throw error;
    }
}

// Windows refuses to replace a file that another program has open, so try again briefly.
async function _replace(from, to) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await fs.rename(from, to);
        } catch (error) {
            if (attempt >= RENAME_ATTEMPTS || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
            await new Promise(resolve => setTimeout(resolve, RENAME_RETRY_MS));
        }
    }
}

/**
 * Read the secrets file. Returns {} if it can't be read or parsed: use
 * updateSecretsFile() for changes, never a read followed by a write.
 * @returns {Promise<Object>}
 */
function readSecretsFile() {
    return _inTurn(async () => {
        try {
            return await _read();
        } catch (error) {
            log.warning(`Failed to read secrets file: ${error.message}`);
            return {};
        }
    });
}

/**
 * Change the secrets file. Rejects, leaving the file as it was, if the
 * existing file can't be read.
 * @param {function(Object): *} change - modifies the secrets object in place.
 *   Return false to leave the file alone.
 * @returns {Promise<*>} whatever change() returned
 */
function updateSecretsFile(change) {
    return _inTurn(async () => {
        const secrets = await _read();
        const result = change(secrets);
        if (result !== false) await _write(secrets);
        return result;
    });
}

module.exports = { readSecretsFile, updateSecretsFile };
