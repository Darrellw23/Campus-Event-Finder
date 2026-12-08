// Entry point. Checks the Node.js version first, because the database uses the
// built-in node:sqlite module (Node 22.13+). Loading it on an older Node would
// fail with a confusing error.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Campus Event Finder needs Node.js 22.13 or newer (you have ${process.versions.node}).`);
  console.error('Download the current LTS from https://nodejs.org and run "npm run setup" again.');
  process.exit(1);
}
await import('./main.js');
