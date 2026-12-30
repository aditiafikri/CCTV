// Shim iconv-lite untuk Cloudflare Workers.
// iconv-lite asli gagal saat startup di Workers (modul streams dibuang oleh bundler).
// body-parser/raw-body hanya butuh: encodingExists, decode, getDecoder, encode.
'use strict';

function normalize(enc) {
  return String(enc || 'utf-8').toLowerCase();
}

function encodingExists(enc) {
  try {
    new TextDecoder(normalize(enc));
    return true;
  } catch (e) {
    return false;
  }
}

function decode(buf, enc) {
  return new TextDecoder(normalize(enc)).decode(buf);
}

function getDecoder(enc) {
  const decoder = new TextDecoder(normalize(enc));
  return {
    write(buf) {
      return decoder.decode(buf, { stream: true });
    },
    end() {
      return decoder.decode();
    },
  };
}

function encode(str, enc) {
  return Buffer.from(String(str), normalize(enc) === 'utf-8' ? 'utf8' : normalize(enc));
}

module.exports = { encodingExists, decode, getDecoder, encode };
