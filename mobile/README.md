# CEREALIS Mobile

Application mobile de CEREALIS AI : Expo SDK 58, React Native 0.88, TypeScript, expo-router, interface en
français. Installation du serveur : [README principal](../README.md).

L'application ne contient **aucune clé API** : elle appelle le proxy nginx du conteneur `web` (port
**8090**), qui ajoute `X-API-Key` côté serveur.

## 1. Prérequis

- Node sous Windows (version utilisée : 24.11) ; sur Mac, Node récent.
- Conteneurs démarrés à la racine : `docker compose up -d` (`.env` racine avec `CEREALIS_API_PORT=8010` et
  `CEREALIS_WEB_PORT=8090`).
- iPhone avec **Expo Go** (version compatible SDK 58), sur le **même réseau** que le PC.

Vérifier d'abord le serveur : `curl http://localhost:8090/api/v1/health` doit répondre `"status":"ok"`.

## 2. Configuration

```powershell
cd mobile
copy .env.example .env     # une seule fois (sur Mac : cp)
ipconfig                   # « Adresse IPv4 » de la carte Wi-Fi (sur Mac : ipconfig getifaddr en0)
```

`mobile/.env` doit contenir **une seule** ligne `EXPO_PUBLIC_API_BASE_URL` :

```
EXPO_PUBLIC_API_BASE_URL=http://IP_DU_PC:8090
```

- Remplacer `IP_DU_PC` par l'adresse relevée. Elle change avec le réseau (Wi-Fi, partage de connexion).
- Toujours le port **8090**, jamais 8010 (l'API directe répondrait 401).
- Jamais `localhost` : sur l'iPhone, il désigne le téléphone.
- **Jamais de clé ni de secret** : les variables `EXPO_PUBLIC_*` sont lisibles dans l'application.
- Après toute modification : arrêter Expo et relancer avec `npx expo start -c`.

## 3. Pare-feu Windows

| Port | Rôle |
|---|---|
| 8090 | proxy nginx → API (données) |
| 8081 | Metro, qui envoie le code JavaScript à Expo Go |

En **PowerShell administrateur** :

```powershell
Get-NetConnectionProfile
# si NetworkCategory = Public (réseau de confiance uniquement) :
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private

New-NetFirewallRule -DisplayName "CEREALIS Mobile - proxy 8090" -Direction Inbound -Protocol TCP -LocalPort 8090 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "CEREALIS Mobile - Metro 8081" -Direction Inbound -Protocol TCP -LocalPort 8081 -Action Allow -Profile Private
```

Au premier lancement, autoriser Node.js sur les **réseaux privés** seulement. Sur l'iPhone, autoriser
l'accès au réseau local (Réglages → Expo Go → Réseau local).

Retirer les règles après la démo :

```powershell
Remove-NetFirewallRule -DisplayName "CEREALIS Mobile - proxy 8090","CEREALIS Mobile - Metro 8081"
```

Tant que le port 8090 est ouvert, toute machine du réseau local peut utiliser l'API. Ne pas l'ouvrir sur un
réseau public.

## 4. Lancement

```powershell
cd mobile
npm install               # première fois
npx expo start -c         # -c vide le cache de Metro
```

Scanner le QR code avec l'appareil photo de l'iPhone : le projet s'ouvre dans Expo Go.

`npx expo start --tunnel` : à utiliser si le téléphone ne parvient pas à charger l'application (Wi-Fi qui
isole les appareils). Expo peut proposer d'installer `@expo/ngrok`. Le tunnel ne transporte **que le code** :
l'iPhone doit toujours pouvoir joindre `http://IP_DU_PC:8090`. Si le Wi-Fi bloque, utiliser le partage de
connexion de l'iPhone, relever la nouvelle IP du PC et mettre `.env` à jour.

## 5. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Serveur injoignable » | conteneurs arrêtés, IP périmée, pare-feu, réseaux différents | ouvrir `http://IP_DU_PC:8090/api/v1/health` dans Safari sur l'iPhone ; corriger puis `npx expo start -c` |
| Expo Go : « délai dépassé » | Metro (8081) injoignable | même réseau, règle 8081, ou `--tunnel` |
| Connexion refusée | rien n'écoute sur le port | `docker compose ps` à la racine |
| 401 / 403 dans l'application | URL sur le port 8010 | utiliser 8090 |
| 503 « service non prêt » | artefacts absents de l'image | [README principal](../README.md#3-installation-pas-à-pas) |
| L'ancienne adresse reste utilisée | cache Metro ou ligne en double dans `.env` | garder une seule ligne, `npx expo start -c` |
| Expo Go refuse le projet (version SDK) | Expo Go trop ancien ou trop récent | mettre Expo Go à jour ; ne pas changer les dépendances sans accord |

## 6. Structure

| Dossier | Contenu |
|---|---|
| `app/` | écrans et navigation (expo-router) |
| `components/` | interface, graphiques, carte |
| `features/` | blocs métier (tableau de bord, prévision, unités, campagne, état du serveur) |
| `services/` | appels HTTP, configuration, erreurs |
| `hooks/` | requêtes TanStack Query |
| `types/` | schéma OpenAPI de l'API et types |
| `theme/`, `utils/`, `storage/` | style, formats, préférences locales |

## 7. Scripts

| Commande | Rôle |
|---|---|
| `npm run typecheck` | vérification TypeScript |
| `npm run gen:api` | régénère `types/openapi.gen.ts` depuis `types/openapi.json` |

Rafraîchir le schéma (API en marche) :
`curl.exe http://localhost:8010/openapi.json -o types/openapi.json`, puis `npm run gen:api`.

## 8. État

- Lot 1 (socle, connexion à l'API) : fait, vérifié sur iPhone.
- Lot 2 (tableau de bord, carte et liste, détail, prévision) : codé et vérifié contre l'API ; à valider sur iPhone.
- Lot 3 (météo et explicabilité, monitoring, méthodologie, hors ligne) : à faire.
- Lot 4 (tests, vérification finale) : à faire.

Principe de présentation : le **champion** est la moyenne historique ; la forêt contrainte est un
**challenger**, jamais présentée comme déployée. Aucune donnée fictive.
