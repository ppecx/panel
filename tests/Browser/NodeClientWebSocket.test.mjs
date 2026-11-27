// Run with: node --test tests/Browser/NodeClientWebSocket.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const template = readFileSync(new URL('../../resources/views/livewire/node-client-connectivity.blade.php', import.meta.url), 'utf8');

async function start({ constructorError, sendError, fetchError } = {}) {
    const timers = new Map();
    const sockets = [];
    let timerId = 0;
    const code = template.match(/x-data="([\s\S]*?)"\s+x-init=/)[1]
        .replace(/@if \(\$wsUrl && \$wsToken\)([\s\S]*?)@else([\s\S]*?)@endif/, '$1')
        .replaceAll('{{ $httpUrl }}', 'https://wings.example.test')
        .replaceAll('{{ $wsUrl }}', 'wss://wings.example.test/api/servers/test/ws')
        .replaceAll('{{ $wsToken }}', 'test-token');

    class Socket {
        constructor() {
            if (constructorError) throw constructorError;
            this.readyState = 0;
            this.closeCount = 0;
            sockets.push(this);
        }

        send(message) {
            if (sendError) throw sendError;
            this.message = JSON.parse(message);
        }

        close() {
            this.readyState = 3;
            this.closeCount++;
        }
    }

    const state = runInNewContext(`(${code})`, {
        fetch: async () => {
            if (fetchError) throw fetchError;
            return { status: 401 };
        },
        AbortSignal,
        WebSocket: Socket,
        setTimeout: (callback) => {
            timers.set(++timerId, callback);
            return timerId;
        },
        clearTimeout: (id) => timers.delete(id),
    });
    const pending = state.check();
    await new Promise((resolve) => setImmediate(resolve));

    return { state, pending, timers, sockets };
}

async function settled(probe) {
    const completed = await Promise.race([
        probe.pending.then(() => true),
        new Promise((resolve) => setImmediate(() => resolve(false))),
    ]);
    assert.equal(completed, true, 'the probe should settle without waiting for its timeout');
}

function cleaned(probe) {
    assert.equal(probe.timers.size, 0, 'the timeout should be cleared');
    for (const socket of probe.sockets) {
        for (const event of ['onopen', 'onmessage', 'onerror', 'onclose']) {
            assert.equal(socket[event], null, `${event} should be detached`);
        }
    }
}

test('constructor failure leaves no pending timeout', async () => {
    const probe = await start({ constructorError: new Error('blocked WebSocket') });
    await settled(probe);
    assert.equal(probe.state.status, 'warning');
    assert.equal(probe.sockets.length, 0);
    cleaned(probe);
});

for (const code of [1000, 1006, 4001]) {
    test(`socket close ${code} before authentication warns immediately`, async () => {
        const probe = await start();
        probe.sockets[0].readyState = 3;
        probe.sockets[0].onclose({ code });
        await settled(probe);
        assert.equal(probe.state.status, 'warning');
        cleaned(probe);
    });
}

for (const data of ['not JSON', 'null']) {
    test(`invalid authentication message ${JSON.stringify(data)} is handled`, async () => {
        const probe = await start();
        assert.doesNotThrow(() => probe.sockets[0].onmessage({ data }));
        await settled(probe);
        assert.equal(probe.state.status, 'warning');
        assert.equal(probe.sockets[0].closeCount, 1);
        cleaned(probe);
    });
}

test('authentication send failure warns and releases the socket', async () => {
    const probe = await start({ sendError: new Error('socket is closing') });
    assert.doesNotThrow(() => probe.sockets[0].onopen());
    await settled(probe);
    assert.equal(probe.state.status, 'warning');
    cleaned(probe);
});

test('timeout releases the socket and its handlers', async () => {
    const probe = await start();
    assert.equal(probe.timers.size, 1);
    [...probe.timers.values()][0]();
    await settled(probe);
    assert.equal(probe.state.status, 'warning');
    assert.equal(probe.sockets[0].closeCount, 1);
    cleaned(probe);
});

test('socket errors warn and release all handlers', async () => {
    const probe = await start();
    probe.sockets[0].onerror();
    await settled(probe);
    assert.equal(probe.state.status, 'warning');
    cleaned(probe);
});

test('authentication succeeds after an unrelated valid message', async () => {
    const probe = await start();
    const socket = probe.sockets[0];
    socket.onopen();
    assert.deepEqual(socket.message, { event: 'auth', args: ['test-token'] });
    socket.onmessage({ data: JSON.stringify({ event: 'status', args: ['running'] }) });
    assert.equal(probe.state.status, 'loading');
    socket.onmessage({ data: JSON.stringify({ event: 'auth success' }) });
    await settled(probe);
    assert.equal(probe.state.status, 'online');
    assert.equal(socket.closeCount, 1);
    assert.equal(probe.timers.size, 0);
});

test('a suspended server remains reachable', async () => {
    const probe = await start();
    probe.sockets[0].readyState = 3;
    probe.sockets[0].onclose({ code: 4409 });
    await settled(probe);
    assert.equal(probe.state.status, 'online');
    assert.equal(probe.timers.size, 0);
});

test('HTTP failure never starts a WebSocket probe', async () => {
    const probe = await start({ fetchError: new TypeError('network failure') });
    await settled(probe);
    assert.equal(probe.state.status, 'offline');
    assert.equal(probe.sockets.length, 0);
    assert.equal(probe.timers.size, 0);
});
