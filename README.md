# ÉLÉVATION — site démo pour couvreurs

Site vitrine de démonstration, pensé pour être vendu à des artisans couvreurs.
Au défilement, le toit d'une maison s'ouvre image par image (animation GSAP + canvas).

**Tout est fictif** : nom, téléphone, avis, note Google et prix sont des exemples.

## Lancer le site

C'est une page HTML statique, sans installation.

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000 dans le navigateur.
(Ouvrir `index.html` en double-clic ne suffit pas : les images de l'animation sont chargées par le script.)

## Fichiers

- `index.html` : toute la structure et tous les textes. Les « pages » (accueil, urgence, estimation, notre histoire…) sont des blocs `.page[data-page=…]` affichés par le script, avec des adresses en `#`.
- `app-v91.js` : animation du toit, navigation entre les pages, formulaire de devis en 3 étapes.
- `styles-v93.css` : tout le style.
- `assets/` : photos et séquences d'images de l'animation.

## Direction artistique

Noir `#0B0C0E`, ivoire `#F4F1EC`, bordeaux `#812C3D` (survol `#6C2433`), angles presque droits.
