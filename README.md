# STICKER-HEX — CENTRAL-HEX

Application web pour charger un pack public Telegram, afficher les aperçus et préparer un ZIP de stickers WebP pour WhatsApp.

## Installation locale
1. Installer Node.js 20 ou supérieur.
2. Dans ce dossier : `npm install`
3. Créer une variable d'environnement `TELEGRAM_BOT_TOKEN` avec le token d'un bot Telegram.
4. Lancer : `npm start`
5. Ouvrir `http://localhost:3000`.

## Déploiement
Le site et l'API sont servis par le même serveur Node.js. Déploie ce projet sur Render (service Web), pas sur Netlify seul.
- Build command : `npm install`
- Start command : `npm start`
- Environment variable : `TELEGRAM_BOT_TOKEN` = token du bot Telegram.

## Limites importantes
- Seuls les packs publics sont accessibles.
- Le bot doit pouvoir récupérer les fichiers du pack via l'API Telegram.
- Les animations sont réencodées pour essayer de rester sous 500 Ko. Il est impossible de garantir que chaque animation puisse respecter les limites WhatsApp sans perte. Les échecs sont consignés dans `RAPPORT-CONVERSION.txt`.
- Les aperçus sont générés par le backend à la demande. Les fichiers animés WebP dépendent de la compatibilité du navigateur.
- Ce projet n'est pas une intégration officielle de WhatsApp ou Telegram.

## Chaîne officielle
https://whatsapp.com/channel/0029VbDCmVWISTkNEy1D3p3H
 
