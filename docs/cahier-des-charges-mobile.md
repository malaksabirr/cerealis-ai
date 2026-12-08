# CAHIER DES CHARGES — CEREALIS MOBILE

## 1. Présentation du projet

Développer une véritable application mobile native nommée **CEREALIS Mobile**, complémentaire à la plateforme web CEREALIS AI.

CEREALIS AI est une plateforme MLOps dédiée à la prévision du rendement céréalier par unité territoriale harmonisée au Maroc.

L'application mobile doit permettre de consulter les indicateurs agricoles, visualiser les prévisions, comprendre les résultats des modèles et suivre les alertes climatiques depuis un smartphone.

**Signature :** Anticipate. Understand. Act.

## 2. Objectif principal

Créer une application mobile professionnelle, moderne, fluide et adaptée aux smartphones Android et iOS, en utilisant :

- React Native.
- Expo, si compatible avec l'environnement existant.
- TypeScript.
- FastAPI comme backend existant.
- API REST existante pour toutes les données et prévisions.

Il ne faut pas recréer le modèle de Machine Learning ni dupliquer le pipeline MLOps.

L'application mobile doit être un nouveau client du backend CEREALIS AI.

## 3. Architecture et intégration

Avant de coder :

1. Auditer le repository existant.
2. Inspecter le frontend React et son design system.
3. Examiner les 25 routes FastAPI et le schéma OpenAPI.
4. Étudier le mécanisme de sécurité actuel.
5. Identifier les routes nécessaires pour les fonctionnalités mobiles.
6. Vérifier la version de Node.js, Expo, React Native et les outils Android installés.

Créer une application indépendante dans un dossier `mobile/` à la racine du repository, sans remplacer le frontend web.

### Sécurité API

Le backend existant exige une clé `X-API-Key`.

Cette clé ne doit jamais être incluse dans le code React Native, dans le bundle Android/iOS, dans une variable `EXPO_PUBLIC_*`, ni dans les fichiers livrés au smartphone.

Étudier et réutiliser le proxy Nginx existant qui ajoute la clé côté serveur pour les requêtes `/api`.

L'application mobile doit utiliser une URL de base configurable, sans secret dans le client.

Pour la démonstration sur téléphone physique, documenter l'utilisation de l'adresse IP locale du Mac sur le même réseau Wi-Fi, avec le port du serveur web Docker.

Ne pas exposer directement la clé API.

Si le mécanisme de proxy existant ne permet pas un accès mobile sécurisé, proposer une solution backend adaptée avant toute modification de l'architecture de sécurité.

## 4. Design et identité visuelle

L'application doit reprendre l'identité graphique de CEREALIS AI :

- Vert forêt profond comme couleur principale.
- Vert sauge et nuances végétales.
- Beige/crème pour les fonds.
- Touches dorées discrètes.
- Typographie élégante et très lisible.
- Cartes modernes avec coins arrondis.
- Graphiques propres et interactifs.
- Icônes cohérentes.
- Illustrations agricoles marocaines de qualité.

L'interface doit être premium, sobre, professionnelle et adaptée à une démonstration devant un jury d'ingénieurs.

Ne pas reproduire simplement une page web dans un écran mobile. Concevoir une véritable expérience mobile avec navigation native, interactions tactiles et composants adaptés aux petits écrans.

L'application doit être en français.

## 5. Fonctionnalités et écrans

### Écran 1 — Splash Screen et onboarding

- Logo CEREALIS AI.
- Signature Anticipate. Understand. Act.
- Présentation rapide de la mission de la plateforme.
- Transitions légères et élégantes.

### Écran 2 — Dashboard / Overview

Afficher les principaux indicateurs disponibles dans l'API :

- Rendement national.
- Production céréalière.
- Campagne agricole sélectionnée.
- Évolution des rendements.
- Indicateurs météorologiques.
- Nombre d'unités territoriales disponibles.
- État du modèle champion.
- Alertes climatiques ou de dérive disponibles.

Ajouter des graphiques et des raccourcis vers les prévisions et les provinces.

Ne jamais inventer de valeurs si une donnée n'est pas disponible.

### Écran 3 — Carte et unités territoriales

Permettre de consulter les unités territoriales harmonisées du projet.

Fonctionnalités :

- Carte du Maroc si les géométries existantes sont réutilisables dans React Native.
- Possibilité de sélectionner une unité.
- Liste alternative avec recherche.
- Filtrage par campagne.
- Affichage du rendement observé ou prédit selon la disponibilité des données.

Ne pas présenter les 36 unités harmonisées comme si elles représentaient nécessairement les 36 provinces administratives actuelles.

### Écran 4 — Détail d'une unité territoriale

Lorsqu'on sélectionne une unité :

- Nom de l'unité.
- Historique des rendements disponibles.
- Graphique historique.
- Prévision de rendement.
- Évolution des indicateurs météorologiques.
- Comparaison avec les indicateurs nationaux.
- Intervalle d'incertitude lorsqu'il est fourni par l'API.

Distinguer visuellement les valeurs observées des prévisions.

### Écran 5 — Prévision agricole

Créer un parcours interactif :

1. Sélectionner une unité territoriale.
2. Sélectionner une campagne agricole.
3. Sélectionner une date de coupure disponible.
4. Demander la prévision à l'API.
5. Afficher les résultats.

Résultats à présenter lorsque les routes API les fournissent :

- Rendement prédit en qx/ha.
- Intervalle d'incertitude.
- Historique pertinent.
- Variables météorologiques.
- Explication de la prévision.
- Modèle utilisé.
- Date de génération de la prévision.

Le modèle champion officiel est la moyenne historique.

La forêt contrainte doit être clairement identifiée comme challenger et ne doit jamais être présentée comme le modèle officiellement déployé.

### Écran 6 — Météo et explicabilité

Afficher les indicateurs météo disponibles :

- Pluviométrie.
- Température.
- Stress thermique.
- Phases de développement des cultures.
- Comparaison à la climatologie.
- Contributions des variables à la prévision, lorsque l'API les fournit.

Utiliser des graphiques lisibles et des explications accessibles.

### Écran 7 — Monitoring et alertes

Permettre de consulter :

- Indicateurs de dérive PSI.
- Variables concernées.
- Campagnes ou périodes signalées.
- Niveau d'alerte.
- Historique des alertes si disponible.

Distinguer clairement la dérive des données d'une dégradation avérée des performances du modèle.

Ne pas déclencher automatiquement un réentraînement depuis l'application mobile.

### Écran 8 — Informations et méthodologie

Présenter :

- Objectif de CEREALIS AI.
- Sources de données.
- Méthodologie de prévision.
- Modèle champion et challenger.
- Limites scientifiques.
- Version de la plateforme.

Cette section doit permettre à l'utilisateur de comprendre les résultats.

## 6. Navigation mobile

Mettre en place une navigation native simple avec une barre inférieure :

- Accueil.
- Carte.
- Prévision.
- Monitoring.
- Profil / À propos.

Prévoir des transitions fluides, des états de chargement et une gestion claire des erreurs.

## 7. Intégration API

Réutiliser exclusivement les routes réellement disponibles dans FastAPI.

Avant l'implémentation, dresser une matrice :

| Écran mobile | Route API existante | Données utilisées |
|---|---|---|
| Overview | À identifier | KPI |
| Carte | À identifier | Unités territoriales |
| Détail unité | À identifier | Historique |
| Prévision | À identifier | Résultat ML |
| Météo | À identifier | Indicateurs |
| Monitoring | À identifier | PSI / alertes |

Ne pas inventer de nouvelles routes ou structures de réponse.

Si une fonctionnalité nécessite une route absente, documenter le manque et proposer une modification minimale du backend sans toucher au pipeline ML.

Utiliser des types TypeScript basés sur le schéma OpenAPI réel.

## 8. Fonctionnement hors ligne

Prévoir un mode hors ligne en lecture seule :

- Mise en cache des dernières données consultées.
- Accès aux dernières prévisions récupérées.
- Consultation des dernières informations des unités.
- Indication claire de la date de mise à jour.
- Badge « Hors ligne » visible.

Ne pas prétendre effectuer de nouvelles prévisions hors ligne si le modèle n'est pas embarqué dans l'application.

## 9. Expérience utilisateur et qualité

Prévoir :

- Gestion des erreurs réseau.
- Gestion des réponses 401 et 403.
- États vides.
- Indicateurs de chargement.
- Actualisation des données.
- Gestion des connexions interrompues.
- Interface responsive pour différentes tailles de smartphones.
- Accessibilité et contraste.

L'application doit rester performante sur un appareil Android de milieu de gamme.

## 10. Architecture technique souhaitée

Organiser le code avec une séparation claire :

- `app/` : navigation et écrans.
- `components/` : composants réutilisables.
- `features/` : logique par fonctionnalité.
- `services/` : appels API.
- `hooks/` : hooks personnalisés.
- `types/` : types TypeScript.
- `theme/` : couleurs, espacements et typographie.
- `storage/` : cache local.
- `assets/` : logos et illustrations.

Choisir les bibliothèques uniquement après vérification de leur compatibilité avec la version Expo retenue.

Prévoir des composants graphiques adaptés aux données agricoles, sans multiplier inutilement les dépendances.

## 11. Tests et validation

Mettre en place :

- Tests unitaires des composants importants.
- Tests des services API.
- Tests des scénarios de chargement et d'erreur.
- Tests des conversions et affichages d'unités.
- Vérification du cache hors ligne.
- Vérification de l'absence de clé API dans le bundle mobile.
- Tests de navigation.
- Vérification du fonctionnement sur Android.

La cohérence entre les données de CEREALIS Web et CEREALIS Mobile doit être vérifiée.

## 12. Livrables

À la fin du développement, je veux obtenir :

1. Une application React Native fonctionnelle dans `mobile/`.
2. Un dashboard mobile professionnel.
3. Les écrans de consultation, prévision, météo et monitoring.
4. L'intégration avec le backend FastAPI existant.
5. La gestion sécurisée des appels API.
6. Un fonctionnement hors ligne en lecture seule.
7. Des tests automatisés.
8. Un README spécifique à l'application mobile.
9. Les instructions de lancement en développement.
10. Une démonstration Android installable ou exécutable sur émulateur.

L'export et la publication sur les stores ne sont pas inclus dans le MVP.

## 13. Contraintes impératives

- Ne supprime aucun élément du projet existant.
- Ne remplace pas le frontend React actuel.
- Ne modifie pas la logique des modèles.
- Ne relance pas DVC et ne réentraîne aucun modèle.
- Ne modifie pas le registre MLflow.
- Ne touche pas aux clés secrètes.
- Ne mets aucune clé API dans l'application.
- Ne change pas les ports actuels : API 8010 et web 8090.
- Ne casse pas les services Docker déjà fonctionnels.
- Ne fais aucun commit sans autorisation.
- Ne crée aucune donnée fictive pour simuler le fonctionnement.

Avant de commencer, inspecte l'environnement Node.js et les versions Expo compatibles. Ne mets pas à niveau Node ou les dépendances globales sans mon accord. Privilégie une version stable compatible avec l'environnement présent.

## 14. Méthode de travail

Procède par étapes :

**Phase 1 :** audit du repository, des routes API et de l'environnement mobile.

**Phase 2 :** conception de l'architecture, du design system et de la navigation mobile.

**Phase 3 :** développement du dashboard et des écrans principaux.

**Phase 4 :** intégration réelle de l'API et du mécanisme sécurisé de proxy.

**Phase 5 :** mise en place du cache hors ligne et des tests.

**Phase 6 :** exécution sur Android, correction des bugs et documentation.

Ne te contente pas de générer un prototype statique : je veux une application fonctionnelle, réellement connectée aux données de CEREALIS AI.

À chaque phase, vérifie que les fonctionnalités déjà développées continuent de fonctionner.

À la fin, fournis un bilan précis des fonctionnalités terminées, des tests exécutés et des éventuelles limitations.
