<p align="center"><img src="build/icon.png" width="120" alt="Pigment icon"></p>

# Pigment

A photo editor for Windows, macOS, Linux and Android. Layers, masks, retouching, colour, painting and text, with no account, no subscription and no uploads.

> **Pigment is not open source. All rights reserved.** You need the owner's written permission before you use it. To ask, [open an issue](https://github.com/unknownleaves/pigment/issues) and say who you are and what it's for. See [LICENSE](LICENSE).

## Install

For people who have permission.

**Windows:** paste this into PowerShell:

```powershell
irm https://raw.githubusercontent.com/unknownleaves/pigment/main/install.ps1 | iex
```

It downloads the newest version, checks it against the published checksum, installs it for your user and opens it. Pigment then updates itself.

To remove it: `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/unknownleaves/pigment/main/install.ps1))) -Uninstall`

**Android:** download the `.apk` from the [latest release](https://github.com/unknownleaves/pigment/releases/latest) on your phone and open it. Android asks you to allow installs from your browser the first time.

**macOS:** download the `.dmg` for your Mac (`arm64` for Apple silicon, `x64` for Intel). The app isn't notarised by Apple, so the first time, right-click Pigment in Applications and choose **Open**.

**Linux:** download the `.AppImage` (any distro) or `.deb` (Debian, Ubuntu).

## What it does

- **Layers:** photo, paint, text and adjustment layers; 16 blend modes; opacity; masks; merge, duplicate, flatten; drag to reorder
- **Layer stack:** press Tab to spread your layers apart in 3D and pick one
- **Ink line:** every edit in a coloured strip along the bottom. Click any point to go back. Editing from there splits off a new version, so nothing is lost (Versions)
- **Select:** marquee, lasso, magic wand, select subject (AI, on your device), feather, grow, shrink, invert
- **Retouch:** remove object (paint over it and it's filled from the surroundings), spot heal, clone, dodge and burn, liquify (push, swell, shrink, twirl)
- **Colour:** non-destructive light and colour layers with exposure, contrast, highlights, shadows, whites, blacks, warmth, tint, vibrance, saturation, hue, fade, grain, curves per channel, three-way colour grade, live histogram, one-click Auto and 10 looks
- **Draw:** pressure-sensitive brushes (soft, hard, ink, pencil, airbrush, dry bristle, marker), eraser, gradients, fill, shapes
- **Pen and stylus:** pressure for size or opacity, tilt to shade, pen feel from firm to light, eraser end erases, side button picks a colour, palm rejection, and fingers move the page while the pen draws
- **Text:** editable text with fonts, weight, size, spacing and alignment, plus drop shadow, outer glow, outline and colour overlay
- **Transform, crop, rotate, flip, image and canvas size; blur, sharpen, grain, pixelate, invert, black and white**
- **Files:** opens PSD (layers, masks and common adjustment layers), PNG, JPG, WebP, GIF, BMP, AVIF, TIFF. Exports PNG, JPG, WebP, TIFF and PSD with layers. Saves `.pigment` projects
- **Find any tool:** Ctrl K, and Photoshop names work ("content-aware fill", "free transform")
- **Photoshop shortcuts** for the jobs both apps share

## Privacy

Nothing you open is uploaded. The app only goes online to check for updates and, if you choose the best cut-out quality, to download that AI model once (170 MB) from the rembg project on GitHub. A small cut-out model comes built in.

## Building

`npm ci`, then `npm start` to run it, or `npm run dist` for installers. Releases are built by GitHub Actions whenever the version in `package.json` goes up.

The Android app is signed with the development key in `android-signing/`, so updates install over each other. To use a private key instead, add the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` (note that switching keys means uninstalling the old app once).

## Licence

Copyright © 2026 unknownleaves. All rights reserved. Pigment is proprietary software. Using, copying, changing, sharing or selling it needs the owner's written permission, and unauthorised use may lead to legal action: see [LICENSE](LICENSE). The components below keep their own licences: see [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

## Credits

Cut-out models: [U²-Net and IS-Net via rembg](https://github.com/danielgatis/rembg) (Apache 2.0). PSD support: [ag-psd](https://github.com/Agamnentzar/ag-psd) (MIT). TIFF: [UTIF](https://github.com/photopea/UTIF.js) (MIT). AI engine: [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT). Fonts from [Fontsource](https://fontsource.org) (SIL Open Font License).
