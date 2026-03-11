
const fs = require('fs');
require('dotenv').config();

async function listModels() {
    if (!process.env.GEMINI_API_KEY) {
        console.error('GEMINI_API_KEY not found in .env');
        return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;

    try {
        const response = await fetch(url);
        const data = await response.json();
        fs.writeFileSync('models.json', JSON.stringify(data, null, 2), 'utf8');
        console.log('Successfully wrote models.json in UTF-8');
    } catch (e) {
        console.error('Fetch Error:', e.message);
    }
}

listModels();
