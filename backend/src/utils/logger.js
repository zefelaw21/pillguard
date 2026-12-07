/**
 * Simple logger — compatible with Node.js v24.
 * Replaces Winston to avoid the logform/colorize incompatibility.
 */

const fs = require('fs');
const path = require('path');

const logDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });

const logFile = path.join(logDir, 'app.log');
const errorFile = path.join(logDir, 'error.log');

const LEVEL = process.env.LOG_LEVEL || 'info';
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const shouldLog = (level) => (LEVELS[level] ?? 2) <= (LEVELS[LEVEL] ?? 2);

const colors = {
  error: '\x1b[31m', // red
  warn:  '\x1b[33m', // yellow
  info:  '\x1b[36m', // cyan
  debug: '\x1b[90m', // grey
  reset: '\x1b[0m',
};

const formatLine = (level, message, meta) => {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const metaStr = meta && Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
  return `[${ts}] ${level.toUpperCase()}: ${message}${metaStr}`;
};

const writeToFile = (file, line) => {
  try {
    fs.appendFileSync(file, line + '\n');
  } catch { /* non-critical */ }
};

const log = (level, message, meta) => {
  if (!shouldLog(level)) return;
  const line = formatLine(level, message, meta);

  // Console output with colour
  const c = colors[level] || '';
  console.log(`${c}${line}${colors.reset}`);

  // File output
  writeToFile(logFile, line);
  if (level === 'error') writeToFile(errorFile, line);
};

const logger = {
  error: (msg, meta) => log('error', msg, meta),
  warn:  (msg, meta) => log('warn',  msg, meta),
  info:  (msg, meta) => log('info',  msg, meta),
  debug: (msg, meta) => log('debug', msg, meta),
  // morgan stream
  stream: { write: (msg) => log('info', msg.trim(), null) },
};

module.exports = logger;
