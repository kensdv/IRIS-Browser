import net from "net";

/**
 * Chromium cannot take proxy credentials in --proxy-server, and it has no
 * SOCKS5 username/password support over CDP. IRIS therefore starts a tiny
 * loopback relay that authenticates to the real proxy and exposes a plain
 * local endpoint to Chromium.
 */

export interface ProxyRelay {
  port: number;
  close(): void;
}

export interface RelayUpstream {
  type: "http" | "socks5";
  host: string;
  port: number;
  username: string;
  password: string;
}

function ipv4Address(host: string, port: number): Buffer {
  const parts = host.split(".").map((part) => Number(part) & 0xff);
  return Buffer.from([1, parts[0], parts[1], parts[2], parts[3], (port >> 8) & 0xff, port & 0xff]);
}

function domainAddress(host: string, port: number): Buffer {
  const name = Buffer.from(host, "utf8");
  return Buffer.concat([
    Buffer.from([3, name.length]),
    name,
    Buffer.from([(port >> 8) & 0xff, port & 0xff])
  ]);
}

function socksAddress(host: string, port: number): Buffer {
  return net.isIPv4(host) ? ipv4Address(host, port) : domainAddress(host, port);
}

function socksReply(code: number): Buffer {
  return Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0]);
}

function startSocks5Relay(upstream: RelayUpstream): Promise<ProxyRelay> {
  const server = net.createServer((client) => {
    client.on("error", () => client.destroy());
    let buffer = Buffer.alloc(0);
    let phase: "greeting" | "request" | "upstream" | "piping" = "greeting";
    let upstreamSocket: net.Socket | undefined;
    let upstreamPhase: "method" | "auth" | "reply" = "method";
    let upstreamBuffer = Buffer.alloc(0);
    let requestAddress = Buffer.alloc(0);
    let leftover = Buffer.alloc(0);

    const fail = (code: number) => {
      try {
        client.write(socksReply(code));
      } catch {
        // Client already gone.
      }
      client.destroy();
      upstreamSocket?.destroy();
    };

    const sendConnect = () => {
      if (!upstreamSocket) return;
      upstreamSocket.write(Buffer.concat([Buffer.from([5, 1, 0]), requestAddress]));
      upstreamPhase = "reply";
    };

    const readUpstream = (chunk: Buffer) => {
      if (phase === "piping") {
        client.write(chunk);
        return;
      }
      upstreamBuffer = Buffer.concat([upstreamBuffer, chunk]);

      if (upstreamPhase === "method") {
        if (upstreamBuffer.length < 2) return;
        const method = upstreamBuffer[1];
        upstreamBuffer = upstreamBuffer.subarray(2);
        if (method === 0x02 && upstream.username) {
          const user = Buffer.from(upstream.username, "utf8");
          const pass = Buffer.from(upstream.password, "utf8");
          upstreamSocket!.write(
            Buffer.concat([
              Buffer.from([1, user.length]),
              user,
              Buffer.from([pass.length]),
              pass
            ])
          );
          upstreamPhase = "auth";
          return;
        }
        if (method === 0x00) {
          sendConnect();
          return;
        }
        fail(1);
        return;
      }

      if (upstreamPhase === "auth") {
        if (upstreamBuffer.length < 2) return;
        const status = upstreamBuffer[1];
        upstreamBuffer = upstreamBuffer.subarray(2);
        if (status !== 0) {
          fail(1);
          return;
        }
        sendConnect();
        return;
      }

      // CONNECT reply. Length depends on the address type in the reply.
      if (upstreamBuffer.length < 5) return;
      const atyp = upstreamBuffer[3];
      const addressLength = atyp === 1 ? 4 : atyp === 4 ? 16 : atyp === 3 ? 1 + upstreamBuffer[4] : 0;
      const total = 4 + addressLength + 2;
      if (upstreamBuffer.length < total) return;
      const reply = upstreamBuffer.subarray(0, total);
      const rest = upstreamBuffer.subarray(total);
      if (reply[1] !== 0) {
        client.write(reply);
        fail(reply[1]);
        return;
      }
      // The exit resolved this target to IPv6 (for example Whoer's v6-ca
      // edge node). Fail it instead of letting the profile egress from a
      // second network that does not match its IPv4 address.
      if (atyp === 4) {
        fail(4);
        return;
      }
      client.write(reply);
      phase = "piping";
      // `rest` is data that arrived from the upstream right after the CONNECT
      // reply, so it belongs to the client. `leftover` is client bytes that
      // raced in after the request header and goes upstream.
      if (rest.length > 0) client.write(rest);
      if (leftover.length > 0) upstreamSocket!.write(leftover);
      client.removeAllListeners("data");
      client.on("data", (chunk) => upstreamSocket!.write(chunk));
    };

    const readClient = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);

      if (phase === "greeting") {
        if (buffer.length < 2) return;
        const count = buffer[1];
        if (buffer.length < 2 + count) return;
        buffer = buffer.subarray(2 + count);
        client.write(Buffer.from([5, 0]));
        phase = "request";
      }

      if (phase === "request") {
        if (buffer.length < 5) return;
        const atyp = buffer[3];
        const addressLength = atyp === 1 ? 4 : atyp === 4 ? 16 : atyp === 3 ? 1 + buffer[4] : -1;
        if (addressLength < 0) return fail(8);
        const total = 4 + addressLength + 2;
        if (buffer.length < total) return;
        const request = buffer.subarray(0, total);
        requestAddress = request.subarray(3);
        leftover = buffer.subarray(total);
        buffer = Buffer.alloc(0);

        if (request[1] !== 1) return fail(7);
        // Keep the profile on IPv4. Residential exits often have a separate
        // IPv6 range; IPv6-literal requests (for example Whoer's IPv6 beacon)
        // would otherwise egress from that range and look like a second
        // network next to the profile's IPv4 address.
        if (atyp === 4) return fail(4);
        phase = "upstream";

        upstreamSocket = net.connect({ host: upstream.host, port: upstream.port });
        upstreamSocket.setTimeout(20000, () => {
          if (phase === "piping") return;
          fail(4);
        });
        upstreamSocket.on("error", () => {
          if (phase === "piping") {
            client.destroy();
            return;
          }
          fail(4);
        });
        upstreamSocket.on("connect", () => {
          const methods = upstream.username ? [0x00, 0x02] : [0x00];
          upstreamSocket!.write(Buffer.from([5, methods.length, ...methods]));
        });
        upstreamSocket.on("data", readUpstream);
      }
    };

    client.on("data", readClient);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Relay did not bind to a port"));
        return;
      }
      resolve({
        port: address.port,
        close: () => {
          try {
            server.close();
          } catch {
            // Already closed.
          }
        }
      });
    });
  });
}

function startHttpRelay(upstream: RelayUpstream): Promise<ProxyRelay> {
  const credentials = Buffer.from(`${upstream.username}:${upstream.password}`, "utf8").toString("base64");
  const authHeader = `Proxy-Authorization: Basic ${credentials}\r\n`;

  const server = net.createServer((client) => {
    client.on("error", () => client.destroy());
    let buffer = Buffer.alloc(0);
    let connected = false;

    const connect = (host: string, port: number, head: Buffer) => {
      const socket = net.connect({ host: upstream.host, port: upstream.port });
      socket.setTimeout(20000, () => socket.destroy());
      socket.on("error", () => client.destroy());
      socket.on("connect", () => {
        connected = true;
        socket.write(head);
        if (buffer.length > 0) socket.write(buffer);
        buffer = Buffer.alloc(0);
        client.removeAllListeners("data");
        client.on("data", (chunk) => socket.write(chunk));
        socket.on("data", (chunk) => client.write(chunk));
      });
      socket.on("close", () => client.destroy());
      client.on("close", () => socket.destroy());
    };

    client.on("data", function onData(chunk: Buffer) {
      buffer = Buffer.concat([buffer, chunk]);
      if (connected) return;
      const end = buffer.indexOf("\r\n\r\n");
      if (end === -1) return;

      const headerText = buffer.subarray(0, end + 4).toString("latin1");
      const firstLine = headerText.split("\r\n")[0];
      const match = firstLine.match(/^CONNECT\s+([^:\s]+):(\d+)\s+HTTP\/1\.[01]$/i);

      const tail = buffer.subarray(end + 4);
      if (match) {
        // Forward the client's CONNECT request with credentials instead of
        // synthesis + the original bytes (which duplicated the request line
        // and headers on the upstream socket).
        const head =
          `CONNECT ${match[1]}:${match[2]} HTTP/1.1\r\nHost: ${match[1]}:${match[2]}\r\n` +
          `${authHeader}Proxy-Connection: keep-alive\r\n\r\n`;
        connect(match[1], Number(match[2]), Buffer.concat([Buffer.from(head, "latin1"), tail]));
        return;
      }

      // Plain HTTP through the proxy: keep the absolute-form request and add
      // preemptive proxy credentials before the final empty line.
      const withAuth = headerText.replace(/\r\n\r\n$/, `\r\n${authHeader}\r\n`);
      const target = firstLine.match(/^[A-Z]+\s+http:\/\/([^/:\s]+)(?::(\d+))?/i);
      connect(
        target ? target[1] : upstream.host,
        target && target[2] ? Number(target[2]) : 80,
        Buffer.concat([Buffer.from(withAuth, "latin1"), tail])
      );
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Relay did not bind to a port"));
        return;
      }
      resolve({
        port: address.port,
        close: () => {
          try {
            server.close();
          } catch {
            // Already closed.
          }
        }
      });
    });
  });
}

export function startProxyRelay(upstream: RelayUpstream): Promise<ProxyRelay> {
  return upstream.type === "socks5" ? startSocks5Relay(upstream) : startHttpRelay(upstream);
}
