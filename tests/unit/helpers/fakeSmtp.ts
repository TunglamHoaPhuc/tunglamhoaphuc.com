// A mail server on this machine for the tests of the reminder job: it speaks enough SMTP for worker-mailer and keeps what it is given. Nothing
// leaves the machine: `cloudflare:sockets` is replaced by a socket that always goes to this server, whatever host the settings name.
import { registerHooks } from "node:module";
import { createServer, type AddressInfo, type Socket } from "node:net";

export type GotMail = { to: string; raw: string };
export type FakeSmtp = {
	port: number;
	mails: GotMail[];
	/** How many times a client connected. */
	connections(): number;
	/** Answers to change the server's mind: refuse a recipient, drop the line after the mail was handed over, refuse the account. */
	behave: { refuse?: (to: string) => boolean; dropAfterData?: (to: string) => boolean; refuseLogin?: boolean };
	close(): Promise<void>;
};

const SHIM = new URL("./fakeSockets.cjs", import.meta.url).href;

let hooked = false;

export async function startFakeSmtp(): Promise<FakeSmtp> {
	if (!hooked) {
		registerHooks({ resolve: (specifier, context, next) => (specifier === "cloudflare:sockets" ? { url: SHIM, format: "commonjs", shortCircuit: true } : next(specifier, context)) });
		// Workers have it; this Node does not yet.
		const proto = Uint8Array.prototype as unknown as { toBase64?: () => string };
		proto.toBase64 ??= function (this: Uint8Array) {
			return Buffer.from(this).toString("base64");
		};
		hooked = true;
	}
	const mails: GotMail[] = [];
	const behave: FakeSmtp["behave"] = {};
	const open = new Set<Socket>();
	let connections = 0;
	const server = createServer((socket) => {
		connections++;
		open.add(socket);
		socket.on("close", () => open.delete(socket));
		socket.on("error", () => undefined);
		let buffer = "";
		let inData = false;
		let to = "";
		const say = (line: string) => socket.write(`${line}\r\n`);
		say("220 may-chu-thu-gia ESMTP");
		socket.on("data", (part) => {
			buffer += part.toString("utf8");
			for (;;) {
				if (inData) {
					const end = buffer.indexOf("\r\n.\r\n");
					if (end < 0) return;
					const raw = buffer.slice(0, end);
					buffer = buffer.slice(end + 5);
					inData = false;
					mails.push({ to, raw });
					if (behave.dropAfterData?.(to)) return void socket.destroy();
					say("250 2.0.0 da nhan");
					continue;
				}
				const end = buffer.indexOf("\r\n");
				if (end < 0) return;
				const line = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				if (/^EHLO/i.test(line)) socket.write("250-may-chu-thu-gia\r\n250 AUTH PLAIN LOGIN\r\n");
				else if (/^AUTH/i.test(line)) say(behave.refuseLogin ? "535 5.7.8 sai tai khoan" : "235 2.7.0 dung");
				else if (/^MAIL FROM/i.test(line)) say("250 2.1.0 duoc");
				else if (/^RCPT TO/i.test(line)) {
					to = /<([^>]*)>/.exec(line)?.[1] ?? "";
					say(behave.refuse?.(to) ? "550 5.1.1 khong co nguoi nay" : "250 2.1.5 duoc");
				} else if (/^DATA/i.test(line)) {
					inData = true;
					say("354 gui di");
				} else if (/^QUIT/i.test(line)) {
					say("221 chao");
					socket.end();
				} else say("250 duoc");
			}
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	(globalThis as { __fakeSmtpPort?: number }).__fakeSmtpPort = port;
	return {
		port,
		mails,
		behave,
		connections: () => connections,
		close: () =>
			new Promise((resolve) => {
				for (const socket of open) socket.destroy();
				server.close(() => resolve());
			}),
	};
}

/** The parts of a received mail, decoded: enough of MIME for what worker-mailer writes. */
export function readMail(raw: string): { subject: string; text: string; html: string; files: { name: string; type: string; bytes: Buffer }[] } {
	const quoted = (value: string) => Buffer.from(value.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8");
	const undot = raw.replace(/\r\n\.\./g, "\r\n.");
	const subject = /^Subject: (.*(?:\r\n[ \t].*)*)/m.exec(undot)?.[1] ?? "";
	const word = /=\?UTF-8\?Q\?(.*?)\?=/i.exec(subject)?.[1];
	const files: { name: string; type: string; bytes: Buffer }[] = [];
	let text = "";
	let html = "";
	for (const part of undot.split(/\r\n--/)) {
		const split = part.indexOf("\r\n\r\n");
		if (split < 0) continue;
		const head = part.slice(0, split);
		const body = part.slice(split + 4);
		const name = /filename="([^"]+)"/.exec(head)?.[1];
		if (name) files.push({ name, type: /Content-Type: ([^;\r\n]+)/i.exec(head)?.[1] ?? "", bytes: Buffer.from(body.replace(/\s/g, ""), "base64") });
		else if (/text\/plain/i.test(head)) text = quoted(body).trim();
		else if (/text\/html/i.test(head)) html = quoted(body).trim();
	}
	return { subject: word ? quoted(word.replace(/_/g, " ")) : subject, text, html, files };
}
