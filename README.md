# W's Photo Gallery

## Silver (the homepage)

`index.html` draws every photograph from loose grains: silver for black & white, dye for colour. Move through a picture to stir it, hold (or press F) to see the print, press I for the index. The old grid gallery lives at `/classic`.

- `silver/silver.js`, `silver/silver.css`: the site
- `photos/photos.json`: metadata for every photo (camera, lens, date, roll/frame, chapter)
- `photos/l/` (1600px) and `photos/s/` (480px): web copies of `images/`
- `photos/groups.json`: which chapter each photo belongs to (people, dogs, city, night, still). Anything not listed is people.
- `silver/splat.js`, `photos/splats.json`: the 3D view (D key). Each photo becomes a 3D Gaussian splat scene, predicted by Apple's [SHARP](https://github.com/apple/ml-sharp) model (`scripts/make-splats.py`, needs a CUDA GPU) and uploaded to R2 (`npm run splats`).

### 3D view: R2 CORS
The scenes are fetched by script, so the bucket must allow the site's origin. Once, in the Cloudflare dashboard (R2 → bucket → Settings → CORS policy) or with wrangler:
```json
[{ "AllowedOrigins": ["https://w.enlan.bo", "http://localhost:3000"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 86400 }]
```

### Adding or replacing photos

1. Put the original JPGs in `images/` (delete any you no longer want). `images/` isn't committed to git; originals are kept on your computer and on R2.
2. Run `npm run photos`. It makes web copies, reads camera, lens and date from the files, detects black & white, and spots film scans by the lab scanner in their metadata (Noritsu, Frontier, Pakon, Epson, and others). It removes web copies of deleted originals and only re-encodes new or changed files.
3. Read what it prints. It lists photos that aren't in `photos/groups.json` yet (they default to People) and photos it couldn't identify.
4. Give those photos a chapter in `photos/groups.json` and run `npm run photos` again. A value can be `"dogs"`, or an object when the metadata isn't enough:
   - `{ "chapter": "people", "source": "Instax print" }` for a phone snapshot of a print
   - `{ "chapter": "city", "film": "Kodak Portra 400" }` to name the film stock
   - `{ "film": false }` for a scan that isn't film
5. Commit `photos/` (the web copies and `photos.json`) and deploy.


### Originals (full resolution)

Visitors can open any photo's full-size original: the **Original** button under the caption, or the O key. It opens a viewer with zoom (scroll, pinch, double-click) and an "Open file" link. Originals are too big for Vercel, so they live on Cloudflare R2, which has 10 GB free storage and no download fees. Vercel only serves the site and the small web copies.

Setup (done): bucket `wenlanbo-originals` on Cloudflare account `2bc75580…`, public at `https://pub-367905ef1bbf44d3a8e8c2c783a59d26.r2.dev/` (Cloudflare's r2.dev address, rate-limited but fine for a portfolio). `.env` holds `R2_ACCOUNT_ID`, `R2_BUCKET` and `ORIGINALS_URL` and is git-ignored.
- Uploads go through the Cloudflare CLI. If it says you're not logged in, run `npx wrangler@4 login`.
- To use your own domain (e.g. `photos.enlan.bo`), its DNS must move to Cloudflare (it's at OnlyDomains now). Then connect it in R2 → bucket → Settings → Custom Domains, change `ORIGINALS_URL`, and run `npm run photos`.

Each time you add photos:
1. `npm run originals` uploads new or changed originals (`-- --dry` to preview). It remembers uploads in `scripts/originals-uploaded.json`.
2. `npm run photos` adds the original's link, size and dimensions to `photos.json`.
3. Commit and deploy as usual.

Without `ORIGINALS_URL`, the site simply has no Original button.

---

A beautiful, responsive photo gallery website with infinite scroll, modal view, and dynamic grid layout.

## Features

- 📸 **Dynamic Photo Loading**: Automatically loads photos from the `/images` folder
- 🔄 **Infinite Scroll**: Seamlessly loads more photos as you scroll down
- 🖼️ **Modal View**: Click any photo to view it in full size with navigation
- 📱 **Responsive Design**: Works perfectly on desktop, tablet, and mobile devices
- ⚡ **Fast Loading**: Optimized with lazy loading and efficient caching
- 🎨 **Modern UI**: Beautiful white background with artistic fonts
- ⌨️ **Keyboard Navigation**: Use arrow keys and Escape to navigate the modal

## Quick Start

### Option 1: Local Development
1. Install dependencies:
   ```bash
   npm install
   ```

2. Create an `images` folder and add your photos:
   ```bash
   mkdir images
   # Add your photos to the images folder
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open your browser and go to `http://localhost:3000`

### Option 2: Deploy to Vercel (Recommended)

#### Step 1: Push to GitHub
1. Create a new repository on GitHub
2. Initialize git and push your code:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Photo Gallery"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
   git push -u origin main
   ```

#### Step 2: Deploy to Vercel
1. Go to [vercel.com](https://vercel.com) and sign up with GitHub
2. Click "New Project"
3. Import your GitHub repository
4. Vercel will automatically detect it's a Node.js project
5. Click "Deploy"

Your gallery will be live at `https://your-project-name.vercel.app`

## File Structure

```
website/
├── index.html          # Main HTML file
├── styles.css          # CSS styles and responsive design
├── script.js           # JavaScript functionality
├── server.js           # Node.js server
├── package.json        # Node.js dependencies
├── vercel.json         # Vercel deployment configuration
├── .gitignore          # Git ignore rules
├── README.md           # This file
└── images/             # Your photos go here
    ├── photo1.jpg
    ├── photo2.png
    └── ...
```

## How It Works

### Photo Loading
- The website automatically scans the `images` folder for supported image formats
- Photos are loaded in batches of 12 for optimal performance
- Infinite scroll triggers when you reach the bottom of the page

### Modal View
- Click any photo thumbnail to open it in full size
- Use the arrow buttons or keyboard arrows to navigate between photos
- Click the X button or press Escape to close the modal
- Click outside the photo to close the modal

### Responsive Grid
- The grid automatically adjusts based on screen size
- Desktop: 4 columns
- Tablet: 3 columns  
- Mobile: 2 columns
- Small Mobile: 1 column

## Supported Image Formats

- JPEG (.jpg, .jpeg)
- PNG (.png)
- GIF (.gif)
- WebP (.webp)

## Customization

### Changing Colors
Edit the CSS variables in `styles.css`:
```css
body {
    background: #ffffff;
}
```

### Adjusting Grid Size
Modify the grid settings in `styles.css`:
```css
.gallery {
    columns: 4;
    column-gap: 1.5rem;
}
```

### Changing Photos Per Page
Edit the `photosPerPage` variable in `script.js`:
```javascript
this.photosPerPage = 12; // Change this number
```

## Deployment Tips

### For Vercel:
- Your `images` folder will be automatically deployed
- Photos are served through Vercel's global CDN
- Updates are automatic when you push to GitHub
- You can add a custom domain in Vercel settings

### Performance Optimization:
1. **Optimize your images** before adding them (recommended max 2MB each)
2. **Use WebP format** for better compression
3. **Keep image sizes reasonable** for faster loading
4. **Use descriptive filenames** as they become the alt text

## Browser Support

- Chrome (recommended)
- Firefox
- Safari
- Edge

## Troubleshooting

### Photos not loading?
- Make sure the `images` folder exists
- Check that your images are in supported formats
- If using Vercel, ensure the images folder is committed to GitHub

### Modal not working?
- Check browser console for JavaScript errors
- Ensure all files are in the same directory
- Try refreshing the page

### Slow loading?
- Optimize your image sizes
- Check your internet connection
- Consider using a CDN for large galleries

## License

MIT License - feel free to use this for your own projects!

## Contributing

Feel free to submit issues and enhancement requests! 