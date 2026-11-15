const  Coralogix = require("coralogix-logger");
const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const {isMainThread} = require('worker_threads');
const chalk = require('chalk');
let logger;
let webSocketTransport;
const {CoralogixWinstonTransport} = require("./CoralogixWinstonTransport");
const WebSocketTransport = require("./WebSocketTransport");
const CORALOGIX_PRIVATE_KEY = process.env.FD_CORALOGIX_PRIVATE_KEY;
const moment = require('moment');
const config = require('config');
const suppressStdout = require("./logger.suppress.stdout");

let coralogixConfig;
if(CORALOGIX_PRIVATE_KEY){
    coralogixConfig = new Coralogix.LoggerConfig({
        applicationName: config.coralogix.applicationName,
        privateKey: CORALOGIX_PRIVATE_KEY,
        subsystemName: config.coralogix.subsystemName,
    });
}

//Check if console output should be disabled
const suppressStdOut = suppressStdout();

let alignColorsAndTime = winston.format.combine(
    winston.format.colorize({
        all:true
    }),
    winston.format.printf(
        info => `${moment().format("MMM-DD-YYYY HH:mm:ss")} ${info.level} : ${info.message}`
    )
);

const ANSI_COLOR = /\x1b\[[0-9;]*m/g;
const fileFormat = winston.format.combine(
    winston.format.timestamp({
        format: "YYYY-MM-DD HH:mm:ss.SSS"
    }),
    // Relayed child-process lines arrive already colorized; keep the files plain text
    winston.format.printf(
        info => `${info.timestamp}  ${info.level} : ${String(info.message).replace(ANSI_COLOR, '')}`
    )
);

const LOG_DIRECTORY = path.join(__dirname, '..', 'logs');
const LOG_RETENTION = '14d';

/**
 * Which process is logging. The launcher, manager and backend all load this module, and
 * each needs its own file: date-based rotation is not safe with several processes renaming
 * and deleting the same file.
 */
function logRole() {
    const script = path.basename(process.argv[1] || 'fdtn', '.js');
    if (script === 'index')
        return process.argv.includes('--legacy') ? 'backend' : 'launcher';
    return script; // 'manager', 'mocha', ...
}

if(!logger) {
    const levels = winston.config.syslog.levels;
    levels.silly = 8;
    levels.success = levels.info; // Map success to info level
    const role = logRole();
    const transports = [];
    // Recording worker threads (a new one every 15 minutes) skip the file: several of them
    // rotating one file would race. Their console output reaches the backend's stdout, which
    // the manager writes into manager-*.log.
    if (isMainThread) {
        // logs/<role>-YYYY-MM-DD.log, one file per day; older days are gzipped and
        // anything past LOG_RETENTION is deleted.
        transports.push(new DailyRotateFile({
            dirname: LOG_DIRECTORY,
            filename: `${role}-%DATE%.log`,
            datePattern: 'YYYY-MM-DD',
            zippedArchive: true,
            maxFiles: LOG_RETENTION,
            auditFile: path.join(LOG_DIRECTORY, `.${role}-audit.json`),
            level: 'info',
            format: fileFormat
        }));
    }

    consoleTransport = new winston.transports.Console({
        format: alignColorsAndTime,
    });
    if(!suppressStdOut)
        transports.push(consoleTransport);

    if(CORALOGIX_PRIVATE_KEY) {
        transports.push(new CoralogixWinstonTransport({
            level: 'info',
            config: coralogixConfig,
        }));
    }

    // Add WebSocket transport for live streaming to web clients
    webSocketTransport = new WebSocketTransport({
        level: 'silly'
    });
    transports.push(webSocketTransport);

    logger = winston.createLogger({
        levels: levels,
        level: process.env.FD_LOG_LEVEL ? process.env.FD_LOG_LEVEL : "info",
        format: winston.format.json(),
        transports
    });
    logger.silly(chalk.bold.blue.bgGray('Starting Logging'));
}

/**
 * Set the WebSocket manager for live log streaming
 */
function setWebSocketManager(webSocketManager) {
    if (webSocketTransport) {
        webSocketTransport.setWebSocketManager(webSocketManager);
    }
}

module.exports = logger;
module.exports.setWebSocketManager = setWebSocketManager;