
const fs = require('fs');
try {
    const data = JSON.parse(fs.readFileSync('models.json', 'utf8'));
    const flash15 = data.models.find(m => m.name.includes('gemini-1.5-flash'));
    if (flash15) {
        console.log(`FOUND: ${flash15.name}`);
    } else {
        console.log('NOT FOUND: gemini-1.5-flash');
    }
} catch (e) {
    console.error(e.message);
}
