// Parses Dalvik Executable (classes.dex) headers, string pool, classes, and methods
// into a readable reverse-engineering outline for the split-screen editor and AI tutor.

export interface DexSummary {
  version: string;
  fileSize: number;
  stringCount: number;
  typeCount: number;
  methodCount: number;
  classCount: number;
  classes: string[];
  interestingStrings: string[];
  readableOutline: string;
}

function readUleb128(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < bytes.length) {
    const b = bytes[pos++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result, next: pos };
}

function readDexStringAt(bytes: Uint8Array, dataOffset: number): string {
  if (dataOffset <= 0 || dataOffset >= bytes.length) return '';
  const { next } = readUleb128(bytes, dataOffset);
  let end = next;
  while (end < bytes.length && bytes[end] !== 0 && end - next < 240) {
    end++;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(next, end));
}

export function inspectDex(bytes: Uint8Array, fileName = 'classes.dex'): DexSummary | null {
  if (bytes.length < 112) return null;
  const magic = new TextDecoder('ascii').decode(bytes.slice(0, 4));
  if (magic !== 'dex\n') return null;

  const version = new TextDecoder('ascii').decode(bytes.slice(4, 7));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const fileSize = view.getUint32(32, true);
  const stringIdsSize = view.getUint32(56, true);
  const stringIdsOff = view.getUint32(60, true);
  const typeIdsSize = view.getUint32(64, true);
  const typeIdsOff = view.getUint32(68, true);
  const methodIdsSize = view.getUint32(88, true);
  const methodIdsOff = view.getUint32(92, true);
  const classDefsSize = view.getUint32(96, true);
  const classDefsOff = view.getUint32(100, true);

  const getStringById = (idx: number): string => {
    if (idx < 0 || idx >= stringIdsSize) return '';
    const ptr = stringIdsOff + idx * 4;
    if (ptr + 4 > bytes.length) return '';
    const strOff = view.getUint32(ptr, true);
    return readDexStringAt(bytes, strOff);
  };

  const getTypeById = (idx: number): string => {
    if (idx < 0 || idx >= typeIdsSize) return '';
    const ptr = typeIdsOff + idx * 4;
    if (ptr + 4 > bytes.length) return '';
    const strIdx = view.getUint32(ptr, true);
    return getStringById(strIdx);
  };

  const classes: string[] = [];
  const maxClasses = Math.min(classDefsSize, 400);
  for (let i = 0; i < maxClasses; i++) {
    const ptr = classDefsOff + i * 32;
    if (ptr + 32 > bytes.length) break;
    const classTypeIdx = view.getUint32(ptr, true);
    const descriptor = getTypeById(classTypeIdx);
    if (descriptor) {
      classes.push(descriptor);
    }
  }

  // Group app-specific classes separately from AndroidX/Kotlin stdlib noise
  const appClasses = classes.filter(
    (c) =>
      !c.startsWith('Landroid/') &&
      !c.startsWith('Landroidx/') &&
      !c.startsWith('Lkotlin/') &&
      !c.startsWith('Ljava/') &&
      !c.startsWith('Lcom/google/')
  );

  const methodsByClass = new Map<string, string[]>();
  const maxMethods = Math.min(methodIdsSize, 2500);
  for (let i = 0; i < maxMethods; i++) {
    const ptr = methodIdsOff + i * 8;
    if (ptr + 8 > bytes.length) break;
    const classIdx = view.getUint16(ptr, true);
    const nameIdx = view.getUint32(ptr + 4, true);
    const cls = getTypeById(classIdx);
    const mName = getStringById(nameIdx);
    if (
      cls &&
      mName &&
      !cls.startsWith('Landroid/') &&
      !cls.startsWith('Landroidx/') &&
      !cls.startsWith('Lkotlin/') &&
      !cls.startsWith('Ljava/')
    ) {
      const list = methodsByClass.get(cls) ?? [];
      if (list.length < 25 && !list.includes(mName)) {
        list.push(mName);
        methodsByClass.set(cls, list);
      }
    }
  }

  // Extract notable strings (URLs, button IDs, labels, keys)
  const interestingStrings: string[] = [];
  const maxStringsScan = Math.min(stringIdsSize, 3000);
  for (let i = 0; i < maxStringsScan; i++) {
    const s = getStringById(i);
    if (!s || s.length < 4 || s.length > 140) continue;
    if (
      s.startsWith('http://') ||
      s.startsWith('https://') ||
      s.includes('Activity') ||
      s.includes('Button') ||
      s.includes('onClick') ||
      s.includes('login') ||
      s.includes('checkout')
    ) {
      if (interestingStrings.length < 60 && !interestingStrings.includes(s)) {
        interestingStrings.push(s);
      }
    }
  }

  const lines: string[] = [
    `// Inspeção Dalvik Bytecode: ${fileName} (DEX v${version})`,
    `// Tamanho: ${(fileSize / 1024).toFixed(1)} KB | Classes: ${classDefsSize} | Métodos: ${methodIdsSize} | Strings: ${stringIdsSize}`,
    '',
    '// === CLASSES PRINCIPAIS DO APLICATIVO ===',
  ];

  const displayClasses = (appClasses.length > 0 ? appClasses : classes).slice(0, 80);
  for (const cls of displayClasses) {
    const pretty = cls.replace(/^L/, '').replace(/;$/, '').replace(/\//g, '.');
    lines.push(`class ${pretty} {`);
    const methods = methodsByClass.get(cls) ?? [];
    for (const m of methods) {
      lines.push(`  method ${m}()`);
    }
    lines.push('}');
    lines.push('');
  }

  if (interestingStrings.length > 0) {
    lines.push('// === STRINGS, TELAS E URLS DETECTADAS ===');
    for (const s of interestingStrings) {
      lines.push(`const string "${s}"`);
    }
  }

  return {
    version,
    fileSize,
    stringCount: stringIdsSize,
    typeCount: typeIdsSize,
    methodCount: methodIdsSize,
    classCount: classDefsSize,
    classes: displayClasses,
    interestingStrings,
    readableOutline: lines.join('\n'),
  };
}
