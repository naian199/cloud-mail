// The raw message goes to the MIME parser as bytes: each part names its own charset (GBK, Big5,
// UTF-8 …), and decoding chunks as UTF-8 first destroys other charsets and characters that
// straddle two chunks.
export async function readRawMail(stream) {
	return new Uint8Array(await new Response(stream).arrayBuffer());
}
