/**
 * Wait for Baileys' pre-authentication handshake signal before requesting a
 * phone-number pairing code. The QR event means pairing references are ready;
 * a post-login `connection: open` event is deliberately not required here.
 */
function waitForPairingReady(socket, timeoutMs = 45000) {
    return new Promise(resolve => {
        let settled = false;
        let timer;

        const finish = result => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (typeof socket.ev?.off === 'function') {
                socket.ev.off('connection.update', onUpdate);
            } else if (typeof socket.ev?.removeListener === 'function') {
                socket.ev.removeListener('connection.update', onUpdate);
            }
            resolve(result);
        };

        const onUpdate = update => {
            if (update?.qr) {
                finish({ ready: true, qr: update.qr });
            } else if (update?.connection === 'close') {
                finish({
                    ready: false,
                    error: update.lastDisconnect?.error || new Error('Socket closed before WhatsApp pairing became ready')
                });
            }
        };

        socket.ev?.on('connection.update', onUpdate);
        timer = setTimeout(
            () => finish({ ready: false, error: new Error('Timed out waiting for WhatsApp pairing readiness') }),
            timeoutMs
        );
    });
}

function withTimeout(promise, timeoutMs, message = 'Operation timed out') {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
        Promise.resolve(promise).then(
            value => {
                clearTimeout(timer);
                resolve(value);
            },
            error => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });
}

module.exports = { waitForPairingReady, withTimeout };
