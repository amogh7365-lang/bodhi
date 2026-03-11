
const fs = require('fs');
try {
    const data = JSON.parse(fs.readFileSync('models.json', 'utf8'));
    data.models.forEach(m => console.log(m.name));
} catch (e) {
    console.error(e.message);
}
