// Decodes Android Binary XML (AXML) chunks into readable XML text.
// Falls back cleanly if the input is already plain UTF-8 XML.

const CHUNK_AXML_FILE = 0x00080003;
const CHUNK_STRING_POOL = 0x001c0001;
const CHUNK_RESOURCE_IDS = 0x00080180;
const CHUNK_XML_START_NAMESPACE = 0x00100100;
const CHUNK_XML_END_NAMESPACE = 0x00100101;
const CHUNK_XML_START_TAG = 0x00100102;
const CHUNK_XML_END_TAG = 0x00100103;
const CHUNK_XML_TEXT = 0x00100104;

const TYPE_NULL = 0x00;
const TYPE_REFERENCE = 0x01;
const TYPE_ATTRIBUTE = 0x02;
const TYPE_STRING = 0x03;
const TYPE_FLOAT = 0x04;
const TYPE_DIMENSION = 0x05;
const TYPE_FRACTION = 0x06;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_HEX = 0x11;
const TYPE_INT_BOOLEAN = 0x12;
const TYPE_FIRST_COLOR_INT = 0x1c;
const TYPE_LAST_COLOR_INT = 0x1f;

const DIM_UNITS = ['px', 'dp', 'sp', 'pt', 'in', 'mm', '', ''];
const FRAC_UNITS = ['%', '%p', '', '', '', '', '', ''];

function readStringPool(view: DataView, offset: number): string[] {
  const strings: string[] = [];
  const headerSize = view.getUint16(offset + 2, true);
  const stringCount = view.getUint32(offset + 8, true);
  const flags = view.getUint32(offset + 16, true);
  const stringsStart = view.getUint32(offset + 20, true);
  const isUtf8 = (flags & 0x00000100) !== 0;

  const offsetsBase = offset + headerSize;
  const dataBase = offset + stringsStart;
  const utf8Decoder = new TextDecoder('utf-8');
  const utf16Decoder = new TextDecoder('utf-16le');

  for (let i = 0; i < stringCount; i++) {
    const strRelOffset = view.getUint32(offsetsBase + i * 4, true);
    let pos = dataBase + strRelOffset;
    if (pos >= view.byteLength) {
      strings.push('');
      continue;
    }

    if (isUtf8) {
      // Skip UTF-16 char length (1 or 2 bytes)
      const u16len = view.getUint8(pos);
      pos += (u16len & 0x80) !== 0 ? 2 : 1;
      // Read UTF-8 byte length (1 or 2 bytes)
      let byteLen = view.getUint8(pos);
      pos += 1;
      if ((byteLen & 0x80) !== 0) {
        byteLen = ((byteLen & 0x7f) << 8) | view.getUint8(pos);
        pos += 1;
      }
      const end = Math.min(pos + byteLen, view.byteLength);
      const slice = new Uint8Array(view.buffer, view.byteOffset + pos, end - pos);
      strings.push(utf8Decoder.decode(slice));
    } else {
      let charLen = view.getUint16(pos, true);
      pos += 2;
      if ((charLen & 0x8000) !== 0) {
        charLen = ((charLen & 0x7fff) << 16) | view.getUint16(pos, true);
        pos += 2;
      }
      const byteLen = charLen * 2;
      const end = Math.min(pos + byteLen, view.byteLength);
      const slice = new Uint8Array(view.buffer, view.byteOffset + pos, end - pos);
      strings.push(utf16Decoder.decode(slice));
    }
  }
  return strings;
}

function complexToFloat(complex: number): number {
  const mantissa = (complex & 0xffffff00) >> 8;
  const radix = (complex >> 4) & 0x3;
  const shifts = [1, 1 / 128, 1 / 32768, 1 / 8388608];
  return mantissa * (shifts[radix] ?? 1);
}

function formatAttrValue(
  type: number,
  data: number,
  strings: string[]
): string {
  if (type === TYPE_STRING) {
    return strings[data] ?? '';
  }
  if (type === TYPE_REFERENCE) {
    return `@0x${(data >>> 0).toString(16).padStart(8, '0')}`;
  }
  if (type === TYPE_ATTRIBUTE) {
    return `?0x${(data >>> 0).toString(16).padStart(8, '0')}`;
  }
  if (type === TYPE_INT_BOOLEAN) {
    return data !== 0 ? 'true' : 'false';
  }
  if (type === TYPE_INT_DEC) {
    return String(data);
  }
  if (type === TYPE_INT_HEX) {
    return `0x${(data >>> 0).toString(16)}`;
  }
  if (type === TYPE_FLOAT) {
    const buf = new ArrayBuffer(4);
    const dv = new DataView(buf);
    dv.setInt32(0, data, true);
    return Number(dv.getFloat32(0, true).toFixed(4)).toString();
  }
  if (type === TYPE_DIMENSION) {
    const val = complexToFloat(data);
    const unit = DIM_UNITS[data & 0xf] || 'px';
    return `${Number(val.toFixed(2))}${unit}`;
  }
  if (type === TYPE_FRACTION) {
    const val = complexToFloat(data) * 100;
    const unit = FRAC_UNITS[data & 0xf] || '%';
    return `${Number(val.toFixed(2))}${unit}`;
  }
  if (type >= TYPE_FIRST_COLOR_INT && type <= TYPE_LAST_COLOR_INT) {
    return `#${(data >>> 0).toString(16).padStart(8, '0')}`;
  }
  if (type === TYPE_NULL) {
    return '';
  }
  return `0x${(data >>> 0).toString(16)}`;
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isPlainTextXml(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return true;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic === CHUNK_AXML_FILE) return false;
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 64)).trimStart();
  return head.startsWith('<');
}

export function decodeAxml(bytes: Uint8Array): string {
  if (bytes.length < 8) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fileType = view.getUint32(0, true);
  if (fileType !== CHUNK_AXML_FILE) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  let offset = view.getUint16(2, true);
  let strings: string[] = [];
  const namespaces = new Map<string, string>();
  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  let indent = 0;

  while (offset + 8 <= bytes.length) {
    const chunkType = view.getUint32(offset, true);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkSize < 8 || offset + chunkSize > bytes.length) {
      break;
    }

    if (chunkType === CHUNK_STRING_POOL) {
      strings = readStringPool(view, offset);
    } else if (chunkType === CHUNK_RESOURCE_IDS) {
      // Resource ID table (optional for display)
    } else if (chunkType === CHUNK_XML_START_NAMESPACE) {
      const prefixIdx = view.getInt32(offset + 16, true);
      const uriIdx = view.getInt32(offset + 20, true);
      const prefix = strings[prefixIdx] || 'android';
      const uri = strings[uriIdx] || '';
      if (uri) {
        namespaces.set(uri, prefix);
      }
    } else if (chunkType === CHUNK_XML_END_NAMESPACE) {
      // Namespace scope ends
    } else if (chunkType === CHUNK_XML_START_TAG) {
      const nsIdx = view.getInt32(offset + 16, true);
      const nameIdx = view.getInt32(offset + 20, true);
      const attrCount = view.getUint16(offset + 28, true);

      const tagName = strings[nameIdx] || 'unknown';
      const nsUri = nsIdx >= 0 ? strings[nsIdx] : '';
      const nsPrefix = nsUri ? namespaces.get(nsUri) : undefined;
      const fullTag = nsPrefix ? `${nsPrefix}:${tagName}` : tagName;

      const attrs: string[] = [];
      if (indent === 0 && namespaces.size > 0) {
        for (const [uri, prefix] of namespaces.entries()) {
          attrs.push(`xmlns:${prefix}="${escapeXml(uri)}"`);
        }
      }

      const attrBase = offset + 36;
      for (let i = 0; i < attrCount; i++) {
        const entry = attrBase + i * 20;
        if (entry + 20 > offset + chunkSize) break;
        const aNsIdx = view.getInt32(entry, true);
        const aNameIdx = view.getInt32(entry + 4, true);
        const aRawValIdx = view.getInt32(entry + 8, true);
        const aValType = view.getUint8(entry + 15);
        const aValData = view.getInt32(entry + 16, true);

        const aName = strings[aNameIdx] || `attr_${i}`;
        const aNsUri = aNsIdx >= 0 ? strings[aNsIdx] : '';
        const aPrefix = aNsUri
          ? namespaces.get(aNsUri) || (aNsUri.includes('android') ? 'android' : 'app')
          : '';
        const attrKey = aPrefix ? `${aPrefix}:${aName}` : aName;
        const attrVal =
          aRawValIdx >= 0 && strings[aRawValIdx] !== undefined
            ? strings[aRawValIdx]
            : formatAttrValue(aValType, aValData, strings);

        attrs.push(`${attrKey}="${escapeXml(attrVal)}"`);
      }

      const pad = '  '.repeat(indent);
      if (attrs.length === 0) {
        lines.push(`${pad}<${fullTag}>`);
      } else if (attrs.length <= 2) {
        lines.push(`${pad}<${fullTag} ${attrs.join(' ')}>`);
      } else {
        lines.push(`${pad}<${fullTag}`);
        attrs.forEach((a, idx) => {
          const suffix = idx === attrs.length - 1 ? '>' : '';
          lines.push(`${pad}    ${a}${suffix}`);
        });
      }
      indent++;
    } else if (chunkType === CHUNK_XML_END_TAG) {
      indent = Math.max(0, indent - 1);
      const nsIdx = view.getInt32(offset + 16, true);
      const nameIdx = view.getInt32(offset + 20, true);
      const tagName = strings[nameIdx] || 'unknown';
      const nsUri = nsIdx >= 0 ? strings[nsIdx] : '';
      const nsPrefix = nsUri ? namespaces.get(nsUri) : undefined;
      const fullTag = nsPrefix ? `${nsPrefix}:${tagName}` : tagName;
      const pad = '  '.repeat(indent);
      lines.push(`${pad}</${fullTag}>`);
    } else if (chunkType === CHUNK_XML_TEXT) {
      const dataIdx = view.getInt32(offset + 16, true);
      const text = (strings[dataIdx] || '').trim();
      if (text) {
        lines.push(`${'  '.repeat(indent)}${escapeXml(text)}`);
      }
    }

    offset += chunkSize;
  }

  return lines.join('\n');
}
