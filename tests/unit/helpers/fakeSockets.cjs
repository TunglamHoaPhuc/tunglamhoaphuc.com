/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, exports, WritableStream */
// `cloudflare:sockets` for the tests (fakeSmtp.ts): every connection goes to the test's own server on this machine, whatever host was asked for.
const { connect: open } = require("node:net");
const { Readable } = require("node:stream");

exports.connect = () => {
	const socket = open(globalThis.__fakeSmtpPort, "127.0.0.1");
	socket.on("error", () => undefined);
	return {
		opened: new Promise((resolve, reject) => {
			socket.once("connect", () => resolve({}));
			socket.once("error", reject);
		}),
		closed: new Promise((resolve) => socket.once("close", resolve)),
		readable: Readable.toWeb(socket),
		writable: new WritableStream({ write: (chunk) => new Promise((resolve, reject) => socket.write(chunk, (error) => (error ? reject(error) : resolve()))) }),
		close: async () => void socket.destroy(),
		startTls() {
			return this;
		},
	};
};
