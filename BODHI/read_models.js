
const fs = require('fs');
try {
    const content = fs.readFileSync('models.txt', 'utf16le');
    console.log(content);
} catch (e) {
    console.error(e.message);
}
