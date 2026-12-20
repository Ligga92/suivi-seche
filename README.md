# Suivi Sèche

App iPhone (PWA) de suivi nutritionnel pendant une sèche : journal alimentaire, base CIQUAL, code-barres, IA Gemini, poids et progression.

- Toutes les données restent sur le téléphone (IndexedDB). Aucun serveur, aucun compte.
- Publiée automatiquement sur GitHub Pages à chaque push sur `main`.

## Développement

```bash
npm install
npm run dev       # serveur de dev
npm run build     # version de production (dist/)
npm run icons     # régénère icônes et écrans de démarrage
npm run ciqual    # régénère src/data/ciqual.json depuis la table Ciqual de l'Anses
```

Valeurs nutritionnelles : table Ciqual 2025, Anses (Licence Ouverte).
