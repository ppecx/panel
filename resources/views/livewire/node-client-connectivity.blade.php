<div
    x-data="{
        status: 'loading',
        async check() {
            try {
                await fetch('{{ $httpUrl }}', { mode: 'no-cors', signal: AbortSignal.timeout(5000) });
            } catch (e) {
                this.status = 'offline';
                return;
            }

            @if ($wsUrl && $wsToken)
                try {
                    await new Promise((resolve, reject) => {
                        const ws = new WebSocket('{{ $wsUrl }}');
                        let settled = false;

                        const finish = (error = null) => {
                            if (settled) {
                                return;
                            }

                            settled = true;
                            clearTimeout(timeout);
                            ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
                            ws.close();

                            if (error) {
                                reject(error);
                            } else {
                                resolve();
                            }
                        };

                        const timeout = setTimeout(() => finish(new Error('timeout')), 10000);

                        ws.onerror = () => {
                            finish(new Error('ws_error'));
                        };

                        // Wings closes a suspended server's socket with 4409 before auth,
                        // which still proves the websocket reached Wings
                        ws.onclose = (event) => {
                            finish(event.code === 4409 ? null : new Error('ws_closed'));
                        };

                        ws.onopen = () => {
                            try {
                                ws.send(JSON.stringify({ event: 'auth', args: ['{{ $wsToken }}'] }));
                            } catch (e) {
                                finish(e);
                            }
                        };

                        ws.onmessage = (event) => {
                            try {
                                const data = JSON.parse(event.data);
                                if (data.event === 'auth success') {
                                    finish();
                                }
                            } catch (e) {
                                finish(e);
                            }
                        };
                    });
                    this.status = 'online';
                } catch (e) {
                    this.status = 'warning';
                }
            @else
                this.status = 'online-no-ws';
            @endif
        }
    }"
    x-init="check()"
>
    <div x-show="status === 'loading'" x-cloak>
        {!! $loadingIcon !!}
    </div>
    <div x-show="status === 'offline'" x-cloak>
        {!! $offlineIcon !!}
    </div>
    <div x-show="status === 'online'" x-cloak>
        {!! $onlineIcon !!}
    </div>
    <div x-show="status === 'warning'" x-cloak>
        {!! $warningIcon !!}
    </div>
    <div x-show="status === 'online-no-ws'" x-cloak>
        {!! $onlineNoWsIcon !!}
    </div>
</div>
