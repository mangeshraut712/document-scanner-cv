# Document Scanner web demo

Open a sample or choose an image from your device. The browser reads the photo locally and draws the corrected page on a canvas.

The header links use browser navigation. Copy the address to share a section, or use Back to return to the previous section. The page follows your reduced-motion preference.

## Scan a page

1. Mark the corners clockwise, starting at the top left. The samples already have four corners marked.
   For keyboard selection, type X and Y in original image pixels and press Enter to mark each point. The preview fits within 600 × 600 pixels. The ring previews the next point. The defaults follow the outer edges of the image.
2. Use **Undo** to replace the last point or **Reset** to start over. Editing the points clears any previous download.
3. Pick Letter, A4 or landscape to match the original page. The selected shape determines the output proportions.
4. Choose **Download PNG** to save the preview. When reducing a large page, the scanner averages up to 8 × 8 samples per output pixel to keep fine lines visible. Extremely fine details may still be lost at higher reductions. Page edges on the image boundary retain their pixels; samples genuinely outside the image stay transparent.

Open **Explore edges, lines and the Hough transform** and choose **Run analysis** to inspect the intermediate images. The analysis helps explain the geometry. You still choose the corners.

Transparent PNGs appear on white paper in the preview and edge analysis. The downloaded PNG keeps its transparency.

## Test locally

From the repository root run `node --test web/tests/*.test.mjs` and `python3 -m http.server 8080 --directory web`. Open [the local demo](http://localhost:8080). Serving the files over HTTP lets the browser read the sample pixels.

With Chrome and Playwright available, run `node --test web/tests/keyboard-corners.cjs` in another terminal while the local server is running to check keyboard selection and the sample 2 scan at mobile and desktop sizes.

## 🛠️ Customization

### Change Colors
Edit `:root` variables in `styles.css`:
```css
:root {
    --background: #your-color;
    --foreground: #your-color;
    /* ... */
}
```

### Adjust Animations
Modify animation variables:
```css
--duration-fast: 150ms;
--duration-base: 300ms;
--duration-slow: 500ms;
```

### Change Typography
Update font-family:
```css
--font-sans: 'Your Font', sans-serif;
```

---

## 📊 Performance

- **No external dependencies** (except fonts)
- **Minimal CSS** (~700 lines)
- **Vanilla JavaScript** (~500 lines)
- **Fast loading** (< 100KB total)
- **Works offline** after initial load

---

## 🎓 Design Credits

This design is inspired by:
- [shadcn/ui](https://ui.shadcn.com/) - Component library
- [Apple Human Interface Guidelines](https://developer.apple.com/design/)
- [Japanese Design Principles](https://en.wikipedia.org/wiki/Japanese_aesthetics)
- [Vercel Design](https://vercel.com/design)
- [Stripe Checkout](https://stripe.com/)

---

## 📸 Screenshots

### Hero Section
![Hero](../docs/screenshots/01-home.webp)

### Features Section
![Features](../docs/screenshots/02-features.webp)

### Demo Section
![Demo](../docs/screenshots/03-demo.webp)

### Algorithm Section
![Algorithm](../docs/screenshots/04-algorithm.webp)

---

## 🔮 Future Enhancements

- [ ] Dark mode toggle button
- [ ] More animation variations
- [ ] Custom cursor effects
- [ ] Page transition animations
- [ ] Particle background effects
- [ ] 3D visualization of Hough space

---

<div align="center">

**Designed with 簡素 (simplicity) • 間 (space) • 調和 (harmony)**

Made with ❤️ for CV583

</div>
