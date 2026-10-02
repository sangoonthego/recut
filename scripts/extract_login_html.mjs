import fs from 'fs';

const data = JSON.parse(fs.readFileSync('C:/Users/TUAN NGOC/.gemini/antigravity-ide/brain/9679f8dc-c7c7-4ebe-b350-e69085862c0a/magnific_login_audit.json', 'utf8'));
const html = data.fullBodyHtml;

const matches = html.match(/https:\/\/[^"']+\.(webp|png|jpg)/g);
console.log('Images found:', [...new Set(matches)]);
