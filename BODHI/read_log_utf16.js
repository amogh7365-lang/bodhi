
const fs = require('fs');
try {
    const content = fs.readFileSync('server.log', 'utf16le');
    console.log(content);
} catch (e) {
    console.error(e);
}
