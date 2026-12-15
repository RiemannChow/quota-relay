const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

export function createLogger(level = 'info') {
  const threshold = LEVELS[level] ?? LEVELS.info;
  const emit = (name, message, meta) => {
    if (LEVELS[name] < threshold) return;
    const line = JSON.stringify({ ts: new Date().toISOString(), level: name, message, ...(meta ?? {}) });
    (name === 'error' ? process.stderr : process.stdout).write(line + '\n');
  };
  return {
    debug: (message, meta) => emit('debug', message, meta),
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
  };
}

export function redact(value) {
  if (value === undefined || value === null || value === '') return '';
  const text = String(value);
  return text.length <= 8 ? '****' : `${text.slice(0, 4)}****${text.slice(-4)}`;
}
