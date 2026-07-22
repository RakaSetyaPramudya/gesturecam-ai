# Publish GestureCam AI to GitHub

This package includes an automated Windows publisher and a GitHub Actions workflow.

## One-click Windows setup

1. Install Git and GitHub CLI.
2. Make sure your Git author is configured.
3. Double-click `publish-github.bat`.
4. Sign in to GitHub when the browser opens.

The script will:

- run the JavaScript tests and syntax checks when Node.js is installed;
- initialize Git and create the first commit;
- create `RakaSetyaPramudya/gesturecam-ai` as a public repository when it does not exist;
- configure the repository description, homepage, and topics;
- enable GitHub Pages with GitHub Actions;
- push the `main` branch;
- open the repository in your browser.

Expected URLs:

- Repository: `https://github.com/RakaSetyaPramudya/gesturecam-ai`
- Live demo: `https://rakasetyapramudya.github.io/gesturecam-ai/`

## Manual fallback

```bash
git init
git branch -M main
git add .
git commit -m "feat: initial GestureCam AI portfolio release"
git remote add origin https://github.com/RakaSetyaPramudya/gesturecam-ai.git
git push -u origin main
```

If GitHub Pages was not enabled automatically, open:

```text
Repository → Settings → Pages → Source → GitHub Actions
```

## Before publishing

Replace the included music and sound effect with assets that you created or are licensed to distribute. See `ASSET_NOTICE.md`.
