const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { waitForPairingReady, withTimeout } = require('../lib/pairing-readiness');

test('resolves ready after Baileys emits the QR handshake signal', async () => {
    const ev = new EventEmitter();
    const ready = waitForPairingReady({ ev }, 100);

    ev.emit('connection.update', { qr: 'handshake-signal' });

    assert.deepEqual(await ready, { ready: true, qr: 'handshake-signal' });
    assert.equal(ev.listenerCount('connection.update'), 0);
});

test('removes the readiness listener with off when removeListener is unavailable', async () => {
    const ev = new EventEmitter();
    ev.removeListener = undefined;
    const ready = waitForPairingReady({ ev }, 100);

    ev.emit('connection.update', { qr: 'baileys-off-signal' });

    assert.deepEqual(await ready, { ready: true, qr: 'baileys-off-signal' });
    assert.equal(ev.listenerCount('connection.update'), 0);
});

test('returns the underlying error when the socket closes before readiness', async () => {
    const ev = new EventEmitter();
    const cause = new Error('Connection Closed');
    const ready = waitForPairingReady({ ev }, 100);

    ev.emit('connection.update', {
        connection: 'close',
        lastDisconnect: { error: cause }
    });

    const result = await ready;
    assert.equal(result.ready, false);
    assert.equal(result.error, cause);
    assert.equal(ev.listenerCount('connection.update'), 0);
});

test('returns a clear timeout error when no readiness event arrives', async () => {
    const ev = new EventEmitter();
    const result = await waitForPairingReady({ ev }, 5);

    assert.equal(result.ready, false);
    assert.match(result.error.message, /Timed out waiting for WhatsApp pairing readiness/);
    assert.equal(ev.listenerCount('connection.update'), 0);
});

test('returns a pairing code when the request finishes before its deadline', async () => {
    assert.equal(await withTimeout(Promise.resolve('ABCD1234'), 100), 'ABCD1234');
});

test('rejects a pairing-code request that remains pending past its deadline', async () => {
    await assert.rejects(
        withTimeout(new Promise(() => {}), 5, 'Timed out waiting for WhatsApp pairing code'),
        /Timed out waiting for WhatsApp pairing code/
    );
});
