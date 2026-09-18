const fs = require('fs');
const https = require('https');
const path = require('path');

const dir = path.join(__dirname, '..', 'public', 'mock-media', 'generation');
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true });
}

const images = [
  {
    name: 'lumina-serum.jpg',
    url: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800&q=80'
  },
  {
    name: 'nuvia-cream.jpg',
    url: 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?w=800&q=80'
  },
  {
    name: 'solara-sunscreen.jpg',
    url: 'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?w=800&q=80'
  },
  {
    name: 'herba-toner.jpg',
    url: 'https://images.unsplash.com/photo-1629198688000-71f23e745b6e?w=800&q=80'
  }
];

images.forEach(img => {
  const filePath = path.join(dir, img.name);
  if (!fs.existsSync(filePath)) {
    console.log(`Downloading ${img.name}...`);
    https.get(img.url, (res) => {
      // Handle redirects
      if (res.statusCode === 301 || res.statusCode === 302) {
        https.get(res.headers.location, (redirectRes) => {
          const fileStream = fs.createWriteStream(filePath);
          redirectRes.pipe(fileStream);
          fileStream.on('finish', () => {
            fileStream.close();
            console.log(`Downloaded ${img.name}`);
          });
        });
        return;
      }

      const fileStream = fs.createWriteStream(filePath);
      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close();
        console.log(`Downloaded ${img.name}`);
      });
    }).on('error', (err) => {
      console.error(`Error downloading ${img.name}:`, err.message);
    });
  } else {
    console.log(`${img.name} already exists.`);
  }
});
