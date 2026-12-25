// Sending many mails with files over one SMTP connection, for the reminder job. It stands beside src/admin/mail/smtp.ts (which sends the plain
// password-reset mail and is left as it is) and uses its stored settings and its rule about which hosts may be used. Nothing here writes to the
// log: the server's words can hold the recipient's address.
import { hostProblem, type SmtpConfig } from "../mail/smtp";

export type RichMail = { to: string; subject: string; text: string; html: string; attachments: { filename: string; mimeType: string; bytes: Uint8Array }[] };

/** What became of one mail. `unknown`: the connection was lost after the mail was handed over, so it may have arrived; it must not be sent again. */
export type Outcome = "sent" | "rejected" | "unknown";

export type MailSession = { send(mail: RichMail): Promise<Outcome>; close(): Promise<void> };
/** Opens a session, or throws when the server cannot be reached or refuses the account (nothing was sent then). */
export type OpenSession = (config: SmtpConfig) => Promise<MailSession>;

const TIMEOUT_MS = 20_000;
const ADDRESS = /^[^\s@<>",;:\\()[\]]+@[^\s@<>",;:\\()[\]]+\.[^\s@<>",;:\\()[\]]+$/;
export const validAddress = (value: string) => value.length <= 254 && ADDRESS.test(value);

const base64 = (bytes: Uint8Array) => {
	let out = "";
	for (let at = 0; at < bytes.length; at += 0x8000) out += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
	return btoa(out);
};

/** The words worker-mailer uses when the server itself refused the mail; anything else leaves the mail's fate open. */
const REFUSED = /^(Invalid (MAIL|RCPT)|Failed to send DATA|Failed send email body)/i;

const within = <T>(work: Promise<T>, ms: number): Promise<T> => {
	let timer: ReturnType<typeof setTimeout>;
	return Promise.race([work, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("timeout")), ms)))]).finally(() => clearTimeout(timer));
};

/** worker-mailer over a Workers socket: implicit TLS on 465, STARTTLS on 587. After any outcome but "sent" the session is over: open a new one. */
export const openWorkerMailer: OpenSession = async (config) => {
	if (hostProblem(config.host)) throw new Error("host not allowed");
	const { WorkerMailer } = await import("worker-mailer");
	const mailer = await within(
		WorkerMailer.connect({
			host: config.host,
			port: config.port,
			secure: config.port === 465,
			startTls: config.port === 587,
			credentials: config.username ? { username: config.username, password: config.password } : undefined,
			authType: ["plain", "login"],
			socketTimeoutMs: TIMEOUT_MS,
			responseTimeoutMs: TIMEOUT_MS,
			logLevel: 4,
		}),
		TIMEOUT_MS * 2,
	);
	return {
		async send(mail) {
			if (!validAddress(mail.to)) return "rejected";
			const name = config.fromName.replace(/[\r\n"]+/g, " ").trim();
			try {
				await within(
					mailer.send({
						from: name ? { name, email: config.fromEmail } : config.fromEmail,
						to: mail.to,
						subject: mail.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
						text: mail.text,
						html: mail.html,
						attachments: mail.attachments.map(({ filename, mimeType, bytes }) => ({ filename, mimeType, content: base64(bytes) })),
					}),
					TIMEOUT_MS * 2,
				);
				return "sent";
			} catch (error) {
				return REFUSED.test(error instanceof Error ? error.message : "") ? "rejected" : "unknown";
			}
		},
		close: () => within(mailer.close(), 5_000).catch(() => undefined),
	};
};
