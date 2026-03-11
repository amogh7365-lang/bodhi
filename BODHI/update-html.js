const fs = require('fs');

console.log('🔄 Updating server.js with latest HTML...');

// Read the HTML file
const html = fs.readFileSync('bodhi-v2.html', 'utf8');
const base64 = Buffer.from(html).toString('base64');

console.log(`✓ HTML converted to base64 (${base64.length} chars)`);

// Read the server file
const server = fs.readFileSync('server.js', 'utf8');

// Find the start of FRONTEND_HTML and the next line with app.get
const lines = server.split('\n');
let startIdx = -1;
let endIdx = -1;

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('const FRONTEND_HTML = Buffer.from(')) {
    startIdx = i;
  }
  if (startIdx !== -1 && lines[i].includes("app.get('/', (req, res)")) {
    endIdx = i - 1;
    break;
  }
}

if (startIdx === -1) {
  console.error('✗ Could not find FRONTEND_HTML constant in server.js');
  process.exit(1);
}

console.log(`✓ Found FRONTEND_HTML at line ${startIdx + 1}`);

// Remove old lines and create new one
const beforeLines = lines.slice(0, startIdx);
const newLine = `const FRONTEND_HTML = Buffer.from('${base64}').toString();`;
const afterLines = endIdx !== -1 ? lines.slice(endIdx + 1) : lines.slice(startIdx + 2);

const updatedServer = beforeLines.concat([newLine]).concat(afterLines).join('\n');

fs.writeFileSync('server.js', updatedServer);
console.log(`✓ server.js updated successfully!`);
console.log(`✓ New base64 string length: ${base64.length} chars`);
