// aim_mode.js - Saf nisan modu (AIMMODE) denetleyicisi (DOM/Canvas yok).
// Kart bagliyken istenen modu (HOLD / FREE) gonderir, onay bekler, zaman asiminda
// tekrar dener ve BOOT sonrasinda istenen modu yeniden iletir.

export const ACK_TIMEOUT_MS = 1000; // onay bekleme suresi, ms
export const ACK_RETRIES = 3;       // onay gelmezse en fazla tekrar gonderim sayisi, adet

const VALID_MODES = new Set(['HOLD', 'FREE']);

function formatCommand(mode) {
  return `AIMMODE,${mode}`;
}

/**
 * Nisan modu denetleyicisi olusturur.
 *
 * @param {object} [opts]
 * @param {(line: string) => void} [opts.send]    Karta satiri gonderen fonksiyon ('\n' olmadan)
 * @param {(state: object) => void} [opts.onState] Durum degistiginde cagrilir
 */
export function createAimModeController({ send = null, onState = null } = {}) {
  let connected = false;
  let desired = 'HOLD';
  let confirmed = null;
  let pending = false;
  let failed = false;

  let retries = 0;
  let lastNowMs = null;
  let lastSentMs = null;

  function getState() {
    return {
      desired,
      confirmed,
      pending,
      failed,
    };
  }

  function notify() {
    if (onState) {
      onState(getState());
    }
  }

  function beginSend() {
    pending = true;
    failed = false;
    retries = 0;
    lastSentMs = lastNowMs;
    if (send) {
      send(formatCommand(desired));
    }
    notify();
  }

  function setDesired(mode) {
    if (!VALID_MODES.has(mode)) {
      throw new RangeError(`Gecersiz nisan modu: ${String(mode)}`);
    }
    if (mode === desired) {
      return;
    }
    desired = mode;
    if (connected) {
      beginSend();
    } else {
      notify();
    }
  }

  function onConnected() {
    connected = true;
    confirmed = null;
    beginSend();
  }

  function onDisconnected() {
    const changed = connected || confirmed !== null || pending || failed;
    connected = false;
    confirmed = null;
    pending = false;
    failed = false;
    retries = 0;
    lastSentMs = null;
    if (changed) {
      notify();
    }
  }

  function onBoot() {
    if (!connected) {
      return;
    }
    // Kart resetlenince HOLD'a doner; istenen modu yeniden gonder.
    confirmed = null;
    beginSend();
  }

  function onAck(free) {
    if (!connected) {
      return;
    }
    const ackMode = free ? 'FREE' : 'HOLD';
    const prevConfirmed = confirmed;
    const prevPending = pending;
    const prevFailed = failed;

    confirmed = ackMode;
    if (ackMode === desired) {
      pending = false;
      failed = false;
      retries = 0;
      lastSentMs = null;
    }

    if (confirmed !== prevConfirmed || pending !== prevPending || failed !== prevFailed) {
      notify();
    }
  }

  function tick(nowMs) {
    if (!Number.isFinite(nowMs)) {
      return;
    }
    lastNowMs = nowMs;

    if (!connected || !pending) {
      return;
    }
    if (lastSentMs === null) {
      lastSentMs = nowMs;
      return;
    }
    if (nowMs - lastSentMs < ACK_TIMEOUT_MS) {
      return;
    }

    if (retries < ACK_RETRIES) {
      retries += 1;
      lastSentMs = nowMs;
      if (send) {
        send(formatCommand(desired));
      }
      return;
    }

    pending = false;
    failed = true;
    lastSentMs = null;
    notify();
  }

  return {
    setDesired,
    onConnected,
    onDisconnected,
    onBoot,
    onAck,
    tick,
    getState,
  };
}
