const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Pure-ish: copy the unpacked app + installer scripts + README into outDir.
function assembleRelease({ unpackedDir, installerDir, readmePath, outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.cpSync(unpackedDir, outDir, { recursive: true });
  fs.copyFileSync(path.join(installerDir, 'install.ps1'), path.join(outDir, 'install.ps1'));
  fs.copyFileSync(path.join(installerDir, 'uninstall.ps1'), path.join(outDir, 'uninstall.ps1'));
  fs.copyFileSync(readmePath, path.join(outDir, 'README-release.md'));
}

function main() {
  const repo = path.join(__dirname, '..');
  const unpackedDir = path.join(repo, 'dist', 'win-unpacked');
  const installerDir = path.join(repo, 'installer');
  const readmePath = path.join(repo, 'installer', 'README-release.md');
  const bundleDir = path.join(repo, 'release', 'LaunchpadSControl');
  const zipPath = path.join(repo, 'release', 'LaunchpadSControl.zip');

  console.log('› electron-builder --dir');
  execFileSync('npx', ['electron-builder', '--dir'], { cwd: repo, stdio: 'inherit', shell: true });

  if (!fs.existsSync(unpackedDir)) {
    throw new Error(`Build output not found: ${unpackedDir}`);
  }

  console.log('› assembling release bundle');
  fs.rmSync(bundleDir, { recursive: true, force: true });
  assembleRelease({ unpackedDir, installerDir, readmePath, outDir: bundleDir });

  console.log('› zipping');
  fs.rmSync(zipPath, { force: true });
  execFileSync('pwsh', ['-NoProfile', '-Command',
    `Compress-Archive -Path '${bundleDir}\\*' -DestinationPath '${zipPath}' -Force`],
    { stdio: 'inherit' });

  console.log(`✓ Release: ${zipPath}`);
}

if (require.main === module) main();

module.exports = { assembleRelease };
