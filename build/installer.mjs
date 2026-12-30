// Makes the Windows installer from the packed program: npm run build win32, then npm run installer
// It needs NSIS (free, https://nsis.sourceforge.io). Every packed file is listed one by one, so that uninstalling
// removes exactly what was installed and never a file that someone put in the folder.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const build = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(build, '..');
const dist = path.join(root, 'dist');
const packed = path.join(dist, 'Laqta-win32-x64');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (!fs.existsSync(path.join(packed, 'Laqta.exe'))) {
  console.error('Pack the program first: npm run build win32');
  process.exit(1);
}

/* ---------- what is installed, and what is removed again ---------- */
const files = [];
const folders = [];
const walk = (rel) => {
  const entries = fs.readdirSync(path.join(packed, rel), { withFileTypes: true });
  for (const e of entries.filter((e) => e.isFile()).sort((a, b) => (a.name < b.name ? -1 : 1)))
    files.push([rel, e.name]);
  for (const e of entries.filter((e) => e.isDirectory())) {
    folders.push(path.join(rel, e.name));
    walk(path.join(rel, e.name));
  }
};
walk('');
const win = (p) => p.split(path.sep).join('\\');
const install = [];
let current = null;
let size = 0;
for (const [rel, name] of files) {
  if (rel !== current) install.push(`  SetOutPath "$INSTDIR${rel ? '\\' + win(rel) : ''}"`);
  current = rel;
  install.push(`  File "${path.join(packed, rel, name)}"`);
  size += fs.statSync(path.join(packed, rel, name)).size;
}
const remove = files.map(([rel, name]) => `  Delete "$INSTDIR\\${rel ? win(rel) + '\\' : ''}${name}"`);
const deepestFirst = [...folders].sort((a, b) => b.split(path.sep).length - a.split(path.sep).length);
const removeFolders = deepestFirst.map((d) => `  RMDir "$INSTDIR\\${win(d)}"`);

/* ---------- the script ---------- */
const script = String.raw`Unicode true
!include "MUI2.nsh"
Name "Laqta"
OutFile "${path.join(dist, 'Laqta-Setup.exe')}"
InstallDir "$LOCALAPPDATA\Programs\Laqta"
InstallDirRegKey HKCU "Software\Laqta" "Folder"
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 96
BrandingText "Laqta ${version}"
VIProductVersion "${version}.0"
VIAddVersionKey "ProductName" "Laqta"
VIAddVersionKey "FileDescription" "Laqta Setup"
VIAddVersionKey "FileVersion" "${version}"
VIAddVersionKey "ProductVersion" "${version}"
VIAddVersionKey "LegalCopyright" "Laqta"
!define MUI_ICON "${path.join(build, 'icon.ico')}"
!define MUI_UNICON "${path.join(build, 'icon.ico')}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "${path.join(build, 'side.bmp')}"
!define MUI_WELCOMEPAGE_TITLE "Install Laqta"
!define MUI_WELCOMEPAGE_TEXT "Laqta is a free motion graphics and video compositing editor. No account, no subscription.$\r$\n$\r$\nIt is installed for your Windows user only, so no administrator password is needed.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Laqta.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Laqta now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro CLOSED UN
Function ${'$'}{UN}Closed
  again:
  ClearErrors
  IfFileExists "$INSTDIR\Laqta.exe" 0 fine
  FileOpen $0 "$INSTDIR\Laqta.exe" a
  IfErrors 0 free
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Laqta is open. Close it, then click Retry." /SD IDCANCEL IDRETRY again
  Abort
  free:
  FileClose $0
  fine:
FunctionEnd
!macroend
!insertmacro CLOSED ""
!insertmacro CLOSED "un."

Section "Laqta"
  Call Closed
  SetOverwrite on
${install.join('\n')}
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall Laqta.exe"
  CreateShortcut "$SMPROGRAMS\Laqta.lnk" "$INSTDIR\Laqta.exe"
  CreateShortcut "$DESKTOP\Laqta.lnk" "$INSTDIR\Laqta.exe"
  WriteRegStr HKCU "Software\Laqta" "Folder" "$INSTDIR"
  WriteRegStr HKCU "Software\Classes\.laqta" "" "Laqta.Project"
  WriteRegStr HKCU "Software\Classes\Laqta.Project" "" "Laqta project"
  WriteRegStr HKCU "Software\Classes\Laqta.Project\DefaultIcon" "" "$INSTDIR\Laqta.exe,0"
  WriteRegStr HKCU "Software\Classes\Laqta.Project\shell\open\command" "" '"$INSTDIR\Laqta.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\Laqta.exe\shell\open\command" "" '"$INSTDIR\Laqta.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\Applications\Laqta.exe\SupportedTypes" ".laqta" ""
  WriteRegStr HKCU "Software\Classes\Applications\Laqta.exe\SupportedTypes" ".aep" ""
  WriteRegStr HKCU "Software\Classes\Applications\Laqta.exe\SupportedTypes" ".aepx" ""
  WriteRegStr HKCU "Software\Classes\Applications\Laqta.exe\SupportedTypes" ".psd" ""
  WriteRegStr HKCU "Software\Classes\Applications\Laqta.exe\SupportedTypes" ".lottie" ""
  !define UK "Software\Microsoft\Windows\CurrentVersion\Uninstall\Laqta"
  WriteRegStr HKCU "${'$'}{UK}" "DisplayName" "Laqta"
  WriteRegStr HKCU "${'$'}{UK}" "DisplayVersion" "${version}"
  WriteRegStr HKCU "${'$'}{UK}" "Publisher" "Laqta"
  WriteRegStr HKCU "${'$'}{UK}" "DisplayIcon" "$INSTDIR\Laqta.exe,0"
  WriteRegStr HKCU "${'$'}{UK}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${'$'}{UK}" "UninstallString" '"$INSTDIR\Uninstall Laqta.exe"'
  WriteRegStr HKCU "${'$'}{UK}" "QuietUninstallString" '"$INSTDIR\Uninstall Laqta.exe" /S'
  WriteRegDWORD HKCU "${'$'}{UK}" "EstimatedSize" ${Math.floor(size / 1024)}
  WriteRegDWORD HKCU "${'$'}{UK}" "NoModify" 1
  WriteRegDWORD HKCU "${'$'}{UK}" "NoRepair" 1
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  Call un.Closed
${remove.join('\n')}
${removeFolders.join('\n')}
  Delete "$INSTDIR\Uninstall Laqta.exe"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Laqta.lnk"
  Delete "$DESKTOP\Laqta.lnk"
  DeleteRegKey HKCU "${'$'}{UK}"
  DeleteRegKey HKCU "Software\Laqta"
  DeleteRegKey HKCU "Software\Classes\Laqta.Project"
  DeleteRegKey HKCU "Software\Classes\Applications\Laqta.exe"
  ReadRegStr $1 HKCU "Software\Classes\.laqta" ""
  StrCmp $1 "Laqta.Project" 0 +2
  DeleteRegKey HKCU "Software\Classes\.laqta"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
`;
const nsi = path.join(dist, 'laqta.nsi');
fs.writeFileSync(nsi, '\ufeff' + script);

/* ---------- NSIS turns it into Laqta-Setup.exe ---------- */
const places = [
  process.env.MAKENSIS,
  'C:\\Program Files (x86)\\NSIS\\makensis.exe',
  'C:\\Program Files\\NSIS\\makensis.exe',
].filter((p) => p && fs.existsSync(p));
const done = spawnSync(places[0] || 'makensis', ['-V2', nsi], { stdio: 'inherit' });
if (done.error?.code === 'ENOENT') {
  console.error('NSIS was not found. Install it from https://nsis.sourceforge.io, then try again.');
  process.exit(1);
}
if (done.status !== 0) process.exit(done.status || 1);
console.log(`Ready: ${path.join(dist, 'Laqta-Setup.exe')}`);
