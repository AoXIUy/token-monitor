// @ts-check
'use strict';

// Native Win32 process, uninstall-registry, and SMBIOS chassis queries via koffi.
// Replaces 1.3s-2.3s PowerShell Get-CimInstance / Get-ItemProperty spawns with
// sub-20ms direct kernel32/ntdll/advapi32 calls. Callers gracefully fall back
// to PowerShell if koffi is unavailable or a syscall fails.

const TH32CS_SNAPPROCESS = 0x00000002;
const PROCESS_QUERY_INFORMATION = 0x0400;
const PROCESS_VM_READ = 0x0010;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const PROCESS_BASIC_INFORMATION_CLASS = 0;

const HKEY_CURRENT_USER = 0x80000001;
const HKEY_LOCAL_MACHINE = 0x80000002;
const KEY_READ = 0x20019;
const KEY_WOW64_64KEY = 0x0100;
const KEY_WOW64_32KEY = 0x0200;
const ERROR_SUCCESS = 0;
const ERROR_NO_MORE_ITEMS = 259;
const REG_SZ = 1;
const REG_EXPAND_SZ = 2;

const RSMB_PROVIDER = 0x52534d42; // 'RSMB'
const MAX_CMDLINE_BYTES = 65536;
const FILETIME_EPOCH_OFFSET = 116444736000000000n;

const IS_64BIT = process.arch === 'x64' || process.arch === 'arm64';
// PROCESSENTRY32W ABI layout:
// 64-bit: dwSize(0), cntUsage(4), th32ProcessID(8), [pad 4], th32DefaultHeapID(16..23),
//         th32ModuleID(24), cntThreads(28), th32ParentProcessID(32), pcPriClassBase(36),
//         dwFlags(40), szExeFile[260](44..563), [pad 4] -> 568 bytes.
// 32-bit: dwSize(0), cntUsage(4), th32ProcessID(8), th32DefaultHeapID(12),
//         th32ModuleID(16), cntThreads(20), th32ParentProcessID(24), pcPriClassBase(28),
//         dwFlags(32), szExeFile[260](36..555) -> 556 bytes.
const PE32W_SIZE = IS_64BIT ? 568 : 556;
const PE32W_PID_OFFSET = 8;
const PE32W_PPID_OFFSET = IS_64BIT ? 32 : 24;
const PE32W_NAME_OFFSET = IS_64BIT ? 44 : 36;

/**
 * @typedef {{
 *   koffi: any,
 *   CreateToolhelp32Snapshot: (flags: number, pid: number) => any,
 *   Process32FirstW: (snapshot: any, entry: Buffer) => number,
 *   Process32NextW: (snapshot: any, entry: Buffer) => number,
 *   OpenProcess: (access: number, inherit: number, pid: number) => any,
 *   CloseHandle: (handle: any) => number,
 *   QueryFullProcessImageNameW: (handle: any, flags: number, buf: Buffer, size: number[]) => number,
 *   GetProcessTimes: (handle: any, created: Buffer, exited: Buffer, kernel: Buffer, user: Buffer) => number,
 *   ReadProcessMemory: (handle: any, base: bigint | number, buf: Buffer, size: number, bytesRead: Buffer) => number,
 *   NtQueryInformationProcess: (handle: any, infoClass: number, buf: Buffer, len: number, retLen: Buffer) => number,
 *   GetSystemFirmwareTable: (sig: number, id: number, buf: Buffer | null, size: number) => number,
 *   RegOpenKeyExW: (hKey: bigint | number, subKey: string, opts: number, access: number, outKey: Buffer) => number,
 *   RegEnumKeyExW: (hKey: bigint | number, idx: number, nameBuf: Buffer, nameLen: number[], res: null, cls: null, clsLen: null, ft: null) => number,
 *   RegQueryValueExW: (hKey: bigint | number, valName: string, res: null, typeBuf: number[], dataBuf: Buffer | null, dataLen: number[]) => number,
 *   RegCloseKey: (hKey: bigint | number) => number
 * }} Win32NativeApi
 */

/** @type {Win32NativeApi | null | undefined} */
let cachedApi;

/** @returns {Win32NativeApi | null} */
function loadNativeApi() {
  if (cachedApi !== undefined) return cachedApi;
  cachedApi = null;
  if (process.platform !== 'win32') return cachedApi;
  try {
    const koffi = require('koffi');
    const kernel32 = koffi.load('kernel32.dll');
    const ntdll = koffi.load('ntdll.dll');
    const advapi32 = koffi.load('advapi32.dll');
    cachedApi = {
      koffi,
      CreateToolhelp32Snapshot: kernel32.func('void * __stdcall CreateToolhelp32Snapshot(uint32_t dwFlags, uint32_t th32ProcessID)'),
      Process32FirstW: kernel32.func('int __stdcall Process32FirstW(void *hSnapshot, void *lppe)'),
      Process32NextW: kernel32.func('int __stdcall Process32NextW(void *hSnapshot, void *lppe)'),
      OpenProcess: kernel32.func('void * __stdcall OpenProcess(uint32_t dwDesiredAccess, int bInheritHandle, uint32_t dwProcessId)'),
      CloseHandle: kernel32.func('int __stdcall CloseHandle(void *hObject)'),
      QueryFullProcessImageNameW: kernel32.func('int __stdcall QueryFullProcessImageNameW(void *hProcess, uint32_t dwFlags, void *lpExeName, _Inout_ uint32_t *lpdwSize)'),
      GetProcessTimes: kernel32.func('int __stdcall GetProcessTimes(void *hProcess, void *lpCreationTime, void *lpExitTime, void *lpKernelTime, void *lpUserTime)'),
      ReadProcessMemory: kernel32.func('int __stdcall ReadProcessMemory(void *hProcess, uintptr_t lpBaseAddress, void *lpBuffer, size_t nSize, void *lpNumberOfBytesRead)'),
      NtQueryInformationProcess: ntdll.func('int32_t __stdcall NtQueryInformationProcess(void *ProcessHandle, uint32_t ProcessInformationClass, void *ProcessInformation, uint32_t ProcessInformationLength, void *ReturnLength)'),
      GetSystemFirmwareTable: kernel32.func('uint32_t __stdcall GetSystemFirmwareTable(uint32_t FirmwareTableProviderSignature, uint32_t FirmwareTableID, void *pFirmwareTableBuffer, uint32_t BufferSize)'),
      RegOpenKeyExW: advapi32.func('int32_t __stdcall RegOpenKeyExW(uintptr_t hKey, str16 lpSubKey, uint32_t ulOptions, uint32_t samDesired, void *phkResult)'),
      RegEnumKeyExW: advapi32.func('int32_t __stdcall RegEnumKeyExW(uintptr_t hKey, uint32_t dwIndex, void *lpName, _Inout_ uint32_t *lpcchName, void *lpReserved, void *lpClass, void *lpcchClass, void *lpftLastWriteTime)'),
      RegQueryValueExW: advapi32.func('int32_t __stdcall RegQueryValueExW(uintptr_t hKey, str16 lpValueName, void *lpReserved, _Out_ uint32_t *lpType, void *lpData, _Inout_ uint32_t *lpcbData)'),
      RegCloseKey: advapi32.func('int32_t __stdcall RegCloseKey(uintptr_t hKey)')
    };
  } catch (_) {
    cachedApi = null;
  }
  return cachedApi;
}

/**
 * Decode a NUL-terminated UTF-16LE string from a Buffer slice.
 * @param {Buffer} buf
 * @param {number} offset
 * @param {number} maxBytes
 * @returns {string}
 */
function readUtf16Z(buf, offset, maxBytes) {
  const end = Math.min(buf.length, offset + maxBytes);
  let pos = offset;
  while (pos + 1 < end && (buf[pos] !== 0 || buf[pos + 1] !== 0)) {
    pos += 2;
  }
  return pos > offset ? buf.toString('utf16le', offset, pos) : '';
}

/**
 * @param {any} handle
 * @param {any} koffi
 * @returns {boolean}
 */
function isValidHandle(handle, koffi) {
  if (!handle) return false;
  try {
    const addr = BigInt(koffi.address(handle));
    return addr !== 0n && addr !== 0xffffffffffffffffn && addr !== 0xffffffffn;
  } catch (_) {
    return false;
  }
}

/**
 * @param {Buffer} buf
 * @param {number} offset
 * @returns {bigint}
 */
function readPtr(buf, offset) {
  return IS_64BIT ? buf.readBigUInt64LE(offset) : BigInt(buf.readUInt32LE(offset));
}

/**
 * Read a process's command line from its PEB via NtQueryInformationProcess + ReadProcessMemory.
 * @param {Win32NativeApi} api
 * @param {any} handle
 * @param {Buffer} pbiBuf
 * @param {Buffer} retLenBuf
 * @param {Buffer} ptrBuf
 * @param {Buffer} unicodeStrBuf
 * @param {Buffer} bytesReadBuf
 * @returns {string}
 */
function readProcessCommandLine(api, handle, pbiBuf, retLenBuf, ptrBuf, unicodeStrBuf, bytesReadBuf) {
  const status = api.NtQueryInformationProcess(
    handle,
    PROCESS_BASIC_INFORMATION_CLASS,
    pbiBuf,
    pbiBuf.length,
    retLenBuf
  );
  if (status !== 0) return '';

  const pebAddr = readPtr(pbiBuf, IS_64BIT ? 8 : 4);
  if (pebAddr === 0n) return '';

  // PEB.ProcessParameters offset: 0x20 on 64-bit, 0x10 on 32-bit.
  const procParamsPtrOffset = IS_64BIT ? 0x20n : 0x10n;
  if (!api.ReadProcessMemory(handle, pebAddr + procParamsPtrOffset, ptrBuf, ptrBuf.length, bytesReadBuf)) {
    return '';
  }
  const procParamsAddr = readPtr(ptrBuf, 0);
  if (procParamsAddr === 0n) return '';

  // RTL_USER_PROCESS_PARAMETERS.CommandLine (UNICODE_STRING) offset: 0x70 on 64-bit, 0x40 on 32-bit.
  const cmdLineOffset = IS_64BIT ? 0x70n : 0x40n;
  if (!api.ReadProcessMemory(handle, procParamsAddr + cmdLineOffset, unicodeStrBuf, unicodeStrBuf.length, bytesReadBuf)) {
    return '';
  }
  const byteLength = unicodeStrBuf.readUInt16LE(0);
  const cmdBufferPtr = readPtr(unicodeStrBuf, IS_64BIT ? 8 : 4);
  if (byteLength === 0 || cmdBufferPtr === 0n) return '';

  const clampedBytes = Math.min(byteLength, MAX_CMDLINE_BYTES);
  const cmdBuf = Buffer.allocUnsafe(clampedBytes);
  if (!api.ReadProcessMemory(handle, cmdBufferPtr, cmdBuf, clampedBytes, bytesReadBuf)) {
    return '';
  }
  const actualRead = Number(readPtr(bytesReadBuf, 0));
  const usable = Math.min(clampedBytes, actualRead > 0 ? actualRead : clampedBytes);
  const evenBytes = usable - (usable % 2);
  if (evenBytes <= 0) return '';
  return cmdBuf.toString('utf16le', 0, evenBytes).replace(/\u0000+$/, '');
}

/**
 * Enumerate Windows processes natively using Toolhelp32 + PEB CommandLine.
 * Returns `null` if native Win32 APIs are unavailable so callers can fall back.
 *
 * @param {{
 *   nameFilter?: (lowerName: string) => boolean,
 *   includeCommandLine?: boolean,
 *   excludeSelf?: boolean,
 *   nativeApi?: Win32NativeApi | null
 * }} [options]
 * @returns {Array<{ pid: number, ppid: number, startTime: number, name: string, exePath: string, args: string }> | null}
 */
function listWindowsProcessesNative(options = {}) {
  const api = options.nativeApi !== undefined ? options.nativeApi : loadNativeApi();
  if (!api) return null;

  const excludeSelf = options.excludeSelf !== false;
  const includeCommandLine = options.includeCommandLine !== false;
  const nameFilter = typeof options.nameFilter === 'function' ? options.nameFilter : null;

  const snapshot = api.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (!isValidHandle(snapshot, api.koffi)) return null;

  const entry = Buffer.alloc(PE32W_SIZE);
  entry.writeUInt32LE(PE32W_SIZE, 0);

  const pathBuf = Buffer.allocUnsafe(32768 * 2);
  const pathLenRef = [0];
  const createdBuf = Buffer.allocUnsafe(8);
  const exitedBuf = Buffer.allocUnsafe(8);
  const kernelBuf = Buffer.allocUnsafe(8);
  const userBuf = Buffer.allocUnsafe(8);
  const pbiBuf = Buffer.allocUnsafe(IS_64BIT ? 48 : 24);
  const retLenBuf = Buffer.allocUnsafe(4);
  const ptrSize = IS_64BIT ? 8 : 4;
  const ptrBuf = Buffer.allocUnsafe(ptrSize);
  const unicodeStrBuf = Buffer.allocUnsafe(IS_64BIT ? 16 : 8);
  const bytesReadBuf = Buffer.allocUnsafe(ptrSize);

  /** @type {Array<{ pid: number, ppid: number, startTime: number, name: string, exePath: string, args: string }>} */
  const results = [];

  try {
    let ok = api.Process32FirstW(snapshot, entry);
    while (ok) {
      const pid = entry.readUInt32LE(PE32W_PID_OFFSET);
      if (pid > 0 && (!excludeSelf || pid !== process.pid)) {
        const name = readUtf16Z(entry, PE32W_NAME_OFFSET, 520);
        if (!nameFilter || nameFilter(name.toLowerCase())) {
          const ppid = entry.readUInt32LE(PE32W_PPID_OFFSET);
          let exePath = '';
          let startTime = 0;
          let args = '';
          let hasVmRead = false;
          let handle = null;
          try {
            if (includeCommandLine) {
              handle = api.OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid);
              if (isValidHandle(handle, api.koffi)) {
                hasVmRead = true;
              } else {
                handle = null;
              }
            }
            if (!handle) {
              handle = api.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
              if (!isValidHandle(handle, api.koffi)) handle = null;
            }
            if (handle) {
              pathLenRef[0] = 32768;
              if (api.QueryFullProcessImageNameW(handle, 0, pathBuf, pathLenRef) && pathLenRef[0] > 0) {
                exePath = pathBuf.toString('utf16le', 0, pathLenRef[0] * 2);
              }
              if (api.GetProcessTimes(handle, createdBuf, exitedBuf, kernelBuf, userBuf)) {
                const low = BigInt(createdBuf.readUInt32LE(0));
                const high = BigInt(createdBuf.readUInt32LE(4));
                const ticks = (high << 32n) | low;
                if (ticks > FILETIME_EPOCH_OFFSET) {
                  const ms = Number((ticks - FILETIME_EPOCH_OFFSET) / 10000n);
                  if (Number.isFinite(ms) && ms > 0) startTime = ms;
                }
              }
              if (includeCommandLine && hasVmRead) {
                args = readProcessCommandLine(api, handle, pbiBuf, retLenBuf, ptrBuf, unicodeStrBuf, bytesReadBuf);
              }
            }
          } catch (_) {
            // Inaccessible system/PPL processes still emit their pid/ppid/name record.
          } finally {
            if (handle) {
              try { api.CloseHandle(handle); } catch (_) {}
            }
          }
          results.push({ pid, ppid, startTime, name, exePath, args });
        }
      }
      entry.writeUInt32LE(PE32W_SIZE, 0);
      ok = api.Process32NextW(snapshot, entry);
    }
  } finally {
    try { api.CloseHandle(snapshot); } catch (_) {}
  }

  return results;
}

/**
 * Read a REG_SZ / REG_EXPAND_SZ value from an open HKEY.
 * @param {Win32NativeApi} api
 * @param {bigint} hKey
 * @param {string} valueName
 * @returns {string}
 */
function queryRegStringValue(api, hKey, valueName) {
  const typeRef = [0];
  const sizeRef = [0];
  if (api.RegQueryValueExW(hKey, valueName, null, typeRef, null, sizeRef) !== ERROR_SUCCESS) {
    return '';
  }
  if ((typeRef[0] !== REG_SZ && typeRef[0] !== REG_EXPAND_SZ) || sizeRef[0] <= 0 || sizeRef[0] > 65536) {
    return '';
  }
  const buf = Buffer.allocUnsafe(sizeRef[0]);
  if (api.RegQueryValueExW(hKey, valueName, null, typeRef, buf, sizeRef) !== ERROR_SUCCESS) {
    return '';
  }
  return readUtf16Z(buf, 0, sizeRef[0]);
}

/**
 * Read matching Windows Uninstall registry entries natively via advapi32.dll.
 * Returns `null` if native Win32 APIs are unavailable.
 *
 * @param {string} displayNameSubstr
 * @param {{ nativeApi?: Win32NativeApi | null }} [options]
 * @returns {Array<{ DisplayName: string, InstallLocation: string, DisplayIcon: string }> | null}
 */
function readWindowsUninstallEntriesNative(displayNameSubstr = '', options = {}) {
  const api = options.nativeApi !== undefined ? options.nativeApi : loadNativeApi();
  if (!api) return null;

  const needle = String(displayNameSubstr || '').toLowerCase();
  const ptrSize = IS_64BIT ? 8 : 4;
  const rootKeyBuf = Buffer.allocUnsafe(ptrSize);
  const subKeyBuf = Buffer.allocUnsafe(ptrSize);
  const nameBuf = Buffer.allocUnsafe(512 * 2);
  const nameLenRef = [0];

  const hives = [
    { hive: HKEY_CURRENT_USER, subKey: 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', access: KEY_READ },
    { hive: HKEY_LOCAL_MACHINE, subKey: 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', access: KEY_READ | KEY_WOW64_64KEY },
    { hive: HKEY_LOCAL_MACHINE, subKey: 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', access: KEY_READ | KEY_WOW64_32KEY }
  ];

  /** @type {Array<{ DisplayName: string, InstallLocation: string, DisplayIcon: string }>} */
  const entries = [];

  for (const { hive, subKey, access } of hives) {
    rootKeyBuf.fill(0);
    if (api.RegOpenKeyExW(hive, subKey, 0, access, rootKeyBuf) !== ERROR_SUCCESS) continue;
    const hRoot = readPtr(rootKeyBuf, 0);
    if (hRoot === 0n) continue;
    try {
      for (let idx = 0; idx < 8192; idx += 1) {
        nameLenRef[0] = 512;
        const rc = api.RegEnumKeyExW(hRoot, idx, nameBuf, nameLenRef, null, null, null, null);
        if (rc === ERROR_NO_MORE_ITEMS) break;
        if (rc !== ERROR_SUCCESS || nameLenRef[0] <= 0) continue;
        const childName = nameBuf.toString('utf16le', 0, nameLenRef[0] * 2);
        subKeyBuf.fill(0);
        if (api.RegOpenKeyExW(hRoot, childName, 0, access, subKeyBuf) !== ERROR_SUCCESS) {
          continue;
        }
        const hChild = readPtr(subKeyBuf, 0);
        if (hChild === 0n) continue;
        try {
          const displayName = queryRegStringValue(api, hChild, 'DisplayName');
          if (!displayName) continue;
          if (needle && !displayName.toLowerCase().includes(needle)) continue;
          entries.push({
            DisplayName: displayName,
            InstallLocation: queryRegStringValue(api, hChild, 'InstallLocation'),
            DisplayIcon: queryRegStringValue(api, hChild, 'DisplayIcon')
          });
        } finally {
          try { api.RegCloseKey(hChild); } catch (_) {}
        }
      }
    } finally {
      try { api.RegCloseKey(hRoot); } catch (_) {}
    }
  }

  return entries;
}

/**
 * Parse SMBIOS Type 3 (System Enclosure) chassis types from a RawSMBIOSData buffer.
 * @param {Buffer} rawBuffer
 * @returns {number[]}
 */
function parseSmbiosChassisTypes(rawBuffer) {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length < 12) return [];
  const tableLen = rawBuffer.readUInt32LE(4);
  const end = Math.min(rawBuffer.length, 8 + tableLen);
  /** @type {number[]} */
  const types = [];
  let offset = 8;
  while (offset + 4 <= end) {
    const structType = rawBuffer[offset];
    const structLen = rawBuffer[offset + 1];
    if (structLen < 4 || offset + structLen > end) break;
    if (structType === 3 && structLen >= 6) {
      // Per DMTF SMBIOS spec, bit 7 is Chassis Lock; bits 0..6 are the chassis type.
      const chassisType = rawBuffer[offset + 5] & 0x7f;
      if (chassisType > 0) types.push(chassisType);
    }
    if (structType === 127) break; // End-of-Table structure
    // Advance past the formatted area and its double-NUL-terminated string table.
    let cursor = offset + structLen;
    while (cursor + 1 < end && !(rawBuffer[cursor] === 0 && rawBuffer[cursor + 1] === 0)) {
      cursor += 1;
    }
    offset = cursor + 2;
  }
  return types;
}

/**
 * Read SMBIOS System Enclosure chassis types natively via GetSystemFirmwareTable('RSMB').
 * Returns `null` if unavailable or empty so callers can fall back.
 *
 * @param {{ nativeApi?: Win32NativeApi | null }} [options]
 * @returns {number[] | null}
 */
function readWindowsSmbiosChassisTypesNative(options = {}) {
  const api = options.nativeApi !== undefined ? options.nativeApi : loadNativeApi();
  if (!api) return null;
  try {
    const needed = api.GetSystemFirmwareTable(RSMB_PROVIDER, 0, null, 0);
    if (!needed || needed < 12 || needed > 4 * 1024 * 1024) return null;
    const buf = Buffer.allocUnsafe(needed);
    const written = api.GetSystemFirmwareTable(RSMB_PROVIDER, 0, buf, needed);
    if (written < 12) return null;
    const types = parseSmbiosChassisTypes(buf.subarray(0, written));
    return types.length > 0 ? types : null;
  } catch (_) {
    return null;
  }
}

module.exports = {
  listWindowsProcessesNative,
  parseSmbiosChassisTypes,
  readWindowsSmbiosChassisTypesNative,
  readWindowsUninstallEntriesNative
};
