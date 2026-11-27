# Node client WebSocket tests

Run the component logic tests with Node.js 22 or newer:

```sh
node --test tests/Browser/NodeClientWebSocket.test.mjs
```

The tests execute the JavaScript from the Blade view with controlled HTTP and
WebSocket behavior. They need no npm dependencies, running PHP application,
database, Wings instance, or credentials. The UI workflow runs the suite on
Node.js 22 and 24.

Coverage includes constructor failure, early closes, invalid messages, send
failure, timeout cleanup, socket errors, authentication success, suspended
servers, and HTTP failure before the socket opens.

These are isolated component logic tests. They do not replace rendering through
Laravel or a browser check against a real WebSocket server.
